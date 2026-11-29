import type { PaymentMode } from "../config.js";
import { t, type Dict } from "../content/i18n/index.js";
import { batchReportPath, path } from "../content/routes.js";
import type { PickupPoint, Town } from "../content/seed.js";
import { contacts, delivery as deliveryCfg, product, requiredChecks } from "../content/site.js";
import type { Locale } from "../content/types.js";
import { dateTime, day, money, monthYear, unitPricePerKg } from "../domain/money.js";
import type { DestType, LotRecord, Order, PaymentMethod } from "../domain/types.js";
import { estimatedMark, jarSvg, lotDiagram } from "./art.js";
import { attrs, html, raw, type Raw } from "./html.js";
import { icons } from "./layout.js";

/* ───────────────────────────── Generic field ───────────────────────────── */

export function field(o: {
  id: string;
  name: string;
  label: string;
  value?: string;
  error?: string | null;
  hint?: string;
  type?: string;
  autocomplete?: string;
  inputmode?: string;
  required?: boolean;
  textarea?: boolean;
  extra?: Record<string, string | boolean | number | undefined>;
  className?: string;
}): Raw {
  const describedBy = [o.hint ? `${o.id}-hint` : null, o.error ? `${o.id}-err` : null].filter(Boolean).join(" ") || undefined;
  const common = {
    id: o.id,
    name: o.name,
    autocomplete: o.autocomplete,
    inputmode: o.inputmode,
    required: o.required !== false,
    "aria-invalid": o.error ? "true" : undefined,
    "aria-describedby": describedBy,
    ...o.extra,
  };
  return html`<div class="field ${o.className ?? ""}" data-field="${o.name}">
    <label for="${o.id}">${o.label}</label>
    ${o.hint ? html`<span class="hint" id="${o.id}-hint">${o.hint}</span>` : ""}
    ${o.error ? html`<span class="field-error" id="${o.id}-err">${o.error}</span>` : ""}
    ${o.textarea
      ? html`<textarea${attrs(common)}>${o.value ?? ""}</textarea>`
      : html`<input type="${o.type ?? "text"}"${attrs({ ...common, value: o.value ?? "" })}>`}
  </div>`;
}

export function errorSummary(title: string, items: Array<{ id: string; text: string }>, id = "error-summary", level: "h2" | "h3" = "h2"): Raw {
  return html`<div class="error-summary" id="${id}" role="alert" tabindex="-1" ${items.length ? "" : raw("hidden")}>
    ${raw(`<${level} class="error-summary__title">`)}${title}${raw(`</${level}>`)}
    <ul>${items.map((i) => html`<li><a href="#${i.id}">${i.text}</a></li>`)}</ul>
  </div>`;
}

/* ───────────────────────────── Product pieces ───────────────────────────── */

export function productLabel(d: Dict, locale: Locale, opts: { safety?: boolean } = {}): Raw {
  return html`<div class="label">
    <div class="label__row">
      <span class="price" data-price>${money(product.itemPriceCents, locale)}</span>
      <span class="net">${d.hero.net} ${estimatedMark(d.hero.estimatedSign)}</span>
    </div>
    <div class="label__meta">
      <span><span class="tag-test">${d.hero.testPrice}</span> ${d.hero.unitPrice(money(unitPricePerKg(product.itemPriceCents, product.netMassGrams), locale))}</span>
      <span>${d.hero.pack}</span>
    </div>
    ${opts.safety === false
      ? ""
      : html`<hr class="label__rule">
    <p class="safety">${icons.alert}<span>${d.hero.safety}</span><a href="${path(locale, "info")}#safety" data-track="safety_open">${d.hero.safetyLink}</a></p>`}
  </div>`;
}

export function tradeActions(d: Dict, locale: Locale, opts: { formHref?: string } = {}): Raw {
  const live = contacts.approved && contacts.phoneE164;
  const wa = contacts.approved && contacts.whatsappE164;
  const waHref = wa
    ? `https://wa.me/${contacts.whatsappE164!.replace(/\D/g, "")}?text=${encodeURIComponent(contacts.whatsappGreeting[locale])}`
    : "#trade-preview";
  return html`<div class="trade-actions">
    <a class="btn btn--ink" href="${live ? `tel:${contacts.phoneE164}` : "#trade-preview"}" data-track="trade_click_phone" ${live ? "" : raw('data-preview-contact="phone" aria-describedby="trade-preview"')}>${d.trade.call}</a>
    <a class="btn btn--ink" href="${waHref}" data-track="trade_click_whatsapp" ${wa ? raw('target="_blank" rel="noopener"') : raw('data-preview-contact="whatsapp" aria-describedby="trade-preview"')}>${d.trade.whatsapp}</a>
    <a class="btn btn--quiet" href="${opts.formHref ?? "#enquiry"}" data-track="trade_click_form">${d.trade.form}</a>
  </div>
  ${live && wa ? "" : html`<p class="notice notice--warn fine" id="trade-preview" tabindex="-1" style="margin-top:.75rem">${d.trade.previewDisabled}</p>`}`;
}

export function hero(d: Dict, locale: Locale, stock: string): Raw {
  const canOrder = stock === "sellable";
  return html`<section class="hero" aria-labelledby="hero-title">
    <div class="wrap hero__grid">
      <figure class="hero__art" data-light>
        ${jarSvg({ title: d.hero.jarAlt, id: "hero-jar", animatable: true })}
        <button type="button" class="light-toggle" data-light-toggle aria-pressed="false" data-play="${d.hero.playLight}" data-pause="${d.hero.pauseLight}">${icons.play}<span>${d.hero.playLight}</span></button>
      </figure>
      <div class="hero__text">
        <h1 id="hero-title">${d.hero.title}</h1>
        <p class="hero__intro">${d.hero.intro}</p>
        ${productLabel(d, locale)}
        <div class="hero__actions">
          ${canOrder
            ? html`<a class="btn btn--block" href="#order" data-order-cta id="hero-cta">${d.hero.order}</a>
                   <div class="express-hero" data-express-hero></div>`
            : html`<p class="stock-note" role="status">${stock === "unknown" ? d.hero.stockUnknown : d.hero.notAvailable}</p>`}
          <p class="hero-trade">${d.hero.tradeQuestion} <a href="${path(locale, "distributors")}" data-track="trade_click_form">${d.hero.tradeLink}</a></p>
        </div>
      </div>
    </div>
  </section>`;
}

/* ───────────────────────────── Order form ───────────────────────────── */

export interface OrderFormState {
  attemptId: string;
  values: Record<string, string>;
  errors: Record<string, string>;
  formError?: string | null;
  points?: { town: Town | null; points: PickupPoint[] } | null;
  stock: string;
  paymentMode: PaymentMode;
  standalone: boolean;
  requoteTotal?: number | null;
}

export function totals(destType: DestType, payment: PaymentMethod) {
  const shipping = deliveryCfg.feesCents[destType];
  const cod = payment === "cod" ? deliveryCfg.codFeeCents : 0;
  return { item: product.itemPriceCents, shipping, cod, total: product.itemPriceCents + shipping + cod };
}

const FIELD_ORDER = ["street", "postcode", "town", "pointId", "name", "phone", "email", "cardNumber", "cardExpiry", "cardCvc", "age"];

export function orderForm(locale: Locale, s: OrderFormState): Raw {
  const d = t(locale);
  const v = s.values;
  const destType = (["address", "office", "locker"].includes(v.destType ?? "") ? v.destType : "address") as DestType;
  const payment = (v.payment === "cod" ? "cod" : "card") as PaymentMethod;
  const tt = totals(destType, payment);
  const err = (k: string) => (s.errors[k] ? (d.errors as Record<string, string>)[s.errors[k]!] ?? d.errors.required : null);
  const fieldIds: Record<string, string> = {
    street: "f-street",
    postcode: "f-postcode",
    town: "f-town",
    pointId: "f-place",
    name: "f-name",
    phone: "f-phone",
    email: "f-email",
    cardNumber: "f-card-number",
    cardExpiry: "f-card-expiry",
    cardCvc: "f-card-cvc",
    age: "f-age",
  };
  const summaryItems = FIELD_ORDER.filter((k) => s.errors[k]).map((k) => ({ id: fieldIds[k]!, text: err(k)! }));
  if (s.formError) summaryItems.unshift({ id: "order-form", text: (d.errors as Record<string, string>)[s.formError] ?? s.formError });
  const pickup = destType !== "address";
  const lockerCod = destType === "locker";
  const canOrder = s.stock === "sellable";
  const action = path(locale, "checkout");
  const hx = s.standalone ? "h2" : "h3";
  const H = (text: string, attrs = "") => raw(`<${hx}${attrs ? " " + attrs : ""}>${text.replace(/&/g, "&amp;").replace(/</g, "&lt;")}</${hx}>`);

  const destChoice = (k: DestType) => html`<label class="choice">
      <input type="radio" name="destType" value="${k}" ${destType === k ? raw("checked") : ""} data-dest-radio>
      <span class="choice__title">${d.order.dest[k]}</span>
      <span class="choice__fee">${money(deliveryCfg.feesCents[k], locale)}</span>
      <span class="choice__hint">${d.order.destHint[k]}</span>
    </label>`;

  const pointList = () => {
    const list = s.points?.points ?? [];
    const legend = d.order.pointsLegend[pickup ? (destType as "office" | "locker") : "office"];
    return html`<fieldset class="points" data-points ${s.points ? "" : raw("hidden")}>
      <legend class="sr-only">${legend}</legend>
      <p class="hint" data-points-count aria-live="polite">${s.points ? (list.length ? d.order.pointsCount(list.length) : d.order.noPoints) : ""}</p>
      <ul data-points-list>${list.map((p) => pointItem(d, locale, p, v.pointId === p.id, payment))}</ul>
    </fieldset>`;
  };

  return html`<form id="order-form" class="order-form" method="post" action="${action}" novalidate data-order-form aria-labelledby="order-h">
    <input type="hidden" name="attemptId" value="${s.attemptId}">
    <input type="hidden" name="quoteId" value="${v.quoteId ?? ""}">
    <input type="hidden" name="expectedTotal" value="${String(s.requoteTotal ?? tt.total)}" data-expected-total>
    ${errorSummary(d.order.errorSummary, summaryItems, "error-summary", hx)}
    ${s.requoteTotal ? html`<p class="notice notice--warn" role="status">${d.order.requote}</p>` : ""}
    <div class="order__grid">
      <div class="order__main">
        <div class="express" data-express hidden>
          ${H(d.order.expressHeading)}
          <div data-express-slot></div>
          <p class="hint" data-express-help>${d.order.expressHelp}</p>
          <p class="or"><span>${d.order.or}</span></p>
        </div>

        <fieldset class="f-delivery" style="margin-top:0">
          <legend>${d.order.deliveryLegend}</legend>
          <div class="choices choices--3">${(["address", "office", "locker"] as DestType[]).map(destChoice)}</div>

          <div data-dest-panel="address">
            ${field({ id: "f-street", name: "street", label: d.order.streetLabel, value: v.street, error: err("street"), autocomplete: "address-line1" })}
            <div class="row-2">
              ${field({ id: "f-postcode", name: "postcode", label: d.order.postcodeLabel, value: v.postcode, error: err("postcode"), autocomplete: "postal-code", inputmode: "numeric", extra: { maxlength: 4, pattern: "[0-9]{4}" } })}
              ${field({ id: "f-town", name: "town", label: d.order.townLabel, value: v.town, error: err("town"), autocomplete: "address-level2" })}
            </div>
          </div>

          <div data-dest-panel="pickup">
            <div class="field" data-field="place">
              <label for="f-place">${d.order.placeLabel}</label>
              <span class="hint" id="f-place-hint">${d.order.placeHint}</span>
              ${err("pointId") ? html`<span class="field-error" id="f-place-err">${err("pointId")}</span>` : ""}
              <div class="search-row">
                <input type="search" id="f-place" name="place" value="${v.place ?? ""}" autocomplete="address-level2" aria-describedby="f-place-hint${err("pointId") ? " f-place-err" : ""}" ${err("pointId") ? raw('aria-invalid="true"') : ""} aria-controls="points-list" data-place>
                <button type="submit" name="action" value="points" class="btn btn--quiet btn--small" formnovalidate data-points-btn>${d.order.searchPoints}</button>
              </div>
            </div>
            <div id="points-list">${pointList()}</div>
          </div>
        </fieldset>

        <fieldset class="f-contact">
          <legend>${d.order.contactLegend}</legend>
          ${field({ id: "f-name", name: "name", label: d.order.nameLabel, value: v.name, error: err("name"), autocomplete: "name" })}
          ${field({ id: "f-phone", name: "phone", label: d.order.phoneLabel, value: v.phone, error: err("phone"), hint: d.order.phoneHint, type: "tel", autocomplete: "tel" })}
          ${field({ id: "f-email", name: "email", label: d.order.emailLabel, value: v.email, error: err("email"), hint: d.order.emailHint, type: "email", autocomplete: "email", extra: { autocapitalize: "off", spellcheck: "false" } })}
        </fieldset>

        <fieldset class="f-payment">
          <legend>${d.order.paymentLegend}</legend>
          <div class="choices choices--2">
            <label class="choice"><input type="radio" name="payment" value="card" ${payment === "card" ? raw("checked") : ""} data-pay-radio>
              <span class="choice__title">${d.order.pay.card}</span><span></span><span class="choice__hint">${d.order.payHint.card}</span></label>
            <label class="choice"><input type="radio" name="payment" value="cod" ${payment === "cod" ? raw("checked") : ""} ${lockerCod ? raw("disabled") : ""} data-pay-radio>
              <span class="choice__title">${d.order.pay.cod}</span><span class="choice__fee">+${money(deliveryCfg.codFeeCents, locale)}</span><span class="choice__hint">${d.order.payHint.cod(money(deliveryCfg.codFeeCents, locale))}</span></label>
          </div>
          <p class="notice notice--warn fine" data-cod-locker>${d.order.codLockerNote}</p>
          <div class="card-fields" data-card-fields>
            ${s.paymentMode === "stripe_test"
              ? html`<div id="payment-element" data-stripe-payment></div><noscript><p class="notice notice--warn">JavaScript is required for card payments in Stripe test mode. Choose cash on delivery.</p></noscript>`
              : html`<div data-sim-card>
                ${field({ id: "f-card-number", name: "cardNumber", label: d.order.cardNumber, value: "", error: err("cardNumber"), autocomplete: "cc-number", inputmode: "numeric", required: payment === "card", hint: d.order.cardSimHelp })}
                <div class="row-2 row-2--even">
                  ${field({ id: "f-card-expiry", name: "cardExpiry", label: d.order.cardExpiry, value: "", error: err("cardExpiry"), autocomplete: "cc-exp", inputmode: "numeric", required: payment === "card", extra: { placeholder: "12/30" } })}
                  ${field({ id: "f-card-cvc", name: "cardCvc", label: d.order.cardCvc, value: "", error: err("cardCvc"), autocomplete: "cc-csc", inputmode: "numeric", required: payment === "card", extra: { maxlength: 4 } })}
                </div>
                <p class="fine"><span class="tag-test">${d.preview.simulator}</span> ${d.preview.noCharge}</p>
              </div>`}
          </div>
        </fieldset>
      </div>

      <div class="order__aside">
        <div class="label summary" aria-labelledby="summary-h">
          <div class="summary__item">${jarSvg({ title: "", id: "sum-jar" })}<div><strong>${d.order.item}</strong><br><span class="muted">${d.order.quantity}: ${d.order.quantityValue}</span></div></div>
          ${H(d.order.summaryHeading, 'id="summary-h" class="sr-only"')}
          <dl aria-live="polite" data-summary>
            <div><dt>${d.hero.pack}, ${d.hero.net}</dt><dd data-sum="item">${money(tt.item, locale)}</dd></div>
            <div><dt>${d.order.shipping} <span data-sum="dest">(${d.order.dest[destType]})</span></dt><dd data-sum="shipping">${money(tt.shipping, locale)}</dd></div>
            <div data-sum-cod-row ${tt.cod ? "" : raw("hidden")}><dt>${d.order.codFee}</dt><dd data-sum="cod">${money(deliveryCfg.codFeeCents, locale)}</dd></div>
            <div class="total"><dt>${d.order.total}</dt><dd data-sum="total">${money(s.requoteTotal ?? tt.total, locale)}</dd></div>
          </dl>
          <p class="fine" style="margin-top:.6rem">${d.order.vatNote}</p>
        </div>
        ${requiredChecks.ageConfirmation
          ? html`<div class="field" style="margin-top:1rem"><label class="choice"><input type="checkbox" id="f-age" name="age" value="1" ${v.age ? raw("checked") : ""}><span class="choice__title">${d.order.ageLabel}</span></label>${err("age") ? html`<span class="field-error">${err("age")}</span>` : ""}</div>`
          : ""}
        <button type="submit" name="action" value="place" class="btn btn--block" style="margin-top:1rem" data-submit ${canOrder ? "" : raw("disabled")}>${d.order.submit}</button>
        <p class="fine" style="margin-top:.75rem">${d.order.agreeNote} <a href="${path(locale, "delivery")}#withdrawal">${d.order.agreeLink}</a>. <a href="${path(locale, "terms")}">${d.nav.terms}</a>.</p>
        <p class="fine"><span class="tag-test">${d.preview.ribbon}</span></p>
        <details class="particulars" style="margin-top:1rem">
          <summary>${d.order.particulars}</summary>
          ${particulars(d, locale)}
        </details>
      </div>
    </div>
  </form>`;
}

export function pointItem(d: Dict, locale: Locale, p: PickupPoint, checked: boolean, payment: PaymentMethod): Raw {
  const disabled = !p.active || (payment === "cod" && !p.cod);
  return html`<li><label class="point">
    <input type="radio" name="pointId" value="${p.id}" ${checked && !disabled ? raw("checked") : ""} ${disabled ? raw("disabled") : ""} data-cod="${p.cod ? "1" : "0"}" data-active="${p.active ? "1" : "0"}" data-label="${p.name[locale]}, ${p.address[locale]}">
    <span class="point__name">${p.name[locale]}</span>
    <span class="point__addr">${p.address[locale]}</span>
    <span class="point__hours">${d.order.pointHours}: ${p.hours[locale]}${!p.active ? html` · <span class="point__tag">${d.order.pointInactive}</span>` : ""}${p.active && !p.cod ? html` · <span class="point__tag">${d.order.pointNoCod}</span>` : ""}</span>
  </label></li>`;
}

export function particulars(d: Dict, locale: Locale): Raw {
  const P = d.info.particulars;
  return html`<dl class="facts">
    <div><dt>${P.name}</dt><dd>${product.salesName[locale]}</dd></div>
    <div><dt>${P.net}</dt><dd>${d.hero.net} ${estimatedMark(d.hero.estimatedSign)}</dd></div>
    <div><dt>${P.country}</dt><dd>${product.countryOfHarvest[locale]}</dd></div>
    <div><dt>${P.ingredients}</dt><dd>${P.ingredientsValue}</dd></div>
    <div><dt>${P.storage}</dt><dd>${P.storageValue}</dd></div>
    <div><dt>${P.date}</dt><dd>${P.dateValue} <a href="${path(locale, "batch")}">${d.nav.batch}</a>.</dd></div>
    <div><dt>${P.operator}</dt><dd>${d.legal.pending}</dd></div>
  </dl>`;
}

/* ───────────────────────────── Receipt ───────────────────────────── */

export function receipt(locale: Locale, o: Order, opts: { statusHref: string; withdrawalDeadline: string | null; timing?: string | null }): Raw {
  const d = t(locale);
  const pending = ["processing", "requires_action", "requires_payment"].includes(o.payment.state);
  const failed = ["failed", "canceled"].includes(o.payment.state) || ["canceled", "expired"].includes(o.fulfilment.state);
  const title =
    o.payment.state === "due_on_delivery"
      ? d.confirm.titleCod
      : o.payment.state === "paid"
        ? d.confirm.title
        : o.payment.state === "processing"
          ? d.confirm.titlePending
          : failed
            ? d.payState[o.payment.state]
            : d.payState[o.payment.state];
  const dest = o.delivery.type === "address" ? `${o.delivery.street}, ${o.delivery.postcode} ${o.delivery.town}` : o.delivery.pointLabel;
  return html`<div class="receipt label reveal" data-receipt data-ref="${o.ref}" data-pay-state="${o.payment.state}">
    <div class="receipt__head">
      <span class="receipt__seal ${pending || failed ? "receipt__seal--pending" : ""}">${pending || failed ? icons.clock : icons.check}</span>
      <div><h2 class="receipt__title" tabindex="-1" data-receipt-title>${title}</h2>
      <p class="muted">${d.confirm.reference}: <span class="ref">${o.ref}</span></p></div>
    </div>
    <dl class="facts">
      <div><dt>${d.confirm.status}</dt><dd data-r="pay">${d.payState[o.payment.state]}</dd></div>
      <div><dt>${d.confirm.fulfilment}</dt><dd data-r="fulfil">${d.fulfilState[o.fulfilment.state]}${o.fulfilment.bookingId ? ` (${o.fulfilment.bookingId})` : ""}</dd></div>
      <div><dt>${d.confirm.lot}</dt><dd>${o.fulfilment.lotCode ? html`<a href="${path(locale, "batch")}?lot=${o.fulfilment.lotCode}" class="lot-code">${o.fulfilment.lotCode}</a>` : "—"}</dd></div>
      <div><dt>${d.confirm.deliveryTo}</dt><dd>${d.order.dest[o.delivery.type]}: ${dest}</dd></div>
      <div><dt>${d.order.item}</dt><dd>${money(o.itemCents, locale)}</dd></div>
      <div><dt>${d.order.shipping}</dt><dd>${money(o.shippingCents, locale)}</dd></div>
      ${o.codFeeCents ? html`<div><dt>${d.order.codFee}</dt><dd>${money(o.codFeeCents, locale)}</dd></div>` : ""}
      <div><dt><strong>${d.confirm.total}</strong></dt><dd><strong>${money(o.totalCents, locale)}</strong></dd></div>
      <div><dt>${d.confirm.placedAt}</dt><dd>${dateTime(o.createdAt, locale)}</dd></div>
    </dl>
    <p class="fine">${d.confirm.receiptNote} ${d.preview.noCharge}</p>
    <div class="no-print" style="display:flex;flex-wrap:wrap;gap:.5rem 1.25rem;align-items:center">
      <a href="${opts.statusHref}" data-status-link>${pending ? d.confirm.refresh : d.confirm.statusLink}</a>
      ${opts.withdrawalDeadline ? html`<a href="${path(locale, "withdraw")}?order=${o.ref}">${d.nav.withdraw}</a>` : ""}
      <a href="${path(locale, "distributors")}#enquiry">${d.confirm.support} ${d.confirm.supportLink}</a>
    </div>
    ${opts.withdrawalDeadline && opts.withdrawalDeadline !== "open" ? html`<p class="fine">${d.withdraw.eligibleUntil(day(opts.withdrawalDeadline, locale))}</p>` : ""}
    <p class="fine">${d.confirm.saveLink}</p>
    <p class="timing" data-timing ${opts.timing ? "" : raw("hidden")}>${opts.timing ?? ""}</p>
  </div>`;
}

/* ───────────────────────────── Batch ───────────────────────────── */

export function batchForm(d: Dict, locale: Locale, value: string, compact = false): Raw {
  return html`<form class="batch-form" method="get" action="${path(locale, "batch")}" data-batch-form role="search">
    <label for="lot-input" class="label-text">${d.batch.label}</label>
    <span class="hint" id="lot-hint">${d.batch.hint}</span>
    <div class="search-row">
      <input type="search" id="lot-input" name="lot" value="${value}" autocomplete="off" autocapitalize="characters" spellcheck="false" aria-describedby="lot-hint">
      <button type="submit" class="btn btn--ink btn--small">${d.batch.submit}</button>
    </div>
    ${compact ? "" : html`<p class="fine">${d.batch.demoNotice}</p>`}
  </form>`;
}

export function batchResult(d: Dict, locale: Locale, code: string, lot: LotRecord | null, submitted: boolean): Raw {
  if (!submitted) return html`<div class="batch-result" data-batch-result aria-live="polite"></div>`;
  if (!code) return html`<div class="batch-result" data-batch-result aria-live="polite"><p class="notice">${d.batch.empty}</p></div>`;
  if (!lot)
    return html`<div class="batch-result" data-batch-result aria-live="polite" data-found="0"><p class="notice notice--warn" role="status">${d.batch.notFound}</p></div>`;
  const F = d.batch.fields;
  const hasDoc = lot.reportDate && lot.reportState !== "awaiting";
  return html`<div class="batch-result" data-batch-result aria-live="polite" data-found="1">
    <div class="label">
      <h2 class="h3" style="margin-bottom:.5rem">${d.batch.found} <span class="lot-code">${lot.code}</span></h2>
      <p><span class="state state--${lot.reportState}">${d.batch.states[lot.reportState]}</span></p>
      <p style="margin-top:.5rem">${d.batch.stateNote[lot.reportState]}</p>
      <dl class="facts" style="margin-top:1rem">
        <div><dt>${F.origin}</dt><dd>${product.countryOfHarvest[locale]}</dd></div>
        <div><dt>${F.lot}</dt><dd class="lot-code">${lot.code}</dd></div>
        <div><dt>${F.bestBefore}</dt><dd>${monthYear(lot.bestBefore)} <span class="muted">(${d.preview.demoValue})</span></dd></div>
        <div><dt>${F.reportDate}</dt><dd>${lot.reportDate ? day(lot.reportDate + "T12:00:00Z", locale) : "—"}</dd></div>
        <div><dt>${F.material}</dt><dd>${lot.testedMaterial[locale]}</dd></div>
        <div><dt>${F.document}</dt><dd>${hasDoc ? html`<a href="${batchReportPath(locale, lot.code)}">${d.batch.documentLink}</a>` : d.batch.noDocument}</dd></div>
        ${lot.summary[locale] ? html`<div><dt>${F.summary}</dt><dd>${lot.summary[locale]}</dd></div>` : ""}
        ${lot.correction ? html`<div><dt>${F.correction}</dt><dd>${day(lot.correction.date + "T12:00:00Z", locale)}: ${lot.correction.note[locale]}</dd></div>` : ""}
      </dl>
    </div>
  </div>`;
}

export function batchDiagram(d: Dict): Raw {
  return lotDiagram({ alt: d.batch.diagramAlt, lotLabel: d.batch.diagramLot, bestLabel: d.batch.diagramBest, code: "DEMO-NP-050", best: "06/2029" });
}

/* ───────────────────────────── Enquiry form ───────────────────────────── */

export function enquiryForm(d: Dict, locale: Locale, s: { values: Record<string, string>; errors: Record<string, string>; done?: boolean }): Raw {
  if (s.done)
    return html`<div class="notice notice--ok reveal" role="status" tabindex="-1" data-enquiry-done><p><strong>${d.trade.done}</strong></p><p>${d.trade.doneNext}</p></div>`;
  const channel = s.values.replyChannel === "phone" ? "phone" : "email";
  const e = (k: string) => {
    const key = s.errors[k];
    if (!key) return null;
    return (d.trade as Record<string, unknown>)[key] as string ?? (d.errors as Record<string, string>)[key] ?? d.errors.required;
  };
  const items = (["company", "replyDetail"] as const).filter((k) => s.errors[k]).map((k) => ({ id: k === "company" ? "q-company" : "q-detail", text: e(k)! }));
  return html`<form method="post" action="${path(locale, "distributors")}#enquiry" novalidate data-enquiry-form>
    ${errorSummary(d.order.errorSummary, items, "enquiry-errors")}
    ${field({ id: "q-company", name: "company", label: d.trade.company, value: s.values.company, error: e("company"), autocomplete: "organization" })}
    <fieldset class="field">
      <legend class="label-text" style="font-family:var(--sans);font-size:1rem;font-weight:600;margin-bottom:.4rem">${d.trade.replyBy}</legend>
      <div class="choices choices--2" style="margin-bottom:0">
        <label class="choice"><input type="radio" name="replyChannel" value="email" ${channel === "email" ? raw("checked") : ""} data-reply-radio><span class="choice__title">${d.trade.replyEmail}</span></label>
        <label class="choice"><input type="radio" name="replyChannel" value="phone" ${channel === "phone" ? raw("checked") : ""} data-reply-radio><span class="choice__title">${d.trade.replyPhone}</span></label>
      </div>
    </fieldset>
    ${field({
      id: "q-detail",
      name: "replyDetail",
      label: channel === "email" ? d.trade.replyDetailEmail : d.trade.replyDetailPhone,
      value: s.values.replyDetail,
      error: e("replyDetail"),
      type: channel === "email" ? "email" : "tel",
      autocomplete: channel === "email" ? "email" : "tel",
      extra: { "data-label-email": d.trade.replyDetailEmail, "data-label-phone": d.trade.replyDetailPhone },
    })}
    ${field({ id: "q-message", name: "message", label: d.trade.message, value: s.values.message, hint: d.trade.messageHint, textarea: true, required: false })}
    <p class="fine" style="margin-bottom:1rem">${d.trade.privacy} <a href="${path(locale, "privacy")}">${d.trade.privacyLink}</a>.</p>
    <button type="submit" class="btn">${d.trade.submit}</button>
  </form>`;
}
