import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { ConfigError, loadConfig } from "../src/config.js";
import { bg } from "../src/content/i18n/bg.js";
import { en } from "../src/content/i18n/en.js";
import { money, unitPricePerKg } from "../src/domain/money.js";
import { Shop } from "../src/domain/shop.js";
import { signPayload, verifySignature } from "../src/domain/signature.js";
import type { Contact, DeliveryInput, PaymentMethod } from "../src/domain/types.js";
import { renderEmail } from "../src/web/emails.js";

const contact: Contact = { name: "Иван Петров", phone: "0888 123 456", email: "ivan@example.test" };
const address: DeliveryInput = { type: "address", street: "ул. Тестова 1", postcode: "1000", town: "София" };

function makeShop(opts: { now?: () => number; schedule?: (fn: () => void, ms: number) => void } = {}) {
  return new Shop({ renderEmail, simulatorSecret: "test-secret", now: opts.now, schedule: opts.schedule ?? ((fn) => fn()) });
}
const total = (dest: DeliveryInput["type"], pay: PaymentMethod) =>
  3500 + { address: 400, office: 350, locker: 300 }[dest] + (pay === "cod" ? 120 : 0);
let n = 0;
const attempt = () => `att_test_${++n}_xxxxxxxx`;

function place(shop: Shop, o: Partial<Parameters<Shop["placeOrder"]>[0]> = {}) {
  const payment = o.payment ?? "card";
  const delivery = o.delivery ?? address;
  return shop.placeOrder({
    attemptId: attempt(),
    quoteId: "",
    expectedTotalCents: total(delivery.type, payment),
    delivery,
    contact,
    payment,
    locale: "bg",
    provider: payment === "cod" ? "none" : "simulator",
    ...o,
  });
}
const goodCard = { number: "4242 4242 4242 4242", expiry: "12/30", cvc: "123" };
const lot = (shop: Shop, code: string) => shop.lot(code)!;
const available = (shop: Shop) => shop.db.lots.filter((l) => l.status === "released").reduce((a, l) => a + shop.available(l), 0);

function keys(o: unknown, prefix = ""): string[] {
  if (typeof o !== "object" || o === null) return [prefix];
  return Object.entries(o).flatMap(([k, v]) => (typeof v === "function" ? [`${prefix}${k}()`] : keys(v, `${prefix}${k}.`)));
}

describe("content", () => {
  it("English has exactly the same keys as Bulgarian", () => {
    assert.deepEqual(keys(en).sort(), keys(bg).sort());
  });
  it("no empty strings in either language", () => {
    const empties = (o: unknown, p = ""): string[] =>
      typeof o === "string" ? (o.trim() ? [] : [p]) : typeof o === "object" && o ? Object.entries(o).flatMap(([k, v]) => empties(v, `${p}.${k}`)) : [];
    assert.deepEqual(empties(bg), []);
    assert.deepEqual(empties(en), []);
  });
  it("copy avoids prohibited claims", () => {
    const text = JSON.stringify(bg) + JSON.stringify(en);
    for (const banned of [/афродизи/i, /aphrodis/i, /\bhigh\b/i, /psychedel/i, /dose\b/i, /доза/i, /guaranteed safe/i, /organic/i, /био\b/i, /cure/i, /лекува/i])
      assert.equal(banned.test(text), false, `found ${banned}`);
  });
});

describe("money", () => {
  it("formats euro cents per locale", () => {
    assert.equal(money(3500, "bg").replace(/\s/g, " "), "35,00 €");
    assert.equal(money(3900, "en"), "€39.00");
    assert.equal(unitPricePerKg(3500, 50), 70000);
    assert.throws(() => money(35.5, "bg"));
  });
});

describe("delivery quotes", () => {
  const shop = makeShop();
  it("prices address, office and locker", () => {
    const a = shop.quote({ type: "address", postcode: "1000" }, "card");
    assert.ok(a.ok && a.quote.totalCents === 3900);
    const o = shop.quote({ type: "office", pointId: "OF-011" }, "cod");
    assert.ok(o.ok && o.quote.totalCents === 3500 + 350 + 120);
  });
  it("rejects unsupported, foreign and malformed destinations", () => {
    assert.deepEqual(shop.quote({ type: "address", postcode: "9999" }, "card"), { ok: false, code: "unsupportedArea" });
    assert.deepEqual(shop.quote({ type: "address", postcode: "1000", country: "GR" }, "card"), { ok: false, code: "foreignAddress" });
    assert.deepEqual(shop.quote({ type: "address", postcode: "12" }, "card"), { ok: false, code: "postcode" });
  });
  it("lockers never take cash on delivery; inactive points are refused", () => {
    assert.deepEqual(shop.quote({ type: "locker", pointId: "LK-011" }, "cod"), { ok: false, code: "codUnavailable" });
    assert.deepEqual(shop.quote({ type: "locker", pointId: "LK-012" }, "card"), { ok: false, code: "pointUnavailable" });
  });
});

describe("orders", () => {
  it("COD: accepted as due on delivery, stock allocated once, one confirmation", () => {
    const shop = makeShop();
    const before = available(shop);
    const r = place(shop, { payment: "cod", attemptId: "att_cod_once_123" });
    assert.ok(r.ok);
    assert.equal(r.order.payment.state, "due_on_delivery");
    assert.equal(r.order.fulfilment.state, "allocated");
    const again = place(shop, { payment: "cod", attemptId: "att_cod_once_123" });
    assert.ok(again.ok && again.existing && again.order.ref === r.order.ref);
    assert.equal(available(shop), before - 1);
    assert.equal(shop.db.outbox.filter((m) => m.related === r.order.ref).length, 1);
    assert.equal(Object.keys(shop.db.orders).length, 1);
  });

  it("FEFO allocation: the earliest best-before released lot is used first", () => {
    const shop = makeShop();
    const r = place(shop, { payment: "cod" });
    assert.ok(r.ok && r.order.fulfilment.lotCode === "DEMO-NP-048");
  });

  it("server price authority: a stale total forces a visible re-quote", () => {
    const shop = makeShop();
    const r = place(shop, { expectedTotalCents: 3000 });
    assert.ok(!r.ok && r.code === "requote" && r.quote?.totalCents === 3900);
    assert.equal(Object.keys(shop.db.orders).length, 0);
  });

  it("validates contact and address fields", () => {
    const shop = makeShop();
    const r = place(shop, { contact: { name: "A", phone: "123", email: "x" }, delivery: { type: "address", postcode: "10" } });
    assert.ok(!r.ok && r.code === "validation");
    assert.deepEqual(Object.keys(r.fields!).sort(), ["email", "name", "phone", "postcode", "street", "town"]);
  });

  it("a point that becomes unavailable is refused at commit", () => {
    const shop = makeShop();
    const r = place(shop, { delivery: { type: "locker", pointId: "LK-019" } });
    assert.ok(!r.ok && r.code === "pointUnavailable");
  });
});

describe("payments", () => {
  it("card success → paid; duplicate and out-of-order events are harmless", async () => {
    const shop = makeShop();
    shop.setSim({ duplicateEvents: true, outOfOrderEvents: true });
    const before = available(shop);
    const r = place(shop);
    assert.ok(r.ok);
    shop.createSimIntent(r.order);
    const c = await shop.simConfirm(r.order, { card: goodCard });
    assert.ok(c.ok && c.next === "done");
    assert.equal(r.order.payment.state, "paid");
    assert.equal(r.order.fulfilment.state, "allocated");
    assert.equal(await shop.replayLastEvent(r.order.ref), "duplicate_ignored");
    assert.equal(await shop.sendLateProcessing(r.order.ref), "ignored_after_paid");
    assert.equal(r.order.payment.state, "paid");
    assert.equal(available(shop), before - 1);
    assert.equal(shop.db.outbox.filter((m) => m.kind === "order_confirmation").length, 1);
    assert.ok(shop.db.eventLog.some((e) => e.result === "duplicate_ignored"));
  });

  it("decline keeps the selection; retry on the same attempt makes one order", async () => {
    const shop = makeShop();
    const att = "att_retry_same_1";
    const r1 = place(shop, { attemptId: att });
    assert.ok(r1.ok);
    shop.createSimIntent(r1.order);
    const c1 = await shop.simConfirm(r1.order, { card: { ...goodCard, number: "4000 0000 0000 0002" } });
    assert.ok(!c1.ok && c1.code === "decline");
    assert.equal(r1.order.payment.state, "failed");
    const r2 = place(shop, { attemptId: att });
    assert.ok(r2.ok && r2.order.ref === r1.order.ref);
    shop.createSimIntent(r2.order);
    const c2 = await shop.simConfirm(r2.order, { card: goodCard });
    assert.ok(c2.ok);
    assert.equal(Object.keys(shop.db.orders).length, 1);
    assert.equal(r2.order.payment.state, "paid");
    assert.equal(r2.order.payment.attempts, 2);
  });

  it("bank challenge → requires_action → authenticate → paid", async () => {
    const shop = makeShop();
    const r = place(shop);
    assert.ok(r.ok);
    shop.createSimIntent(r.order);
    const c = await shop.simConfirm(r.order, { card: { ...goodCard, number: "4000 0027 6000 3184" } });
    assert.ok(c.ok && c.next === "challenge");
    assert.equal(r.order.payment.state, "requires_action");
    const a = await shop.simAuthenticate(r.order, true);
    assert.ok(a.ok);
    assert.equal(r.order.payment.state, "paid");
  });

  it("pending payment shows processing, then resolves to paid", async () => {
    const queued: Array<() => void> = [];
    const shop = makeShop({ schedule: (fn) => queued.push(fn) });
    const r = place(shop, { payment: "wallet" });
    assert.ok(r.ok);
    shop.createSimIntent(r.order);
    const c = await shop.simConfirm(r.order, { outcome: "processing" });
    assert.ok(c.ok && c.next === "pending");
    assert.equal(r.order.payment.state, "processing");
    queued.forEach((f) => f());
    await new Promise((res) => setTimeout(res, 20));
    assert.equal(r.order.payment.state, "paid");
  });

  it("rejects invalid card numbers before contacting the processor", async () => {
    const shop = makeShop();
    const r = place(shop);
    assert.ok(r.ok);
    shop.createSimIntent(r.order);
    const c = await shop.simConfirm(r.order, { card: { number: "4242 4242 4242 4241", expiry: "12/30", cvc: "123" } });
    assert.ok(!c.ok && c.code === "card");
  });
});

describe("lot holds and reservations", () => {
  it("held lots are skipped before the payment session; nothing sellable → sold out", () => {
    const shop = makeShop();
    const r = place(shop);
    assert.ok(r.ok && r.order.fulfilment.lotCode === "DEMO-NP-048");
    shop.setLotStatus("DEMO-NP-048", "on_hold");
    assert.ok(shop.ensureSellableReservation(r.order).ok);
    assert.equal(r.order.fulfilment.lotCode, "DEMO-NP-050");
    shop.setLotStatus("DEMO-NP-050", "on_hold");
    assert.equal(shop.stockState(), "sold_out");
    const r2 = place(shop);
    assert.ok(!r2.ok && r2.code === "soldOut");
  });

  it("payment success arriving after a hold stops fulfilment and reconciles", async () => {
    const shop = makeShop();
    const r = place(shop);
    assert.ok(r.ok);
    shop.createSimIntent(r.order);
    shop.setLotStatus(r.order.fulfilment.lotCode!, "on_hold");
    await shop.simConfirm(r.order, { card: goodCard });
    assert.equal(r.order.payment.state, "paid");
    assert.equal(r.order.fulfilment.state, "reconcile");
    assert.ok(shop.db.outbox.some((m) => m.kind === "reconcile" && m.related === r.order.ref));
    assert.equal(shop.simulateDispatch(r.order.ref).ok, false);
  });

  it("expired reservations release stock; a late success re-reserves", async () => {
    let now = Date.parse("2026-11-29T10:00:00Z");
    const shop = makeShop({ now: () => now });
    const before = available(shop);
    const r = place(shop);
    assert.ok(r.ok);
    shop.createSimIntent(r.order);
    assert.equal(available(shop), before - 1);
    now += 16 * 60_000;
    shop.sweep();
    assert.equal(r.order.fulfilment.state, "expired");
    assert.equal(available(shop), before);
    await shop.simConfirm(r.order, { card: goodCard });
    assert.equal(r.order.payment.state, "paid");
    assert.equal(r.order.fulfilment.state, "allocated");
    assert.equal(available(shop), before - 1);
  });

  it("at most one courier booking per order", () => {
    const shop = makeShop();
    const r = place(shop, { payment: "cod" });
    assert.ok(r.ok);
    const b1 = shop.simulateDispatch(r.order.ref);
    const b2 = shop.simulateDispatch(r.order.ref);
    assert.ok(b1.ok && b2.ok && b1.bookingId === b2.bookingId);
    assert.equal(r.order.timeline.filter((e) => e.type === "test_booking").length, 1);
  });

  it("customer can cancel an unpaid order and the jar is released", () => {
    const shop = makeShop();
    const before = available(shop);
    const r = place(shop);
    assert.ok(r.ok);
    assert.ok(shop.cancelOrder(r.order).ok);
    assert.equal(available(shop), before);
  });
});

describe("withdrawal, enquiries, metrics", () => {
  it("records a durable withdrawal acknowledgement linked to the order", () => {
    const shop = makeShop();
    const r = place(shop, { payment: "cod" });
    assert.ok(r.ok);
    const w = shop.submitWithdrawal({ name: "Иван Петров", orderRef: r.order.ref.toLowerCase(), contact: "ivan@example.test" }, "bg");
    assert.ok(w.ok);
    assert.match(w.withdrawal.ref, /^W-/);
    assert.ok(w.withdrawal.submittedAt);
    assert.equal(r.order.withdrawalRef, w.withdrawal.ref);
    assert.ok(shop.db.outbox.some((m) => m.kind === "withdrawal_ack" && m.html.includes(w.withdrawal.ref)));
  });
  it("trade enquiry needs a company and one reply method", () => {
    const shop = makeShop();
    const bad = shop.submitEnquiry({ company: "", replyChannel: "phone", replyDetail: "abc" }, "bg");
    assert.ok(!bad.ok && bad.fields.company && bad.fields.replyDetail === "phone");
    const ok = shop.submitEnquiry({ company: "Магазин ООД", replyChannel: "email", replyDetail: "shop@example.test" }, "en");
    assert.ok(ok.ok);
  });
  it("metrics accept only whitelisted, non-personal events", () => {
    const shop = makeShop();
    assert.equal(shop.track("order_start"), true);
    assert.equal(shop.track("email:ivan@example.test"), false);
  });
  it("normalises lot codes", () => {
    assert.equal(Shop.normaliseLotCode(" demo np 050 "), "DEMO-NP-050");
    assert.equal(Shop.normaliseLotCode("demo-np050"), "DEMO-NP-050");
  });
});

describe("signatures and config", () => {
  it("verifies Stripe-style signatures and rejects tampering or old timestamps", async () => {
    const payload = JSON.stringify({ id: "evt_1" });
    const sig = await signPayload("whsec_test", payload);
    assert.equal(await verifySignature("whsec_test", payload, sig), true);
    assert.equal(await verifySignature("whsec_test", payload + " ", sig), false);
    const old = await signPayload("whsec_test", payload, Math.floor(Date.now() / 1000) - 3600);
    assert.equal(await verifySignature("whsec_test", payload, old), false);
  });
  it("refuses live Stripe keys and half-configured Stripe", () => {
    assert.throws(() => loadConfig({ STRIPE_SECRET_KEY: "sk_live_abc" } as NodeJS.ProcessEnv), ConfigError);
    assert.throws(() => loadConfig({ STRIPE_PUBLISHABLE_KEY: "pk_live_abc" } as NodeJS.ProcessEnv), ConfigError);
    assert.throws(() => loadConfig({ STRIPE_SECRET_KEY: "sk_test_abc" } as NodeJS.ProcessEnv), ConfigError);
    assert.equal(loadConfig({} as NodeJS.ProcessEnv).paymentMode, "simulator");
    assert.equal(loadConfig({ STRIPE_SECRET_KEY: "sk_test_a", STRIPE_PUBLISHABLE_KEY: "pk_test_b" } as NodeJS.ProcessEnv).paymentMode, "stripe_test");
  });
});
