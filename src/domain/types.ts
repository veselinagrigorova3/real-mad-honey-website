import type { DestType, LotSeed, LotStatus } from "../content/seed.js";
import type { Locale } from "../content/types.js";

export type { DestType, LotStatus };
export type PaymentMethod = "wallet" | "card" | "cod";
export type Provider = "simulator" | "stripe_test" | "none";
export type PaymentState =
  | "requires_payment"
  | "requires_action"
  | "processing"
  | "paid"
  | "failed"
  | "canceled"
  | "due_on_delivery"
  | "refunded";
export type FulfilState =
  | "not_started"
  | "reserved"
  | "allocated"
  | "held"
  | "reconcile"
  | "test_booking_created"
  | "delivered"
  | "expired"
  | "canceled";

export interface LotRecord extends LotSeed {
  reserved: number;
  allocated: number;
}

export interface DeliveryInput {
  type: DestType;
  postcode?: string;
  town?: string;
  street?: string;
  pointId?: string;
  country?: string;
}

export interface Quote {
  id: string;
  createdAt: string;
  expiresAt: string;
  destType: DestType;
  postcode: string | null;
  pointId: string | null;
  payment: PaymentMethod;
  itemCents: number;
  shippingCents: number;
  codFeeCents: number;
  totalCents: number;
  codAvailable: boolean;
}

export interface Contact {
  name: string;
  phone: string;
  email: string;
}

export interface TimelineEntry {
  at: string;
  type: string;
  note?: string;
}

export interface Order {
  ref: string;
  accessToken: string;
  attemptId: string;
  test: true;
  createdAt: string;
  updatedAt: string;
  locale: Locale;
  sku: string;
  quantity: 1;
  itemCents: number;
  shippingCents: number;
  codFeeCents: number;
  totalCents: number;
  currency: "EUR";
  quoteId: string;
  delivery: {
    type: DestType;
    postcode: string | null;
    town: string | null;
    street: string | null;
    pointId: string | null;
    pointLabel: string | null;
  };
  contact: Contact;
  payment: {
    method: PaymentMethod;
    provider: Provider;
    state: PaymentState;
    intentId: string | null;
    attempts: number;
    lastError: string | null;
  };
  fulfilment: {
    state: FulfilState;
    lotCode: string | null;
    reservationExpiresAt: string | null;
    bookingId: string | null;
    deliveredAt: string | null;
  };
  confirmationSent: boolean;
  withdrawalRef: string | null;
  timingMs: number | null;
  timingLabel: string | null;
  timeline: TimelineEntry[];
}

export interface PaymentRecord {
  intentId: string;
  orderRef: string;
  provider: Provider;
  amountCents: number;
  createdAt: string;
  status: string;
}

export interface PaymentEvent {
  id: string;
  type: "succeeded" | "processing" | "failed" | "canceled" | "requires_action";
  intentId: string;
  created: number;
  failureCode?: string;
  source: "simulator" | "stripe";
}

export interface EventLogEntry {
  at: string;
  eventId: string;
  type: string;
  intentId: string;
  orderRef: string | null;
  result: string;
}

export interface Enquiry {
  id: string;
  createdAt: string;
  locale: Locale;
  company: string;
  replyChannel: "email" | "phone";
  replyDetail: string;
  message: string;
  status: "test_inbox";
}

export interface Withdrawal {
  ref: string;
  submittedAt: string;
  locale: Locale;
  name: string;
  orderRef: string;
  contact: string;
  statement: string;
  orderFound: boolean;
}

export interface OutboxMessage {
  id: string;
  createdAt: string;
  kind: "order_confirmation" | "cod_confirmation" | "reconcile" | "withdrawal_ack" | "enquiry_routing";
  locale: Locale;
  to: string;
  subject: string;
  html: string;
  related: string;
  sent: false;
}

export interface TimingRecord {
  at: string;
  path: string; // express | card | cod | pickup-*
  mode: "simulator" | "stripe_test";
  ms: number;
  outcome: "confirmed" | "pending" | "declined" | "canceled" | "error";
  warm: boolean;
  connection: string;
  device: string;
  sinceOrderButtonMs: number | null;
  firstInteractionMs: number | null;
}

export interface SimSettings {
  duplicateEvents: boolean;
  outOfOrderEvents: boolean;
  pendingDelayMs: number;
  latencyMs: number;
}

export interface DB {
  version: 1;
  lots: LotRecord[];
  quotes: Record<string, Quote>;
  orders: Record<string, Order>;
  ordersByAttempt: Record<string, string>;
  payments: Record<string, PaymentRecord>;
  processedEvents: Record<string, number>;
  lastEventByOrder: Record<string, string>;
  eventPayloads: Record<string, PaymentEvent>;
  eventLog: EventLogEntry[];
  enquiries: Enquiry[];
  withdrawals: Withdrawal[];
  outbox: OutboxMessage[];
  metrics: { counts: Record<string, number>; timings: TimingRecord[] };
  sim: SimSettings;
}

export type Fail<C extends string = string> = { ok: false; code: C; fields?: Record<string, string>; quote?: Quote };
export type Result<T, C extends string = string> = ({ ok: true } & T) | Fail<C>;
