import { t, type Dict } from "../content/i18n/index.js";
import { path } from "../content/routes.js";
import { contacts, delivery as deliveryCfg, product, seller } from "../content/site.js";
import type { Locale } from "../content/types.js";
import { dateTime, money } from "../domain/money.js";
import type { LotRecord, Order, Withdrawal } from "../domain/types.js";
import {
  batchDiagram,
  batchForm,
  batchResult,
  enquiryForm,
  errorSummary,
  field,
  hero,
  orderForm,
  particulars,
  receipt,
  tradeActions,
  type OrderFormState,
} from "./components.js";
import { html, raw, type Raw } from "./html.js";

/* ───────────────────────────── Home (product) ───────────────────────────── */

export function homeBody(locale: Locale, form: OrderFormState, restore: Raw | null = null): Raw {
  const d = t(locale);
  const I = d.info;
  return html`
  ${hero(d, locale, form.stock)}
  <section class="section order" id="order" aria-labelledby="order-h" data-order>
    <div class="wrap">
      <div class="section__head">
        <h2 id="order-h" tabindex="-1">${d.order.heading}</h2>
        <p class="muted">${d.order.lead}</p>
      </div>
      <div data-restore hidden></div>
      ${restore ?? ""}
      <div data-order-body>${orderForm(locale, form)}</div>
      <div data-order-result hidden></div>
    </div>
  </section>

  <section class="section section--tint" aria-labelledby="origin-h">
    <div class="wrap two-col">
      <div class="section__head">
        <h2 id="origin-h">${I.originHeading}</h2>
        <p>${I.what1}</p>
        <p class="fine">${I.what2}</p>
        <p><a href="${path(locale, "info")}">${d.hero.safetyLink}</a></p>
      </div>
      ${originFacts(d, locale)}
    </div>
  </section>

  <section class="section" aria-labelledby="safety-h" id="safety">
    <div class="wrap two-col">
      <div class="section__head">
        <h2 id="safety-h">${I.safetyHeading}</h2>
        <p class="draft-flag">${d.preview.draftSafety}</p>
      </div>
      <div class="prose">
        <p>${I.safety1}</p>
        <p>${I.safety2}</p>
        <p class="callout" style="margin-top:1rem"><strong>${I.symptomsHeading}.</strong> ${I.symptoms}</p>
        <p style="margin-top:1rem"><a href="${path(locale, "info")}#safety">${d.hero.safetyLink}</a></p>
      </div>
    </div>
  </section>

  <section class="section section--tint" aria-labelledby="batch-h" id="batch">
    <div class="wrap two-col">
      <div class="section__head">
        <h2 id="batch-h">${d.batch.title}</h2>
        <p>${d.batch.lead}</p>
        ${batchDiagram(d)}
      </div>
      <div>
        ${batchForm(d, locale, "")}
        ${batchResult(d, locale, "", null, false)}
      </div>
    </div>
  </section>

  <section class="section" aria-labelledby="delivery-h">
    <div class="wrap">
      <div class="section__head">
        <h2 id="delivery-h">${d.deliveryPage.title}</h2>
        <p>${d.deliveryPage.lead}</p>
      </div>
      ${deliveryTable(d, locale)}
      <p style="margin-top:1rem"><a href="${path(locale, "delivery")}">${d.deliveryPage.title}</a> · <a href="${path(locale, "withdraw")}">${d.nav.withdraw}</a></p>
    </div>
  </section>

  <section class="section section--tint" aria-labelledby="trade-h" id="trade">
    <div class="wrap two-col">
      <div class="section__head">
        <h2 id="trade-h">${d.trade.blockHeading}</h2>
        <p>${d.trade.blockBody}</p>
      </div>
      <div>${tradeActions(d, locale, { formHref: `${path(locale, "distributors")}#enquiry` })}</div>
    </div>
  </section>`;
}

function originFacts(d: Dict, locale: Locale): Raw {
  const O = d.info.originFields;
  return html`<dl class="facts">
    <div><dt>${O.biological}</dt><dd>${O.biologicalValue}</dd></div>
    <div><dt>${O.country}</dt><dd>${product.countryOfHarvest[locale]}</dd></div>
    <div><dt>${O.operator}</dt><dd>${O.operatorValue}</dd></div>
    <div><dt>${O.dispatch}</dt><dd>${O.dispatchValue}</dd></div>
  </dl>`;
}

function deliveryTable(d: Dict, locale: Locale): Raw {
  const D = d.deliveryPage;
  const rows = (["address", "office", "locker"] as const).map(
    (k) => html`<div class="label">
      <h3>${d.order.dest[k]}</h3>
      <p><span class="muted">${D.fee}:</span> <strong>${money(deliveryCfg.feesCents[k], locale)}</strong> <span class="muted">(${d.preview.demoValue})</span></p>
      <p><span class="muted">${D.time}:</span> ${D.timeValue}</p>
      <p class="fine">${D.restrictionsValue[k]}</p>
    </div>`,
  );
  return html`<div class="dcards">${rows}</div>`;
}

function pageHead(title: string, lead: string | null, back?: { href: string; text: string }): Raw {
  return html`<div class="wrap page-head">
    ${back ? html`<p class="crumb"><a href="${back.href}" data-back-to-order>← ${back.text}</a></p>` : ""}
    <h1>${title}</h1>
    ${lead ? html`<p>${lead}</p>` : ""}
  </div>`;
}

/* ───────────────────────────── Product & safety ───────────────────────────── */

export function infoBody(locale: Locale): Raw {
  const d = t(locale);
  const I = d.info;
  return html`${pageHead(I.title, I.lead, { href: `${path(locale, "home")}#order`, text: d.nav.backToOrder })}
  <div class="wrap prose" style="padding-bottom:3rem">
    <h2>${I.whatHeading}</h2>
    <p>${I.what1}</p>
    <p class="fine">${I.what2}</p>

    <h2 id="safety" tabindex="-1">${I.safetyHeading}</h2>
    <p class="draft-flag">${d.preview.draftSafety}</p>
    <p>${I.safety1}</p>
    <p>${I.safety2}</p>
    <p>${I.safety3}</p>
    <h3>${I.cautionHeading}</h3>
    <p>${I.caution}</p>
    <h3>${I.symptomsHeading}</h3>
    <p class="callout">${I.symptoms}</p>
    <p class="fine" style="margin-top:1rem">${I.sources}</p>

    <h2>${I.originHeading}</h2>
    ${originFacts(d, locale)}

    <h2>${I.particularsHeading}</h2>
    ${particulars(d, locale)}

    <h2>${I.mediaHeading}</h2>
    <p>${I.media}</p>
    <p style="margin-top:2rem"><a class="btn" href="${path(locale, "home")}#order" data-back-to-order>${d.nav.backToOrder}</a></p>
  </div>`;
}

/* ───────────────────────────── Batch ───────────────────────────── */

export function batchBody(locale: Locale, q: { code: string; lot: LotRecord | null; submitted: boolean }): Raw {
  const d = t(locale);
  return html`${pageHead(d.batch.title, d.batch.lead)}
  <div class="wrap two-col" style="padding-bottom:3rem">
    <div>${batchForm(d, locale, q.code)}${batchResult(d, locale, q.code, q.lot, q.submitted)}</div>
    <div>${batchDiagram(d)}<p class="fine" style="margin-top:.75rem">${d.batch.hint}</p></div>
  </div>`;
}

export function reportBody(locale: Locale, lot: LotRecord): Raw {
  const d = t(locale);
  return html`${pageHead(`${d.batch.reportTitle} ${lot.code}`, null, { href: `${path(locale, "batch")}?lot=${lot.code}`, text: d.batch.title })}
  <div class="wrap prose" style="padding-bottom:3rem">
    <div class="label"><p class="draft-flag">${d.preview.demoValue}</p><p>${d.batch.reportBody}</p>
    <p style="margin-top:.75rem">${lot.summary[locale]}</p></div>
  </div>`;
}

/* ───────────────────────────── Delivery & returns ───────────────────────────── */

export function deliveryBody(locale: Locale): Raw {
  const d = t(locale);
  const D = d.deliveryPage;
  return html`${pageHead(D.title, D.lead)}
  <div class="wrap" style="padding-bottom:3rem">
    <h2 style="margin-bottom:1rem">${D.methodsHeading}</h2>
    ${deliveryTable(d, locale)}
    <div class="prose" style="margin-top:2rem">
      <h2>${D.codHeading}</h2><p>${D.codBody(money(deliveryCfg.codFeeCents, locale))}</p>
      <h2>${D.areaHeading}</h2><p>${D.areaBody}</p>
      <h2 id="withdrawal">${D.withdrawHeading}</h2><p>${D.withdrawBody}</p>
      <p style="margin-top:1rem"><a class="btn btn--quiet" href="${path(locale, "withdraw")}">${d.nav.withdraw}</a></p>
      <h2>${D.issueHeading}</h2><p>${D.issueBody}</p>
      <dl class="facts" style="margin-top:1rem"><div><dt>${D.returnAddress}</dt><dd>${D.returnAddressValue}</dd></div></dl>
    </div>
  </div>`;
}

/* ───────────────────────────── Distributors ───────────────────────────── */

export function distributorsBody(locale: Locale, s: { values: Record<string, string>; errors: Record<string, string>; done?: boolean }): Raw {
  const d = t(locale);
  return html`${pageHead(d.trade.title, d.trade.lead)}
  <div class="wrap" style="padding-bottom:3rem">
    ${tradeActions(d, locale)}
    <div class="copy-row" style="margin-top:1.25rem">
      <span class="muted">${d.trade.phone}:</span> <strong>${contacts.approved && contacts.phoneE164 ? contacts.phoneDisplay : `${contacts.phoneDisplay} (${d.preview.demoValue})`}</strong>
      <button type="button" class="btn btn--quiet btn--small" data-copy="${contacts.phoneDisplay}" data-copied="${d.trade.copied}" ${contacts.approved ? "" : raw("disabled")}>${d.trade.copy}</button>
      <span class="muted">${d.trade.email}:</span> <strong>${contacts.tradeEmail ?? `${d.legal.pending}`}</strong>
    </div>
    <div class="two-col" style="margin-top:2.5rem">
      <section id="enquiry" aria-labelledby="enquiry-h" tabindex="-1">
        <h2 id="enquiry-h" style="margin-bottom:1rem">${d.trade.formHeading}</h2>
        ${enquiryForm(d, locale, s)}
      </section>
      <section aria-labelledby="docs-h">
        <h2 id="docs-h" style="margin-bottom:1rem">${d.trade.docsHeading}</h2>
        <p>${d.trade.docsBody}</p>
        <p style="margin-top:1rem"><a href="${path(locale, "batch")}">${d.nav.batch}</a></p>
      </section>
    </div>
  </div>`;
}

/* ───────────────────────────── Checkout (standalone, also no-JS target) ───────────────────────────── */

export function checkoutBody(locale: Locale, form: OrderFormState): Raw {
  const d = t(locale);
  return html`<section class="order" id="order" aria-labelledby="order-h" data-order>
    ${pageHead(d.order.heading, d.order.lead, { href: path(locale, "home"), text: d.nav.home })}
    <div class="wrap" style="padding-bottom:3rem">
      <div data-restore hidden></div>
      <div data-order-body>${orderForm(locale, form)}</div>
      <div data-order-result hidden></div>
    </div>
  </section>`;
}

/* ───────────────────────────── Order status ───────────────────────────── */

export function orderBody(locale: Locale, o: Order, opts: { statusHref: string; withdrawalDeadline: string | null; cancelAction: string; canCancel: boolean; notice?: string | null }): Raw {
  const d = t(locale);
  return html`${pageHead(d.confirm.reference + " " + o.ref, null, { href: path(locale, "home"), text: d.nav.home })}
  <div class="wrap measure" style="padding-bottom:3rem">
    ${opts.notice ? html`<p class="notice notice--ok" role="status" style="margin-bottom:1rem">${opts.notice}</p>` : ""}
    ${receipt(locale, o, { statusHref: opts.statusHref, withdrawalDeadline: opts.withdrawalDeadline })}
    <div class="no-print" style="display:flex;flex-wrap:wrap;gap:.75rem;margin-top:1.25rem">
      <button type="button" class="btn btn--quiet btn--small" data-print>${d.confirm.print}</button>
      ${opts.canCancel
        ? html`<form method="post" action="${opts.cancelAction}"><button type="submit" class="btn btn--quiet btn--small">${d.confirm.cancelOrder}</button></form>`
        : ""}
      ${["failed", "canceled"].includes(o.payment.state) || o.fulfilment.state === "expired"
        ? html`<a class="btn btn--small" href="${path(locale, "home")}#order">${d.confirm.retry}</a>`
        : ""}
    </div>
  </div>`;
}

/* ───────────────────────────── Withdrawal ───────────────────────────── */

export function withdrawBody(
  locale: Locale,
  s: { step: "form" | "review" | "done"; values: Record<string, string>; errors: Record<string, string>; withdrawal?: Withdrawal },
): Raw {
  const d = t(locale);
  const W = d.withdraw;
  const action = path(locale, "withdraw");
  const e = (k: string) => (s.errors[k] ? (d.errors as Record<string, string>)[s.errors[k]!] ?? d.errors.required : null);
  if (s.step === "done" && s.withdrawal) {
    const w = s.withdrawal;
    return html`${pageHead(W.doneTitle, W.doneLead)}
    <div class="wrap measure" style="padding-bottom:3rem">
      <div class="label reveal" role="status" tabindex="-1" data-withdraw-done>
        <dl class="facts">
          <div><dt>${W.reference}</dt><dd class="ref">${w.ref}</dd></div>
          <div><dt>${W.submittedAt}</dt><dd>${dateTime(w.submittedAt, locale)}</dd></div>
          <div><dt>${W.name}</dt><dd>${w.name}</dd></div>
          <div><dt>${W.order}</dt><dd>${w.orderRef}</dd></div>
          <div><dt>${W.contact}</dt><dd>${w.contact}</dd></div>
          ${w.statement ? html`<div><dt>${W.statement}</dt><dd>${w.statement}</dd></div>` : ""}
        </dl>
        ${w.orderFound ? "" : html`<p class="notice notice--warn" style="margin-top:1rem">${W.orderUnknown}</p>`}
        <p class="fine" style="margin-top:1rem">${W.preview}</p>
      </div>
      <p style="margin-top:1rem"><button type="button" class="btn btn--quiet btn--small" data-print>${d.confirm.print}</button></p>
    </div>`;
  }
  const hidden = (k: string) => html`<input type="hidden" name="${k}" value="${s.values[k] ?? ""}">`;
  if (s.step === "review") {
    return html`${pageHead(W.review, W.reviewLead)}
    <div class="wrap measure" style="padding-bottom:3rem">
      <div class="label">
        <dl class="facts">
          <div><dt>${W.name}</dt><dd>${s.values.name}</dd></div>
          <div><dt>${W.order}</dt><dd>${s.values.orderRef}</dd></div>
          <div><dt>${W.contact}</dt><dd>${s.values.contact}</dd></div>
          ${s.values.statement ? html`<div><dt>${W.statement}</dt><dd>${s.values.statement}</dd></div>` : ""}
        </dl>
      </div>
      <form method="post" action="${action}" style="display:flex;flex-wrap:wrap;gap:.75rem;margin-top:1.25rem">
        ${["name", "orderRef", "contact", "statement"].map(hidden)}
        <button type="submit" name="step" value="confirm" class="btn">${W.confirm}</button>
        <button type="submit" name="step" value="edit" class="btn btn--quiet">${W.edit}</button>
      </form>
    </div>`;
  }
  const items = (["name", "orderRef", "contact"] as const).filter((k) => s.errors[k]).map((k) => ({ id: `w-${k}`, text: e(k)! }));
  return html`${pageHead(W.title, W.lead)}
  <div class="wrap measure" style="padding-bottom:3rem">
    <form method="post" action="${action}" novalidate>
      ${errorSummary(d.order.errorSummary, items, "withdraw-errors", "h2")}
      ${field({ id: "w-name", name: "name", label: W.name, value: s.values.name, error: e("name"), autocomplete: "name" })}
      ${field({ id: "w-orderRef", name: "orderRef", label: W.order, value: s.values.orderRef, error: e("orderRef"), hint: W.orderHint, extra: { autocapitalize: "characters", spellcheck: "false" } })}
      ${field({ id: "w-contact", name: "contact", label: W.contact, value: s.values.contact, error: e("contact"), autocomplete: "email" })}
      ${field({ id: "w-statement", name: "statement", label: W.statement, value: s.values.statement, textarea: true, required: false })}
      <button type="submit" name="step" value="review" class="btn">${W.review}</button>
    </form>
  </div>`;
}

/* ───────────────────────────── Legal pages ───────────────────────────── */

export function legalBody(locale: Locale, which: "legal" | "terms" | "privacy" | "accessibility"): Raw {
  const d = t(locale);
  const L = d.legal;
  if (which === "legal") {
    return html`${pageHead(L.title, null)}
    <div class="wrap prose" style="padding-bottom:3rem">
      <h2>${L.sellerHeading}</h2>
      <dl class="facts">
        <div><dt>${L.sellerName}</dt><dd>${seller.legalName[locale]}</dd></div>
        <div><dt>${L.registration}</dt><dd>${seller.registration ?? L.pending}</dd></div>
        <div><dt>${L.address}</dt><dd>${seller.address?.[locale] ?? L.pending}</dd></div>
        <div><dt>${L.foodReg}</dt><dd>${seller.foodRegistration ?? L.pending}</dd></div>
        <div><dt>${L.contact}</dt><dd>${contacts.supportEmail ?? L.pending}</dd></div>
      </dl>
      <h2>${L.statusHeading}</h2><p>${L.statusBody}</p>
    </div>`;
  }
  const map = {
    terms: [L.termsTitle, [L.termsBody]],
    privacy: [L.privacyTitle, [L.privacyBody, L.privacyData]],
    accessibility: [L.a11yTitle, [L.a11yBody, L.a11yHelp]],
  } as const;
  const [title, paras] = map[which];
  return html`${pageHead(title, null)}
  <div class="wrap prose" style="padding-bottom:3rem">
    ${which === "terms" ? html`<p class="draft-flag">${d.preview.draft}</p>` : ""}
    ${paras.map((p) => html`<p>${p}</p>`)}
    ${which === "privacy" ? html`<p style="margin-top:1rem"><button type="button" class="btn btn--quiet btn--small" data-consent-open>${d.nav.cookieSettings}</button></p>` : ""}
  </div>`;
}

/* ───────────────────────────── Gate & 404 ───────────────────────────── */

export function gateBody(locale: Locale, opts: { error: boolean; next: string; action: string }): Raw {
  const d = t(locale);
  const other = locale === "bg" ? "en" : "bg";
  return html`<div class="wrap measure" style="padding-block:clamp(3rem,10vh,6rem)">
    <p class="footer-word" style="margin-bottom:1.5rem">${d.meta.siteName}</p>
    <h1 style="font-size:var(--s3);margin-bottom:.75rem">${d.gate.title}</h1>
    <p style="margin-bottom:1.5rem">${d.gate.lead}</p>
    <form method="post" action="${opts.action}" class="label" style="padding:1.25rem">
      <input type="hidden" name="next" value="${opts.next}">
      <input type="hidden" name="lang" value="${locale}">
      ${opts.error ? html`<p class="field-error" id="pw-err" role="alert" style="margin-bottom:.5rem">${d.gate.wrong}</p>` : ""}
      ${field({ id: "pw", name: "password", label: d.gate.password, type: "password", autocomplete: "current-password", error: null, extra: { "aria-describedby": opts.error ? "pw-err" : undefined, autofocus: true } })}
      <button type="submit" class="btn btn--block">${d.gate.submit}</button>
    </form>
    <p class="fine" style="margin-top:1rem"><a href="?lang=${other}" lang="${other}">${t(other).meta.languageName}</a></p>
  </div>`;
}

export function notFoundBody(locale: Locale): Raw {
  const d = t(locale);
  return html`${pageHead(d.notFound.title, d.notFound.body)}<div class="wrap" style="padding-bottom:3rem"><a class="btn" href="${path(locale, "home")}">${d.nav.home}</a></div>`;
}
