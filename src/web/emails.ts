/**
 * Transactional templates (BG/EN). Rendered into the preview outbox and NEVER sent.
 */
import { t } from "../content/i18n/index.js";
import type { EmailRenderer } from "../domain/shop.js";
import { dateTime, money } from "../domain/money.js";
import { html } from "./html.js";

const wrap = (title: string, body: ReturnType<typeof html>, footer: string) =>
  html`<div style="font-family:Arial,Helvetica,sans-serif;background:#F7F2E8;padding:24px;color:#261C17">
    <div style="max-width:560px;margin:0 auto;background:#FFFCF5;border:1px solid #261C17;padding:24px">
      <p style="font-family:Georgia,serif;font-size:20px;margin:0 0 16px">Real Mad Honey</p>
      <h1 style="font-family:Georgia,serif;font-size:22px;font-weight:normal;margin:0 0 16px">${title}</h1>
      ${body}
      <p style="font-size:12px;color:#63574B;margin-top:24px;border-top:1px solid #d9cdb8;padding-top:12px">${footer}</p>
    </div></div>`.value;

export const renderEmail: EmailRenderer = (kind, ctx) => {
  const d = t(ctx.locale);
  const L = ctx.locale;
  if ((kind === "order_confirmation" || kind === "cod_confirmation" || kind === "reconcile") && ctx.order) {
    const o = ctx.order;
    const subject =
      kind === "order_confirmation" ? d.email.orderSubject(o.ref) : kind === "cod_confirmation" ? d.email.codSubject(o.ref) : d.email.reconcileSubject(o.ref);
    const dest =
      o.delivery.type === "address"
        ? `${o.delivery.street ?? ""}, ${o.delivery.postcode ?? ""} ${o.delivery.town ?? ""}`
        : o.delivery.pointLabel ?? "";
    const body = html`
      <p>${d.email.greeting(o.contact.name)}</p>
      <p>${kind === "reconcile" ? d.email.reconcileBody : d.email.orderBody}</p>
      <table style="width:100%;border-collapse:collapse;font-size:14px">
        <tr><td style="padding:4px 0;color:#63574B">${d.confirm.reference}</td><td style="text-align:right"><strong>${o.ref}</strong></td></tr>
        <tr><td style="padding:4px 0;color:#63574B">${d.confirm.placedAt}</td><td style="text-align:right">${dateTime(o.createdAt, L)}</td></tr>
        <tr><td style="padding:4px 0;color:#63574B">${d.order.item}</td><td style="text-align:right">${money(o.itemCents, L)}</td></tr>
        <tr><td style="padding:4px 0;color:#63574B">${d.order.shipping}</td><td style="text-align:right">${money(o.shippingCents, L)}</td></tr>
        ${o.codFeeCents ? html`<tr><td style="padding:4px 0;color:#63574B">${d.order.codFee}</td><td style="text-align:right">${money(o.codFeeCents, L)}</td></tr>` : ""}
        <tr><td style="padding:8px 0;border-top:1px solid #261C17"><strong>${d.confirm.total}</strong></td><td style="text-align:right;border-top:1px solid #261C17"><strong>${money(o.totalCents, L)}</strong></td></tr>
        <tr><td style="padding:4px 0;color:#63574B">${d.confirm.status}</td><td style="text-align:right">${d.payState[o.payment.state]}</td></tr>
        <tr><td style="padding:4px 0;color:#63574B">${d.confirm.deliveryTo}</td><td style="text-align:right">${d.order.dest[o.delivery.type]}: ${dest}</td></tr>
      </table>
      <p style="font-size:13px">${d.nav.withdraw}: ${L === "bg" ? "/otkaz" : "/en/withdrawal"}</p>`;
    return { subject, html: wrap(subject, body, d.email.footer) };
  }
  if (kind === "withdrawal_ack" && ctx.withdrawal) {
    const w = ctx.withdrawal;
    const subject = d.email.withdrawSubject(w.ref);
    const body = html`
      <p>${d.email.greeting(w.name)}</p>
      <p>${d.email.withdrawBody}</p>
      <table style="width:100%;border-collapse:collapse;font-size:14px">
        <tr><td style="padding:4px 0;color:#63574B">${d.withdraw.reference}</td><td style="text-align:right"><strong>${w.ref}</strong></td></tr>
        <tr><td style="padding:4px 0;color:#63574B">${d.withdraw.submittedAt}</td><td style="text-align:right">${dateTime(w.submittedAt, L)}</td></tr>
        <tr><td style="padding:4px 0;color:#63574B">${d.withdraw.order}</td><td style="text-align:right">${w.orderRef}</td></tr>
        <tr><td style="padding:4px 0;color:#63574B">${d.withdraw.name}</td><td style="text-align:right">${w.name}</td></tr>
        <tr><td style="padding:4px 0;color:#63574B">${d.withdraw.contact}</td><td style="text-align:right">${w.contact}</td></tr>
        ${w.statement ? html`<tr><td style="padding:4px 0;color:#63574B">${d.withdraw.statement}</td><td style="text-align:right">${w.statement}</td></tr>` : ""}
      </table>
      ${w.orderFound ? "" : html`<p>${d.withdraw.orderUnknown}</p>`}`;
    return { subject, html: wrap(subject, body, d.email.footer) };
  }
  if (kind === "enquiry_routing" && ctx.enquiry) {
    const e = ctx.enquiry;
    const subject = d.email.enquirySubject;
    const body = html`
      <table style="width:100%;border-collapse:collapse;font-size:14px">
        <tr><td style="padding:4px 0;color:#63574B">${d.trade.company}</td><td>${e.company}</td></tr>
        <tr><td style="padding:4px 0;color:#63574B">${d.trade.replyBy}</td><td>${e.replyChannel === "email" ? d.trade.replyEmail : d.trade.replyPhone}: ${e.replyDetail}</td></tr>
        <tr><td style="padding:4px 0;color:#63574B">${d.trade.message}</td><td>${e.message}</td></tr>
      </table>`;
    return { subject, html: wrap(subject, body, d.email.footer) };
  }
  return { subject: kind, html: "" };
};
