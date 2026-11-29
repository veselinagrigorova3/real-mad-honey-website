/**
 * The shop service: quotes, idempotent orders, stock reservations, lot holds,
 * payment-event processing, withdrawals, enquiries and metrics.
 *
 * Invariants (brief §4):
 *  - Prices and delivery quotes are computed here, never trusted from the browser.
 *  - One order per order-attempt ID; at most one stock deduction, confirmation and courier booking per order.
 *  - Held or unreleased lots are blocked before reservation, payment-session creation and dispatch.
 *  - "paid" only after a verified success event; COD orders are "due on delivery".
 *  - Repeated and out-of-order payment events are processed safely.
 *
 * Isomorphic: no Node APIs, so the same code also powers the static demo build.
 */
import { delivery as deliveryCfg, fixture, product, requiredChecks } from "../content/site.js";
import { lotSeeds } from "../content/seed.js";
import type { Locale } from "../content/types.js";
import { pointById, pointLabel, priceFor, townForPostcode, type DeliveryError } from "./delivery.js";
import { signPayload, verifySignature } from "./signature.js";
import type {
  Contact,
  DB,
  DeliveryInput,
  Enquiry,
  EventLogEntry,
  Fail,
  LotRecord,
  LotStatus,
  Order,
  OutboxMessage,
  PaymentEvent,
  PaymentMethod,
  Provider,
  Quote,
  SimSettings,
  TimingRecord,
  Withdrawal,
} from "./types.js";
import { percentile, randomCode, token, uid } from "./util.js";
import { clean, isEmail, luhn, normalisePhone, validateContact, validateDeliveryFields, type FieldErrors } from "./validation.js";

export type OrderError =
  | DeliveryError
  | "validation"
  | "requote"
  | "quoteExpired"
  | "soldOut"
  | "notSellable"
  | "orderNotFound"
  | "notAllowed"
  | "decline"
  | "challengeFailed"
  | "card"
  | "lotHeld";

export interface EmailRenderer {
  (kind: OutboxMessage["kind"], ctx: { locale: Locale; order?: Order; withdrawal?: Withdrawal; enquiry?: Enquiry }): {
    subject: string;
    html: string;
  };
}

export interface ShopOptions {
  db?: DB;
  now?: () => number;
  onChange?: (db: DB) => void;
  renderEmail: EmailRenderer;
  simulatorSecret: string;
  schedule?: (fn: () => void, ms: number) => void;
}

const SIM_CARDS: Record<string, "succeed" | "decline" | "challenge" | "processing"> = {
  "4242424242424242": "succeed",
  "5555555555554444": "succeed",
  "4000000000000002": "decline",
  "4000000000009995": "decline",
  "4000002760003184": "challenge",
  "4000002500003155": "challenge",
};

export type SimOutcome = "succeed" | "decline" | "challenge" | "processing";

export function freshDB(): DB {
  return {
    version: 1,
    lots: lotSeeds.map((l) => ({ ...l, reserved: 0, allocated: 0 })),
    quotes: {},
    orders: {},
    ordersByAttempt: {},
    payments: {},
    processedEvents: {},
    lastEventByOrder: {},
    eventPayloads: {},
    eventLog: [],
    enquiries: [],
    withdrawals: [],
    outbox: [],
    metrics: { counts: {}, timings: [] },
    sim: { duplicateEvents: false, outOfOrderEvents: false, pendingDelayMs: 4000, latencyMs: 0 },
  };
}

const METRIC_EVENTS = new Set([
  "landing_view",
  "safety_open",
  "batch_found",
  "batch_not_found",
  "order_start",
  "wallet_eligible",
  "wallet_ineligible",
  "route_wallet",
  "route_card",
  "route_cod",
  "order_accepted",
  "order_failed",
  "courier_quote_address",
  "courier_quote_office",
  "courier_quote_locker",
  "trade_click_phone",
  "trade_click_whatsapp",
  "trade_click_form",
  "trade_form_submit",
]);

export class Shop {
  db: DB;
  private now: () => number;
  private onChange: (db: DB) => void;
  private renderEmail: EmailRenderer;
  private simSecret: string;
  private schedule: (fn: () => void, ms: number) => void;

  constructor(opts: ShopOptions) {
    this.db = opts.db ?? freshDB();
    this.now = opts.now ?? Date.now;
    this.onChange = opts.onChange ?? (() => {});
    this.renderEmail = opts.renderEmail;
    this.simSecret = opts.simulatorSecret;
    this.schedule = opts.schedule ?? ((fn, ms) => void setTimeout(fn, ms));
  }

  private iso(offsetMs = 0) {
    return new Date(this.now() + offsetMs).toISOString();
  }
  private changed() {
    this.onChange(this.db);
  }

  /* ───────────────────────────── Stock and lots ───────────────────────────── */

  available(l: LotRecord) {
    return Math.max(0, l.onHand - l.reserved - l.allocated);
  }

  /** Released lots with free stock, first-expiring first (FEFO). */
  private sellableLots() {
    return this.db.lots
      .filter((l) => l.sku === product.sku && l.status === "released" && this.available(l) > 0)
      .sort((a, b) => a.bestBefore.localeCompare(b.bestBefore));
  }

  stockState(): "sellable" | "sold_out" | "not_sellable" | "unknown" {
    if (product.sellableStatus === "unknown") return "unknown";
    if (product.sellableStatus !== "sellable") return "not_sellable";
    this.sweep();
    return this.sellableLots().length ? "sellable" : "sold_out";
  }

  lot(code: string) {
    return this.db.lots.find((l) => l.code === code);
  }

  /** Normalise "demo np 050" → "DEMO-NP-050". */
  static normaliseLotCode(raw: string) {
    const s = raw.toUpperCase().replace(/[^A-Z0-9]+/g, "-").replace(/^-|-$/g, "");
    const m = s.match(/^([A-Z]+)-?([A-Z]{2})-?(\d{3})$/);
    return m ? `${m[1]}-${m[2]}-${m[3]}` : s;
  }

  lookupLot(raw: string) {
    const code = Shop.normaliseLotCode(clean(raw, 40));
    if (!code) return { code, lot: null as LotRecord | null };
    return { code, lot: this.lot(code) ?? null };
  }

  /* ──────────────────────────────── Quotes ──────────────────────────────── */

  quote(dest: DeliveryInput, payment: PaymentMethod): { ok: true; quote: Quote } | Fail<DeliveryError> {
    const price = priceFor(dest, payment);
    if (!price.ok) return price;
    const q: Quote = {
      id: uid("q"),
      createdAt: this.iso(),
      expiresAt: this.iso(deliveryCfg.quoteTtlMinutes * 60_000),
      destType: dest.type,
      postcode: price.postcode,
      pointId: price.pointId,
      payment,
      itemCents: product.itemPriceCents,
      shippingCents: price.shippingCents,
      codFeeCents: price.codFeeCents,
      totalCents: product.itemPriceCents + price.shippingCents + price.codFeeCents,
      codAvailable: price.codAvailable,
    };
    this.db.quotes[q.id] = q;
    this.track(`courier_quote_${dest.type}`);
    return { ok: true, quote: q };
  }

  /* ──────────────────────────────── Orders ──────────────────────────────── */

  placeOrder(input: {
    attemptId: string;
    quoteId: string;
    expectedTotalCents: number;
    delivery: DeliveryInput;
    contact: Partial<Contact>;
    payment: PaymentMethod;
    locale: Locale;
    provider: Provider;
    ageConfirmed?: boolean;
  }): { ok: true; order: Order; existing: boolean } | Fail<OrderError> {
    this.sweep();
    const attemptId = clean(input.attemptId, 64);
    if (!/^[A-Za-z0-9_-]{8,64}$/.test(attemptId)) return { ok: false, code: "validation", fields: { attempt: "generic" } };

    const existingRef = this.db.ordersByAttempt[attemptId];
    const existing = existingRef ? this.db.orders[existingRef] : undefined;
    if (existing && ["paid", "due_on_delivery", "processing", "refunded"].includes(existing.payment.state)) {
      return { ok: true, order: existing, existing: true };
    }

    const state = this.stockState();
    if (!existing && (state === "not_sellable" || state === "unknown")) return { ok: false, code: "notSellable" };

    // Field validation
    const { contact, errors: cErr } = validateContact(input.contact);
    const { delivery, errors: dErr } = validateDeliveryFields(input.delivery);
    const fields: FieldErrors = { ...cErr, ...dErr };
    if (requiredChecks.ageConfirmation && !input.ageConfirmed) fields.age = "age";
    if (Object.keys(fields).length) return { ok: false, code: "validation", fields };

    // Server-side price authority
    const price = priceFor(delivery, input.payment, { commit: true });
    if (!price.ok) return { ok: false, code: price.code, fields: {} };
    const totalNow = product.itemPriceCents + price.shippingCents + price.codFeeCents;
    let q: Quote | undefined = this.db.quotes[input.quoteId];
    // No quote ID: accept when the total the buyer saw equals the server's price right now.
    if (!input.quoteId && input.expectedTotalCents === totalNow) {
      const fresh = this.quote(delivery, input.payment);
      if (fresh.ok) q = fresh.quote;
    }
    const quoteMatches =
      q &&
      q.expiresAt > this.iso() &&
      q.destType === delivery.type &&
      q.payment === input.payment &&
      (q.pointId ?? "") === (price.pointId ?? "") &&
      (q.postcode ?? "") === (price.postcode ?? "") &&
      q.totalCents === totalNow &&
      input.expectedTotalCents === totalNow;
    if (!quoteMatches || !q) {
      const fresh = this.quote(delivery, input.payment);
      return fresh.ok ? { ok: false, code: "requote", quote: fresh.quote } : fresh;
    }

    const point = price.pointId ? pointById(price.pointId) : undefined;
    const town = delivery.type === "address" ? delivery.town ?? null : null;
    const deliveryRecord: Order["delivery"] = {
      type: delivery.type,
      postcode: price.postcode,
      town,
      street: delivery.type === "address" ? delivery.street ?? null : null,
      pointId: price.pointId,
      pointLabel: point ? pointLabel(point, input.locale) : null,
    };
    const provider: Provider = input.payment === "cod" ? "none" : input.provider;

    let order: Order;
    if (existing) {
      // Retry of an unpaid order (e.g. after a decline): update terms the buyer has just re-confirmed.
      if (!["requires_payment", "failed", "canceled", "requires_action"].includes(existing.payment.state)) {
        return { ok: true, order: existing, existing: true };
      }
      order = existing;
      Object.assign(order, {
        quoteId: q.id,
        itemCents: q.itemCents,
        shippingCents: q.shippingCents,
        codFeeCents: q.codFeeCents,
        totalCents: q.totalCents,
        delivery: deliveryRecord,
        contact,
        locale: input.locale,
      });
      order.payment.method = input.payment;
      order.payment.provider = provider;
      order.payment.lastError = null;
      if (order.fulfilment.state !== "reserved") {
        const r = this.reserve(order);
        if (!r) return { ok: false, code: "soldOut" };
      } else {
        order.fulfilment.reservationExpiresAt = this.iso(deliveryCfg.reservationMinutes * 60_000);
      }
      this.log(order, "retry", input.payment);
    } else {
      order = {
        ref: `${fixture.orderRefPrefix}-${randomCode(4)}-${randomCode(4)}`,
        accessToken: token(),
        attemptId,
        test: true,
        createdAt: this.iso(),
        updatedAt: this.iso(),
        locale: input.locale,
        sku: product.sku,
        quantity: 1,
        itemCents: q.itemCents,
        shippingCents: q.shippingCents,
        codFeeCents: q.codFeeCents,
        totalCents: q.totalCents,
        currency: "EUR",
        quoteId: q.id,
        delivery: deliveryRecord,
        contact,
        payment: { method: input.payment, provider, state: "requires_payment", intentId: null, attempts: 0, lastError: null },
        fulfilment: { state: "not_started", lotCode: null, reservationExpiresAt: null, bookingId: null, deliveredAt: null },
        confirmationSent: false,
        withdrawalRef: null,
        timingMs: null,
        timingLabel: null,
        timeline: [],
      };
      if (!this.reserve(order)) return { ok: false, code: "soldOut" };
      this.db.orders[order.ref] = order;
      this.db.ordersByAttempt[attemptId] = order.ref;
      this.log(order, "created", input.payment);
    }

    if (input.payment === "cod") {
      // COD: the reservation becomes an allocation immediately; payment is due on delivery.
      this.allocate(order);
      order.payment.state = "due_on_delivery";
      this.log(order, "cod_accepted");
      this.sendOnce(order, "cod_confirmation");
      this.track("order_accepted");
    }
    this.track(`route_${input.payment}`);
    order.updatedAt = this.iso();
    this.changed();
    return { ok: true, order, existing: false };
  }

  /** Reserve one jar from a released lot. Returns false when nothing is available. */
  private reserve(order: Order): boolean {
    const lot = this.sellableLots()[0];
    if (!lot) return false;
    lot.reserved += 1;
    order.fulfilment.state = "reserved";
    order.fulfilment.lotCode = lot.code;
    order.fulfilment.reservationExpiresAt = this.iso(deliveryCfg.reservationMinutes * 60_000);
    this.log(order, "reserved", lot.code);
    return true;
  }

  private release(order: Order) {
    const lot = order.fulfilment.lotCode ? this.lot(order.fulfilment.lotCode) : undefined;
    if (!lot) return;
    if (order.fulfilment.state === "reserved" || (order.fulfilment.state === "held" && !this.isAllocated(order))) {
      lot.reserved = Math.max(0, lot.reserved - 1);
    } else if (["allocated", "held", "reconcile"].includes(order.fulfilment.state)) {
      lot.allocated = Math.max(0, lot.allocated - 1);
    }
  }

  private isAllocated(order: Order) {
    return order.timeline.some((e) => e.type === "allocated");
  }

  private allocate(order: Order) {
    const lot = order.fulfilment.lotCode ? this.lot(order.fulfilment.lotCode) : undefined;
    if (!lot) return;
    if (this.isAllocated(order)) return;
    lot.reserved = Math.max(0, lot.reserved - 1);
    lot.allocated += 1;
    order.fulfilment.state = lot.status === "released" ? "allocated" : "held";
    order.fulfilment.reservationExpiresAt = null;
    this.log(order, "allocated", lot.code);
  }

  /** Before creating a payment session: make sure the reserved lot is still released. */
  ensureSellableReservation(order: Order): { ok: true } | Fail<OrderError> {
    this.sweep();
    if (order.fulfilment.state === "expired" || order.fulfilment.state === "canceled") {
      if (!this.reserve(order)) return { ok: false, code: "soldOut" };
    }
    const lot = order.fulfilment.lotCode ? this.lot(order.fulfilment.lotCode) : undefined;
    if (!lot || lot.status !== "released") {
      // Move the reservation to another released lot if possible.
      if (lot && order.fulfilment.state === "reserved") lot.reserved = Math.max(0, lot.reserved - 1);
      order.fulfilment.state = "not_started";
      if (!this.reserve(order)) {
        this.changed();
        return { ok: false, code: "soldOut" };
      }
    }
    this.changed();
    return { ok: true };
  }

  recordIntent(order: Order, intentId: string, provider: Provider) {
    order.payment.intentId = intentId;
    order.payment.provider = provider;
    order.payment.attempts += 1;
    order.payment.state = "requires_payment";
    this.db.payments[intentId] = {
      intentId,
      orderRef: order.ref,
      provider,
      amountCents: order.totalCents,
      createdAt: this.iso(),
      status: "created",
    };
    this.log(order, "payment_session", `${provider}:${intentId}`);
    this.changed();
  }

  getOrder(ref: string, accessToken: string | null | undefined): Order | null {
    const o = this.db.orders[clean(ref, 20).toUpperCase()];
    if (!o || !accessToken || accessToken.length !== o.accessToken.length) return null;
    let diff = 0;
    for (let i = 0; i < o.accessToken.length; i++) diff |= o.accessToken.charCodeAt(i) ^ accessToken.charCodeAt(i);
    return diff === 0 ? o : null;
  }

  cancelOrder(order: Order): { ok: true } | Fail<OrderError> {
    const cancellable =
      ["requires_payment", "failed", "requires_action", "canceled"].includes(order.payment.state) ||
      (order.payment.state === "due_on_delivery" && ["allocated", "held"].includes(order.fulfilment.state));
    if (!cancellable) return { ok: false, code: "notAllowed" };
    this.release(order);
    order.fulfilment.state = "canceled";
    order.fulfilment.reservationExpiresAt = null;
    order.payment.state = "canceled";
    this.log(order, "canceled_by_customer");
    order.updatedAt = this.iso();
    this.changed();
    return { ok: true };
  }

  /** Expire stale reservations and quotes. Safe to call often. */
  sweep() {
    const nowIso = this.iso();
    let dirty = false;
    for (const o of Object.values(this.db.orders)) {
      if (
        o.fulfilment.state === "reserved" &&
        o.fulfilment.reservationExpiresAt &&
        o.fulfilment.reservationExpiresAt < nowIso &&
        o.payment.state !== "paid" &&
        o.payment.state !== "processing"
      ) {
        this.release(o);
        o.fulfilment.state = "expired";
        o.fulfilment.reservationExpiresAt = null;
        this.log(o, "reservation_expired");
        dirty = true;
      }
    }
    for (const [id, q] of Object.entries(this.db.quotes)) {
      if (q.expiresAt < nowIso) {
        delete this.db.quotes[id];
        dirty = true;
      }
    }
    if (dirty) this.changed();
  }

  /* ─────────────────────────── Payment events ─────────────────────────── */

  /** Verify and apply a signed event (simulator or Stripe). */
  async receiveSigned(payload: string, signature: string | null, secret: string): Promise<{ ok: boolean; result: string }> {
    const valid = await verifySignature(secret, payload, signature, 300, Math.floor(this.now() / 1000));
    if (!valid) return { ok: false, result: "bad_signature" };
    let ev: PaymentEvent;
    try {
      ev = JSON.parse(payload) as PaymentEvent;
    } catch {
      return { ok: false, result: "bad_payload" };
    }
    return { ok: true, result: this.applyEvent(ev) };
  }

  applyEvent(ev: PaymentEvent): string {
    const log = (result: string, orderRef: string | null) => {
      const entry: EventLogEntry = { at: this.iso(), eventId: ev.id, type: ev.type, intentId: ev.intentId, orderRef, result };
      this.db.eventLog.unshift(entry);
      this.db.eventLog.length = Math.min(this.db.eventLog.length, 300);
      this.changed();
      return result;
    };
    if (this.db.processedEvents[ev.id]) return log("duplicate_ignored", this.db.payments[ev.intentId]?.orderRef ?? null);
    this.db.processedEvents[ev.id] = this.now();
    this.db.eventPayloads[ev.id] = ev;

    const pay = this.db.payments[ev.intentId];
    if (!pay) return log("unknown_intent", null);
    const order = this.db.orders[pay.orderRef];
    if (!order) return log("unknown_order", pay.orderRef);
    this.db.lastEventByOrder[order.ref] = ev.id;
    pay.status = ev.type;
    const isCurrent = order.payment.intentId === ev.intentId;
    const st = order.payment.state;

    if (ev.type === "succeeded") {
      if (st === "paid") {
        if (!isCurrent) {
          this.log(order, "duplicate_payment_refund_test", ev.intentId);
          return log("second_payment_refund_test", order.ref);
        }
        return log("already_paid", order.ref);
      }
      order.payment.state = "paid";
      order.payment.lastError = null;
      if (!isCurrent) order.payment.intentId = ev.intentId;
      this.log(order, "paid", ev.intentId);
      this.track("order_accepted");

      // Bind stock now that payment is confirmed.
      if (order.fulfilment.state === "expired" || order.fulfilment.state === "canceled" || order.fulfilment.state === "not_started") {
        order.fulfilment.state = "not_started";
        if (!this.reserve(order)) {
          order.fulfilment.state = "reconcile";
          this.log(order, "reconcile_no_stock");
          this.sendOnce(order, "reconcile");
          order.updatedAt = this.iso();
          return log("paid_reconcile_no_stock", order.ref);
        }
      }
      this.allocate(order);
      const lot = order.fulfilment.lotCode ? this.lot(order.fulfilment.lotCode) : undefined;
      if (!lot || lot.status !== "released") {
        order.fulfilment.state = "reconcile";
        this.log(order, "reconcile_lot_held", lot?.code);
        this.sendOnce(order, "reconcile");
        order.updatedAt = this.iso();
        return log("paid_lot_held_fulfilment_stopped", order.ref);
      }
      this.sendOnce(order, "order_confirmation");
      order.updatedAt = this.iso();
      return log("paid", order.ref);
    }

    // Non-success events never override a confirmed payment and ignore stale intents.
    if (st === "paid" || st === "refunded") return log("ignored_after_paid", order.ref);
    if (!isCurrent) return log("ignored_stale_intent", order.ref);

    if (ev.type === "processing") order.payment.state = "processing";
    else if (ev.type === "requires_action") order.payment.state = "requires_action";
    else if (ev.type === "failed") {
      order.payment.state = "failed";
      order.payment.lastError = ev.failureCode ?? "decline";
      this.track("order_failed");
    } else if (ev.type === "canceled") {
      order.payment.state = "canceled";
      this.release(order);
      order.fulfilment.state = "canceled";
    }
    this.log(order, ev.type, ev.failureCode);
    order.updatedAt = this.iso();
    return log(ev.type, order.ref);
  }

  /* ─────────────────────────────── Simulator ─────────────────────────────── */

  createSimIntent(order: Order): string {
    const id = uid("simpi");
    this.recordIntent(order, id, "simulator");
    return id;
  }

  private async emit(intentId: string, type: PaymentEvent["type"], failureCode?: string) {
    const ev: PaymentEvent = { id: uid("evt_sim"), type, intentId, created: Math.floor(this.now() / 1000), source: "simulator" };
    if (failureCode) ev.failureCode = failureCode;
    const payload = JSON.stringify(ev);
    const sig = await signPayload(this.simSecret, payload, Math.floor(this.now() / 1000));
    const r = await this.receiveSigned(payload, sig, this.simSecret);
    if (this.db.sim.duplicateEvents) await this.receiveSigned(payload, sig, this.simSecret);
    return r;
  }

  /**
   * Confirm a simulated payment. Card outcomes follow Stripe's public test numbers;
   * wallet outcomes come from the simulator control in the wallet sheet.
   */
  async simConfirm(
    order: Order,
    opts: { outcome?: SimOutcome; card?: { number: string; expiry: string; cvc: string } },
  ): Promise<{ ok: true; order: Order; next: "done" | "challenge" | "pending" } | Fail<OrderError>> {
    const intentId = order.payment.intentId;
    if (!intentId || !this.db.payments[intentId]) return { ok: false, code: "orderNotFound" };
    let outcome: SimOutcome = opts.outcome ?? "succeed";
    if (opts.card) {
      const num = opts.card.number.replace(/\D/g, "");
      const [mm, yy] = opts.card.expiry.split("/").map((s) => Number(s.trim()));
      const validExp = !!mm && mm >= 1 && mm <= 12 && yy !== undefined && Number.isFinite(yy);
      if (!luhn(num) || !validExp || !/^\d{3,4}$/.test(opts.card.cvc.trim())) return { ok: false, code: "card" };
      outcome = SIM_CARDS[num] ?? "succeed";
    }
    if (this.db.sim.latencyMs) await new Promise((r) => setTimeout(r, this.db.sim.latencyMs));

    if (outcome === "succeed") {
      if (this.db.sim.outOfOrderEvents) {
        await this.emit(intentId, "succeeded");
        await this.emit(intentId, "processing"); // arrives late; must be ignored
      } else {
        await this.emit(intentId, "succeeded");
      }
      return { ok: true, order, next: "done" };
    }
    if (outcome === "decline") {
      await this.emit(intentId, "failed", "card_declined");
      return { ok: false, code: "decline" };
    }
    if (outcome === "challenge") {
      await this.emit(intentId, "requires_action");
      return { ok: true, order, next: "challenge" };
    }
    await this.emit(intentId, "processing");
    this.schedule(() => void this.emit(intentId, "succeeded"), this.db.sim.pendingDelayMs);
    return { ok: true, order, next: "pending" };
  }

  async simAuthenticate(order: Order, pass: boolean): Promise<{ ok: true; order: Order } | Fail<OrderError>> {
    const intentId = order.payment.intentId;
    if (!intentId || order.payment.state !== "requires_action") return { ok: false, code: "notAllowed" };
    if (pass) {
      await this.emit(intentId, "succeeded");
      return { ok: true, order };
    }
    await this.emit(intentId, "failed", "authentication_failed");
    return { ok: false, code: "challengeFailed" };
  }

  /** Ops: re-deliver the last event for an order (duplicate-callback test). */
  async replayLastEvent(ref: string) {
    const id = this.db.lastEventByOrder[ref];
    const ev = id ? this.db.eventPayloads[id] : undefined;
    if (!ev) return "no_event";
    const payload = JSON.stringify(ev);
    return (await this.receiveSigned(payload, await signPayload(this.simSecret, payload, Math.floor(this.now() / 1000)), this.simSecret)).result;
  }

  /** Ops: deliver a stale "processing" event after the fact (out-of-order test). */
  async sendLateProcessing(ref: string) {
    const o = this.db.orders[ref];
    if (!o?.payment.intentId) return "no_intent";
    return (await this.emit(o.payment.intentId, "processing")).result;
  }

  /* ─────────────────────────────── Operations ─────────────────────────────── */

  setLotStatus(code: string, status: LotStatus) {
    const lot = this.lot(code);
    if (!lot) return false;
    lot.status = status;
    lot.reportState =
      status === "on_hold" ? "on_hold" : status === "awaiting_documents" ? "awaiting" : lot.correction ? "corrected" : "verified";
    for (const o of Object.values(this.db.orders)) {
      if (o.fulfilment.lotCode !== code) continue;
      if (status !== "released" && o.fulfilment.state === "allocated") {
        o.fulfilment.state = "held";
        this.log(o, "dispatch_held", code);
      } else if (status === "released" && o.fulfilment.state === "held") {
        o.fulfilment.state = this.isAllocated(o) ? "allocated" : "reserved";
        this.log(o, "dispatch_released", code);
      }
    }
    this.changed();
    return true;
  }

  /** Create at most one (test) courier booking per order. Never contacts a courier. */
  simulateDispatch(ref: string): { ok: true; bookingId: string } | Fail<OrderError> {
    const o = this.db.orders[ref];
    if (!o) return { ok: false, code: "orderNotFound" };
    if (o.fulfilment.bookingId) return { ok: true, bookingId: o.fulfilment.bookingId };
    const lot = o.fulfilment.lotCode ? this.lot(o.fulfilment.lotCode) : undefined;
    if (!lot || lot.status !== "released") return { ok: false, code: "lotHeld" };
    if (o.fulfilment.state !== "allocated" || !["paid", "due_on_delivery"].includes(o.payment.state))
      return { ok: false, code: "notAllowed" };
    o.fulfilment.bookingId = `TEST-BOOKING-${randomCode(6)}`;
    o.fulfilment.state = "test_booking_created";
    lot.allocated = Math.max(0, lot.allocated - 1);
    lot.onHand = Math.max(0, lot.onHand - 1);
    this.log(o, "test_booking", o.fulfilment.bookingId);
    this.changed();
    return { ok: true, bookingId: o.fulfilment.bookingId };
  }

  simulateDelivered(ref: string): { ok: true } | Fail<OrderError> {
    const o = this.db.orders[ref];
    if (!o) return { ok: false, code: "orderNotFound" };
    if (o.fulfilment.state !== "test_booking_created") return { ok: false, code: "notAllowed" };
    o.fulfilment.state = "delivered";
    o.fulfilment.deliveredAt = this.iso();
    if (o.payment.state === "due_on_delivery") o.payment.state = "paid";
    this.log(o, "delivered_sim");
    this.changed();
    return { ok: true };
  }

  /** Withdrawal function remains available until 14 days after delivery (subject to legal review). */
  withdrawalDeadline(o: Order): string | null {
    if (o.withdrawalRef) return null;
    if (!["paid", "due_on_delivery"].includes(o.payment.state)) return null;
    if (o.fulfilment.state === "canceled") return null;
    if (!o.fulfilment.deliveredAt) return "open";
    const end = new Date(new Date(o.fulfilment.deliveredAt).getTime() + 14 * 86_400_000).toISOString();
    return end > this.iso() ? end : null;
  }

  setSim(patch: Partial<SimSettings>) {
    Object.assign(this.db.sim, patch);
    this.changed();
  }

  reset() {
    const sim = this.db.sim;
    this.db = freshDB();
    this.db.sim = sim;
    this.changed();
  }

  /* ───────────────────────── Withdrawals and enquiries ───────────────────────── */

  validateWithdrawal(input: { name?: string; orderRef?: string; contact?: string; statement?: string }) {
    const v = {
      name: clean(input.name, 80),
      orderRef: clean(input.orderRef, 20).toUpperCase(),
      contact: clean(input.contact, 254),
      statement: clean(input.statement, 1000),
    };
    const errors: FieldErrors = {};
    if (v.name.length < 2) errors.name = "name";
    if (!v.orderRef) errors.orderRef = "required";
    if (!isEmail(v.contact) && !normalisePhone(v.contact)) errors.contact = "email";
    return { values: v, errors };
  }

  submitWithdrawal(input: { name?: string; orderRef?: string; contact?: string; statement?: string }, locale: Locale) {
    const { values, errors } = this.validateWithdrawal(input);
    if (Object.keys(errors).length) return { ok: false as const, code: "validation" as const, fields: errors };
    const order = this.db.orders[values.orderRef];
    const w: Withdrawal = {
      ref: `W-${randomCode(4)}-${randomCode(4)}`,
      submittedAt: this.iso(),
      locale,
      ...values,
      orderFound: !!order,
    };
    this.db.withdrawals.unshift(w);
    if (order) {
      order.withdrawalRef = w.ref;
      this.log(order, "withdrawal_submitted", w.ref);
    }
    this.pushOutbox("withdrawal_ack", locale, values.contact, w.ref, { withdrawal: w, order });
    this.changed();
    return { ok: true as const, withdrawal: w };
  }

  submitEnquiry(input: { company?: string; replyChannel?: string; replyDetail?: string; message?: string }, locale: Locale) {
    const replyChannel = input.replyChannel === "phone" ? "phone" : "email";
    const e: Enquiry = {
      id: uid("enq"),
      createdAt: this.iso(),
      locale,
      company: clean(input.company, 120),
      replyChannel,
      replyDetail: clean(input.replyDetail, 254),
      message: clean(input.message, 2000),
      status: "test_inbox",
    };
    const errors: FieldErrors = {};
    if (e.company.length < 2) errors.company = "errorCompany";
    if (replyChannel === "email" ? !isEmail(e.replyDetail) : !normalisePhone(e.replyDetail))
      errors.replyDetail = replyChannel === "email" ? "email" : "phone";
    if (Object.keys(errors).length) return { ok: false as const, code: "validation" as const, fields: errors, values: e };
    this.db.enquiries.unshift(e);
    this.pushOutbox("enquiry_routing", locale, "test-inbox@preview.invalid", e.id, { enquiry: e });
    this.track("trade_form_submit");
    this.changed();
    return { ok: true as const, enquiry: e };
  }

  /* ─────────────────────────────── Outbox ─────────────────────────────── */

  private sendOnce(order: Order, kind: "order_confirmation" | "cod_confirmation" | "reconcile") {
    if (kind !== "reconcile" && order.confirmationSent) return;
    if (kind !== "reconcile") order.confirmationSent = true;
    if (kind === "reconcile" && this.db.outbox.some((m) => m.kind === "reconcile" && m.related === order.ref)) return;
    this.pushOutbox(kind, order.locale, order.contact.email, order.ref, { order });
  }

  private pushOutbox(
    kind: OutboxMessage["kind"],
    locale: Locale,
    to: string,
    related: string,
    ctx: { order?: Order; withdrawal?: Withdrawal; enquiry?: Enquiry },
  ) {
    const { subject, html } = this.renderEmail(kind, { locale, ...ctx });
    this.db.outbox.unshift({ id: uid("msg"), createdAt: this.iso(), kind, locale, to, subject, html, related, sent: false });
    this.db.outbox.length = Math.min(this.db.outbox.length, 200);
  }

  /* ─────────────────────────────── Metrics ─────────────────────────────── */

  track(name: string) {
    if (!METRIC_EVENTS.has(name)) return false;
    this.db.metrics.counts[name] = (this.db.metrics.counts[name] ?? 0) + 1;
    return true;
  }

  recordTiming(t: Omit<TimingRecord, "at">, orderRef?: string) {
    const rec: TimingRecord = { ...t, at: this.iso() };
    this.db.metrics.timings.push(rec);
    if (this.db.metrics.timings.length > 2000) this.db.metrics.timings.shift();
    const o = orderRef ? this.db.orders[orderRef] : undefined;
    if (o && o.timingMs === null) {
      o.timingMs = t.ms;
      o.timingLabel = `${t.mode}/${t.path}`;
    }
    this.changed();
  }

  timingSummary() {
    const groups = new Map<string, TimingRecord[]>();
    for (const t of this.db.metrics.timings) {
      const k = `${t.mode} · ${t.path} · ${t.outcome}`;
      groups.set(k, [...(groups.get(k) ?? []), t]);
    }
    return [...groups.entries()]
      .map(([key, list]) => {
        const ms = list.map((t) => t.ms).sort((a, b) => a - b);
        return {
          key,
          n: list.length,
          median: percentile(ms, 0.5),
          p75: percentile(ms, 0.75),
          min: ms[0] ?? null,
          max: ms[ms.length - 1] ?? null,
          warm: list.filter((t) => t.warm).length,
        };
      })
      .sort((a, b) => a.key.localeCompare(b.key));
  }

  private log(order: Order, type: string, note?: string) {
    order.timeline.push({ at: this.iso(), type, ...(note ? { note } : {}) });
  }

  /** Town name for an address postcode, for display. */
  static townFor(postcode: string, locale: Locale) {
    return townForPostcode(postcode)?.name[locale] ?? null;
  }
}
