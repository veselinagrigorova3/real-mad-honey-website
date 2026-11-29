/**
 * Internal operator console for the private preview (English + Bulgarian labels).
 * Lets testers hold lots, simulate dispatch, replay webhooks and read the outbox.
 */
import type { AppConfig } from "../config.js";
import { dateTime, money } from "../domain/money.js";
import type { Shop } from "../domain/shop.js";
import { html, raw, type Raw } from "./html.js";

const btn = (action: string, label: string, fields: Record<string, string> = {}, quiet = true) =>
  html`<form class="inline" method="post" action="/preview/ops">${Object.entries(fields).map(
    ([k, v]) => html`<input type="hidden" name="${k}" value="${v}">`,
  )}<input type="hidden" name="op" value="${action}"><button class="btn btn--small ${quiet ? "btn--quiet" : ""}" type="submit">${label}</button></form>`;

export function opsBody(shop: Shop, cfg: AppConfig, flash: string | null, outboxId: string | null): Raw {
  const db = shop.db;
  const orders = Object.values(db.orders).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const counts = Object.entries(db.metrics.counts).sort();
  const timings = shop.timingSummary();
  const msg = outboxId ? db.outbox.find((m) => m.id === outboxId) : db.outbox[0];
  return html`<div class="wrap ops" style="padding-block:2rem 4rem">
    <h1 style="font-size:var(--s3)">Preview operations · Операции</h1>
    <p class="muted">Payment mode: <strong>${cfg.paymentMode === "stripe_test" ? "Stripe test mode" : "Simulator"}</strong>. Production fulfilment is disabled. Nothing here charges, ships or messages anyone.</p>
    ${flash ? html`<p class="notice notice--ok" role="status" style="margin-top:1rem">${flash}</p>` : ""}

    <h2 style="margin-top:2rem">Lots · Партиди</h2>
    <div class="scroll"><table>
      <thead><tr><th>Lot</th><th>Status</th><th>On hand</th><th>Reserved</th><th>Allocated</th><th>Available</th><th>Best before</th><th>Actions</th></tr></thead>
      <tbody>${db.lots.map(
        (l) => html`<tr><td><strong>${l.code}</strong></td><td>${l.status}</td><td>${l.onHand}</td><td>${l.reserved}</td><td>${l.allocated}</td><td>${shop.available(l)}</td><td>${l.bestBefore}</td>
        <td>${l.status !== "released" ? btn("lot", "Release", { code: l.code, status: "released" }) : ""}
            ${l.status !== "on_hold" ? btn("lot", "Hold", { code: l.code, status: "on_hold" }) : ""}
            ${l.status !== "withdrawn" ? btn("lot", "Withdraw", { code: l.code, status: "withdrawn" }) : ""}</td></tr>`,
      )}</tbody></table></div>

    <h2>Simulator · Симулатор</h2>
    <form method="post" action="/preview/ops" class="label" style="display:grid;gap:.5rem;max-width:36rem">
      <input type="hidden" name="op" value="sim">
      <label><input type="checkbox" name="duplicateEvents" value="1" ${db.sim.duplicateEvents ? raw("checked") : ""}> Deliver every payment event twice (duplicate callbacks)</label>
      <label><input type="checkbox" name="outOfOrderEvents" value="1" ${db.sim.outOfOrderEvents ? raw("checked") : ""}> Send a late "processing" event after success (out-of-order)</label>
      <label>Pending payment resolves after <input type="text" name="pendingDelayMs" value="${db.sim.pendingDelayMs}" style="width:7rem;display:inline-block"> ms</label>
      <label>Extra server latency <input type="text" name="latencyMs" value="${db.sim.latencyMs}" style="width:7rem;display:inline-block"> ms</label>
      <div><button class="btn btn--small" type="submit">Save simulator settings</button></div>
    </form>
    <p style="margin-top:.75rem">${btn("reset", "Reset all preview data")}</p>

    <h2>Orders · Поръчки (${orders.length})</h2>
    <div class="scroll"><table>
      <thead><tr><th>Ref</th><th>Created</th><th>Route</th><th>Payment</th><th>Fulfilment</th><th>Lot</th><th>Total</th><th>Timing</th><th>Actions</th></tr></thead>
      <tbody>${orders.map(
        (o) => html`<tr><td><a href="${o.locale === "bg" ? "/poruchka" : "/en/order"}/${o.ref}?k=${o.accessToken}">${o.ref}</a></td><td>${dateTime(o.createdAt, "en")}</td>
          <td>${o.payment.method}/${o.payment.provider} · ${o.delivery.type}</td><td>${o.payment.state}</td><td>${o.fulfilment.state}${o.fulfilment.bookingId ? html`<br><small>${o.fulfilment.bookingId}</small>` : ""}</td>
          <td>${o.fulfilment.lotCode ?? "—"}</td><td>${money(o.totalCents, "en")}</td><td>${o.timingMs !== null ? `${(o.timingMs / 1000).toFixed(2)} s` : "—"}</td>
          <td>${btn("dispatch", "Test booking", { ref: o.ref })} ${btn("delivered", "Mark delivered", { ref: o.ref })} ${btn("replay", "Replay last event", { ref: o.ref })} ${btn("late", "Late 'processing'", { ref: o.ref })}</td></tr>`,
      )}</tbody></table></div>

    <h2>Checkout timings · Време за поръчка</h2>
    <p class="fine">From navigation start to visible confirmation. Only recorded for visitors who allowed analytics. Simulator and Stripe test timings are labelled separately; failures are kept, not dropped.</p>
    <div class="scroll"><table>
      <thead><tr><th>Mode · path · outcome</th><th>n</th><th>Median</th><th>p75</th><th>Min</th><th>Max</th><th>Warm loads</th></tr></thead>
      <tbody>${timings.map(
        (g) => html`<tr><td>${g.key}</td><td>${g.n}</td><td>${fmt(g.median)}</td><td>${fmt(g.p75)}</td><td>${fmt(g.min)}</td><td>${fmt(g.max)}</td><td>${g.warm}</td></tr>`,
      )}</tbody></table></div>

    <h2>Event counts · Събития</h2>
    <div class="scroll"><table><tbody>${counts.map(([k, v]) => html`<tr><td>${k}</td><td>${v}</td></tr>`)}</tbody></table></div>

    <h2>Payment events · Плащания (latest 40)</h2>
    <div class="scroll"><table>
      <thead><tr><th>At</th><th>Event</th><th>Type</th><th>Order</th><th>Result</th></tr></thead>
      <tbody>${db.eventLog.slice(0, 40).map(
        (e) => html`<tr><td>${dateTime(e.at, "en")}</td><td><small>${e.eventId}</small></td><td>${e.type}</td><td>${e.orderRef ?? "—"}</td><td>${e.result}</td></tr>`,
      )}</tbody></table></div>

    <h2>Trade enquiries · Запитвания (test inbox)</h2>
    <div class="scroll"><table>
      <thead><tr><th>At</th><th>Company</th><th>Reply by</th><th>Message</th></tr></thead>
      <tbody>${db.enquiries.map(
        (e) => html`<tr><td>${dateTime(e.createdAt, "en")}</td><td>${e.company}</td><td>${e.replyChannel}: ${e.replyDetail}</td><td>${e.message}</td></tr>`,
      )}</tbody></table></div>

    <h2>Withdrawals · Откази</h2>
    <div class="scroll"><table>
      <thead><tr><th>Ref</th><th>Submitted</th><th>Order</th><th>Found</th><th>Contact</th></tr></thead>
      <tbody>${db.withdrawals.map(
        (w) => html`<tr><td>${w.ref}</td><td>${dateTime(w.submittedAt, "en")}</td><td>${w.orderRef}</td><td>${w.orderFound ? "yes" : "no"}</td><td>${w.contact}</td></tr>`,
      )}</tbody></table></div>

    <h2>Outbox · Изходящи (never sent)</h2>
    <div class="two-col">
      <ul style="padding-left:1rem">${db.outbox.slice(0, 30).map(
        (m) => html`<li><a href="/preview/ops?msg=${m.id}">${m.subject}</a> <small class="muted">${m.kind} · ${m.locale} · ${m.to}</small></li>`,
      )}</ul>
      <div>${msg ? html`<p><strong>${msg.subject}</strong></p><iframe title="${msg.subject}" sandbox="" srcdoc="${msg.html}"></iframe>` : html`<p class="muted">No messages yet.</p>`}</div>
    </div>
  </div>`;
}

const fmt = (ms: number | null) => (ms === null ? "—" : `${(ms / 1000).toFixed(2)} s`);
