/**
 * Minimal Stripe TEST-MODE adapter using the REST API directly (no SDK dependency).
 * Only ever constructed with sk_test_ keys — config.ts refuses live keys.
 *
 * NOTE: written against Stripe's documented PaymentIntents API but not exercised against
 * Stripe from this build environment (no test keys / network). See README → "Stripe test mode".
 */
import type { PaymentEvent } from "../domain/types.js";

export interface StripeIntent {
  id: string;
  client_secret: string;
  status: string;
  amount: number;
  metadata?: Record<string, string>;
}

export class StripeTest {
  constructor(private secretKey: string) {
    if (!secretKey.startsWith("sk_test_")) throw new Error("StripeTest requires a sk_test_ key");
  }

  private async call<T>(method: "GET" | "POST", path: string, body?: Record<string, string>, idempotencyKey?: string): Promise<T> {
    const res = await fetch(`https://api.stripe.com/v1${path}`, {
      method,
      headers: {
        Authorization: `Bearer ${this.secretKey}`,
        "Content-Type": "application/x-www-form-urlencoded",
        "Stripe-Version": "2024-06-20",
        ...(idempotencyKey ? { "Idempotency-Key": idempotencyKey } : {}),
      },
      body: body ? new URLSearchParams(body).toString() : undefined,
    });
    const json = (await res.json()) as T & { error?: { message: string } };
    if (!res.ok) throw new Error(json.error?.message ?? `Stripe ${res.status}`);
    return json;
  }

  createIntent(o: { amountCents: number; orderRef: string; attempt: number; method: "wallet" | "card"; email: string }) {
    return this.call<StripeIntent>(
      "POST",
      "/payment_intents",
      {
        amount: String(o.amountCents),
        currency: "eur",
        "automatic_payment_methods[enabled]": "true",
        receipt_email: o.email,
        description: `TEST order ${o.orderRef}`,
        "metadata[order_ref]": o.orderRef,
        "metadata[test_order]": "true",
        "metadata[route]": o.method,
      },
      `${o.orderRef}-${o.attempt}`,
    );
  }

  retrieveIntent(id: string) {
    return this.call<StripeIntent>("GET", `/payment_intents/${encodeURIComponent(id)}`);
  }
}

/** Map a Stripe webhook event to the shop's payment event. */
export function mapStripeEvent(raw: { id: string; type: string; created: number; data: { object: { id: string; last_payment_error?: { code?: string } } } }): PaymentEvent | null {
  const map: Record<string, PaymentEvent["type"]> = {
    "payment_intent.succeeded": "succeeded",
    "payment_intent.processing": "processing",
    "payment_intent.payment_failed": "failed",
    "payment_intent.canceled": "canceled",
    "payment_intent.requires_action": "requires_action",
  };
  const type = map[raw.type];
  if (!type) return null;
  const ev: PaymentEvent = { id: raw.id, type, intentId: raw.data.object.id, created: raw.created, source: "stripe" };
  const code = raw.data.object.last_payment_error?.code;
  if (code) ev.failureCode = code;
  return ev;
}

/** Map a retrieved PaymentIntent status to an event (used by the client-triggered sync). */
export function intentStatusEvent(pi: StripeIntent): PaymentEvent | null {
  const map: Record<string, PaymentEvent["type"]> = {
    succeeded: "succeeded",
    processing: "processing",
    requires_action: "requires_action",
    canceled: "canceled",
    requires_payment_method: "failed",
  };
  const type = map[pi.status];
  if (!type) return null;
  return { id: `sync_${pi.id}_${pi.status}`, type, intentId: pi.id, created: Math.floor(Date.now() / 1000), source: "stripe" };
}
