/**
 * Checkout enhancement. The server-rendered form already works without JavaScript;
 * this script adds the express wallet, in-place totals, pickup search, inline validation,
 * the simulated bank challenge, pending-payment polling and the ten-second measurement.
 */
import type { Boot } from "../web/client-data.js";
import { $, $$, announce, consentState, fmtMoney, getBoot, markOrderButton, perfMarks, postJSON, showFieldErrors, store, tpl, track } from "./shared.js";

type Dest = "address" | "office" | "locker";
type Pay = "card" | "cod" | "wallet";
interface OrderResponse {
  ok: boolean;
  next?: "done" | "pending" | "challenge" | "stripe_confirm";
  code?: string;
  message?: string;
  fields?: Record<string, string>;
  quote?: { totalCents: number; id: string } | null;
  order?: { ref: string; payState: string; fulfilState: string; totalCents: number };
  statusUrl?: string;
  token?: string;
  receiptHtml?: string;
  clientSecret?: string;
}

export function initCheckout() {
  const boot = getBoot();
  const form = $<HTMLFormElement>("[data-order-form]");
  if (boot && form) init(boot, form);
}

function init(boot: Boot, form: HTMLFormElement) {
  const B = boot;
  const S = B.s;
  const money = (c: number) => fmtMoney(c, B.intl);
  const locale = B.locale;
  const mode = B.paymentMode;
  const orderBody = $("[data-order-body]")!;
  const orderResult = $("[data-order-result]")!;
  const submitBtn = $<HTMLButtonElement>("[data-submit]", form)!;
  const attemptInput = $<HTMLInputElement>("input[name=attemptId]", form)!;
  const expectedInput = $<HTMLInputElement>("[data-expected-total]", form)!;
  const hasServerErrors = !!$(".error-summary:not([hidden])", form) || !!$("[aria-invalid=true]", form);

  /* Idempotency: keep one attempt ID across refreshes until an order is confirmed. */
  const savedAttempt = store.get<string>("rmh_attempt");
  if (savedAttempt && /^[A-Za-z0-9_-]{8,64}$/.test(savedAttempt)) attemptInput.value = savedAttempt;
  else store.set("rmh_attempt", attemptInput.value);
  const newAttempt = () => {
    const id = `att_${Array.from(crypto.getRandomValues(new Uint8Array(10)), (b) => b.toString(16).padStart(2, "0")).join("")}`;
    attemptInput.value = id;
    store.set("rmh_attempt", id);
  };

  /* ───────────── Form state ───────────── */
  const val = (n: string) => (form.elements.namedItem(n) as HTMLInputElement | RadioNodeList | null)?.value ?? "";
  const dest = () => (val("destType") || "address") as Dest;
  const pay = () => (val("payment") || "card") as Pay;
  const pointRadio = () => $<HTMLInputElement>("input[name=pointId]:checked", form);

  const PERSIST = ["destType", "street", "postcode", "town", "place", "pointId", "name", "phone", "email", "payment"];
  function save() {
    const v: Record<string, string> = {};
    for (const k of PERSIST) v[k] = val(k);
    const pr = pointRadio();
    if (pr) v.pointLabel = pr.dataset.label ?? "";
    store.set("rmh_form", v);
  }
  function restoreForm() {
    const v = store.get<Record<string, string>>("rmh_form");
    if (!v || hasServerErrors) return;
    for (const k of PERSIST) {
      if (!v[k] || k === "pointId") continue;
      const el = form.elements.namedItem(k);
      if (el instanceof RadioNodeList) {
        const r = Array.from(el).find((x) => (x as HTMLInputElement).value === v[k]) as HTMLInputElement | undefined;
        if (r && !r.disabled) r.checked = true;
      } else if (el instanceof HTMLInputElement) el.value = v[k]!;
    }
    syncPanels();
    if (dest() !== "address" && v.place) void searchPoints(v.place, v.pointId);
  }

  /* ───────────── Totals ───────────── */
  function totals(d = dest(), p = pay()) {
    const shipping = B.fees[d];
    const cod = p === "cod" ? B.codFee : 0;
    return { shipping, cod, total: B.item + shipping + cod };
  }
  function renderTotals() {
    const t = totals();
    $("[data-sum=shipping]", form)!.textContent = money(t.shipping);
    $("[data-sum=dest]", form)!.textContent = `(${S.order.dest[dest()]})`;
    $("[data-sum-cod-row]", form)!.toggleAttribute("hidden", !t.cod);
    $("[data-sum=total]", form)!.textContent = money(t.total);
    expectedInput.value = String(t.total);
    $$("[data-commit-total]").forEach((el) => (el.textContent = tpl(S.order.walletCommitment, money(totals(walletDest(), "wallet").total))));
    stripeAmount?.(t.total);
  }

  /* ───────────── Delivery & payment panels ───────────── */
  function syncPanels() {
    const d = dest();
    $("[data-dest-panel=address]", form)!.toggleAttribute("hidden", d !== "address");
    $("[data-dest-panel=pickup]", form)!.toggleAttribute("hidden", d === "address");
    const codRadio = $<HTMLInputElement>("input[name=payment][value=cod]", form)!;
    const locker = d === "locker";
    codRadio.disabled = locker;
    if (locker && codRadio.checked) $<HTMLInputElement>("input[name=payment][value=card]", form)!.checked = true;
    $("[data-cod-locker]", form)!.style.display = locker ? "block" : "none";
    $("[data-card-fields]", form)!.toggleAttribute("hidden", pay() !== "card");
    $$<HTMLInputElement>("[data-card-fields] input", form).forEach((i) => (i.required = pay() === "card"));
    // COD is not possible at some points: disable those and drop an invalid selection.
    $$<HTMLInputElement>("input[name=pointId]", form).forEach((r) => {
      r.disabled = r.dataset.active !== "1" || (pay() === "cod" && r.dataset.cod !== "1");
      if (r.disabled) r.checked = false;
    });
    renderTotals();
    updateExpressNote();
    if (pay() === "card") mountPaymentElement?.();
  }

  form.addEventListener("change", (e) => {
    const t = e.target as HTMLInputElement;
    if (t.name === "destType") {
      syncPanels();
      if (dest() !== "address" && val("place")) void searchPoints(val("place"));
    } else if (t.name === "payment" || t.name === "pointId") syncPanels();
    clearError(t);
    save();
  });
  form.addEventListener("input", (e) => {
    clearError(e.target as HTMLInputElement);
    save();
  });

  /* ───────────── Pickup search ───────────── */
  const placeInput = $<HTMLInputElement>("[data-place]", form)!;
  let searchTimer = 0;
  placeInput.addEventListener("input", () => {
    clearTimeout(searchTimer);
    searchTimer = window.setTimeout(() => void searchPoints(placeInput.value), 250);
  });
  placeInput.addEventListener("keydown", (e) => {
    if (e.key === "Enter") {
      e.preventDefault();
      void searchPoints(placeInput.value);
    }
  });
  $("[data-points-btn]", form)!.addEventListener("click", (e) => {
    e.preventDefault();
    void searchPoints(placeInput.value);
  });
  async function searchPoints(q: string, select?: string) {
    const d = dest();
    if (d === "address" || q.trim().length < 2) return;
    const res = await fetch(`/api/points?locale=${locale}&type=${d}&payment=${pay()}&q=${encodeURIComponent(q)}`, { credentials: "same-origin" });
    const data = (await res.json()) as { count: number; countText: string; html: string };
    const box = $("[data-points]", form)!;
    box.removeAttribute("hidden");
    $("[data-points-list]", box)!.innerHTML = data.html;
    $("[data-points-count]", box)!.textContent = data.countText;
    $$<HTMLInputElement>("input[name=pointId]", box).forEach((r) => {
      if (select && r.value === select && !r.disabled) r.checked = true;
    });
    track(`courier_quote_${d}`);
  }

  /* ───────────── Validation ───────────── */
  const IDS: Record<string, string> = {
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
  };
  function clearError(el: HTMLInputElement) {
    if (el.getAttribute("aria-invalid") !== "true") return;
    el.removeAttribute("aria-invalid");
    el.closest(".field")?.querySelector(".field-error")?.remove();
  }
  function validate(): Record<string, string> {
    const e: Record<string, string> = {};
    const E = S.errors;
    if (dest() === "address") {
      if (val("street").trim().length < 3) e.street = E.street;
      if (!/^[1-9]\d{3}$/.test(val("postcode").trim())) e.postcode = E.postcode;
      if (!val("town").trim()) e.town = E.town;
    } else if (!pointRadio()) e.pointId = E.point;
    const name = val("name").trim();
    if (name.length < 2 || !/\s/.test(name)) e.name = E.name;
    const phone = val("phone").replace(/[\s\-().\/]/g, "");
    if (!/^(\+359|00359|359|0)[2-9]\d{7,8}$/.test(phone)) e.phone = E.phone;
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(val("email").trim())) e.email = E.email;
    if (pay() === "card" && mode === "simulator") {
      if (val("cardNumber").replace(/\D/g, "").length < 12) e.cardNumber = E.card;
      if (!/^\s*\d{1,2}\s*\/\s*\d{2,4}\s*$/.test(val("cardExpiry"))) e.cardExpiry = E.card;
      if (!/^\d{3,4}$/.test(val("cardCvc").trim())) e.cardCvc = E.card;
    }
    return e;
  }
  function formError(msg: string) {
    const summary = $("#error-summary", form)!;
    summary.innerHTML = `<p class="error-summary__title">${msg}</p>`;
    summary.removeAttribute("hidden");
    summary.focus();
  }
  function clearFormError() {
    $("#error-summary", form)!.setAttribute("hidden", "");
  }

  /* ───────────── Busy state ───────────── */
  const submitLabel = submitBtn.textContent ?? S.order.submit;
  function busy(on: boolean) {
    submitBtn.disabled = on;
    submitBtn.innerHTML = on ? `<span class="spin" aria-hidden="true"></span> ${S.order.submitWorking}` : submitLabel;
    if (on) announce(S.order.submitWorking);
  }

  /* ───────────── Payload ───────────── */
  function payload(p: Pay, overrides: Partial<{ contact: Record<string, string>; delivery: Record<string, string>; sim: { outcome: string } }> = {}) {
    const d = dest();
    const delivery =
      overrides.delivery ??
      (d === "address"
        ? { type: "address", street: val("street"), postcode: val("postcode").trim(), town: val("town"), country: "BG" }
        : { type: d, pointId: pointRadio()?.value ?? "" });
    const t = totals(delivery.type as Dest, p === "cod" ? "cod" : "card");
    return {
      attemptId: attemptInput.value,
      quoteId: "",
      expectedTotalCents: Number(expectedInput.value) && overrides.delivery === undefined ? Number(expectedInput.value) : t.total,
      delivery,
      contact: overrides.contact ?? { name: val("name"), phone: val("phone"), email: val("email") },
      payment: p,
      locale,
      ageConfirmed: !!$<HTMLInputElement>("#f-age:checked", form),
      ...(p === "card" && mode === "simulator" ? { card: { number: val("cardNumber"), expiry: val("cardExpiry"), cvc: val("cardCvc") } } : {}),
      ...(overrides.sim ? { sim: overrides.sim } : {}),
    };
  }

  /* ───────────── Submit (standard path) ───────────── */
  form.addEventListener("submit", async (e) => {
    const submitter = (e as SubmitEvent).submitter as HTMLButtonElement | null;
    if (submitter?.value === "points") return; // handled above / no-JS fallback
    e.preventDefault();
    markOrderButton();
    clearFormError();
    const errs = validate();
    if (Object.keys(errs).length) {
      showFieldErrors(form, errs, IDS, S.order.errorSummary, "error-summary");
      return;
    }
    const p = pay();
    track(`route_${p}`);
    if (p === "card" && mode === "stripe_test") return stripeCardPay();
    busy(true);
    try {
      const { data } = await postJSON<OrderResponse>("/api/orders", payload(p));
      await handleOrder(data, p === "cod" ? "cod" : "card");
    } catch {
      formError(S.errors.network);
    } finally {
      busy(false);
    }
  });

  async function handleOrder(data: OrderResponse, route: string, sheet?: WalletSheet): Promise<boolean> {
    if (data.ok && data.next === "challenge") {
      sheet?.close();
      const passed = await challenge();
      const { data: d2 } = await postJSON<OrderResponse>(`/api/orders/${data.order!.ref}/authenticate`, { k: data.token, pass: passed, locale });
      return handleOrder(d2.ok ? d2 : { ...d2, token: data.token }, route);
    }
    if (data.ok && data.order) {
      sheet?.close();
      showConfirmation(data, route);
      if (data.next === "pending") poll(data.order.ref, data.token!, route);
      return true;
    }
    timing(route, data.code === "decline" || data.code === "challengeFailed" ? "declined" : "error", null);
    if (data.code === "requote" && data.quote) {
      expectedInput.value = String(data.quote.totalCents);
      $("[data-sum=total]", form)!.textContent = money(data.quote.totalCents);
      sheet?.error(S.order.requote);
      if (!sheet) formError(S.order.requote);
      return false;
    }
    if (data.fields && Object.keys(data.fields).length) {
      sheet?.close();
      showFieldErrors(form, data.fields, IDS, S.order.errorSummary, "error-summary");
      return false;
    }
    if (data.code === "pointUnavailable") {
      const r = pointRadio();
      if (r) {
        r.checked = false;
        r.disabled = true;
      }
    }
    const msg = data.message ?? S.errors.generic;
    if (sheet) sheet.error(msg);
    else formError(msg);
    return false;
  }

  /* ───────────── Confirmation and timing ───────────── */
  function showConfirmation(data: OrderResponse, route: string) {
    orderResult.innerHTML = data.receiptHtml ?? "";
    orderResult.removeAttribute("hidden");
    orderBody.setAttribute("hidden", "");
    $("[data-express-hero]")?.setAttribute("hidden", "");
    const heroCta = $("#hero-cta");
    if (heroCta && data.statusUrl) {
      heroCta.textContent = data.order!.ref;
      heroCta.setAttribute("href", data.statusUrl);
    }
    store.set("rmh_order", { ref: data.order!.ref, statusUrl: data.statusUrl, payState: data.order!.payState });
    store.del("rmh_form");
    newAttempt();
    dispatchEvent(new Event("rmh:dialog"));
    const pending = data.order!.payState === "processing";
    timing(route, pending ? "pending" : "confirmed", data);
    $("#order")?.scrollIntoView({ block: "start" });
    $<HTMLElement>("[data-receipt-title]", orderResult)?.focus({ preventScroll: true });
    announce($("[data-receipt-title]", orderResult)?.textContent ?? "");
  }

  function timing(route: string, outcome: string, data: OrderResponse | null) {
    requestAnimationFrame(() =>
      requestAnimationFrame(() => {
        const now = performance.now();
        const ms = Math.round(now - perfMarks.navStart);
        const pathLabel = route === "wallet" ? `express-${walletDestUsed}` : `${route}-${dest()}`;
        const modeLabel = mode === "stripe_test" ? S.preview.stripeTest : S.preview.simulator;
        if (data && outcome !== "error") {
          document.body.dataset.confirmedMs = String(ms);
          document.body.dataset.confirmedPath = pathLabel;
          const el = $("[data-timing]", orderResult);
          if (el) {
            el.textContent = tpl(S.confirm.timing, (ms / 1000).toLocaleString(B.intl, { maximumFractionDigits: 1, minimumFractionDigits: 1 }), modeLabel);
            el.removeAttribute("hidden");
          }
        }
        if (consentState() !== "granted") return;
        const nav = performance.getEntriesByType("resource").find((r) => r.name.includes("/build/main")) as PerformanceResourceTiming | undefined;
        const conn = (navigator as Navigator & { connection?: { effectiveType?: string } }).connection?.effectiveType ?? "unknown";
        void fetch("/api/metrics/timing", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          keepalive: true,
          body: JSON.stringify({
            ms,
            path: pathLabel,
            mode,
            outcome,
            warm: nav ? nav.transferSize === 0 : false,
            connection: conn,
            device: matchMedia("(pointer: coarse)").matches ? "touch" : "desktop",
            sinceOrderButtonMs: perfMarks.orderButton !== null ? Math.round(now - perfMarks.orderButton) : null,
            firstInteractionMs: perfMarks.firstInteraction !== null ? Math.round(perfMarks.firstInteraction - perfMarks.navStart) : null,
            ref: data?.order?.ref,
          }),
        }).catch(() => {});
      }),
    );
  }

  function poll(ref: string, k: string, route: string, tries = 0) {
    if (tries > 30) return;
    setTimeout(async () => {
      try {
        const res = await fetch(`/api/orders/${ref}?k=${encodeURIComponent(k)}&locale=${locale}`, { credentials: "same-origin" });
        const data = (await res.json()) as OrderResponse;
        if (data.ok && data.order && data.order.payState !== "processing") {
          orderResult.innerHTML = data.receiptHtml ?? "";
          store.set("rmh_order", { ref, statusUrl: data.statusUrl, payState: data.order.payState });
          announce($("[data-receipt-title]", orderResult)?.textContent ?? "");
          timing(route, data.order.payState === "paid" ? "confirmed" : "declined", data);
          return;
        }
      } catch {
        /* retry */
      }
      poll(ref, k, route, tries + 1);
    }, 2000);
  }

  /* ───────────── Bank challenge (simulated) ───────────── */
  function challenge(): Promise<boolean> {
    return new Promise((resolve) => {
      const dlg = document.createElement("dialog");
      dlg.className = "sheet";
      dlg.setAttribute("aria-labelledby", "ch-title");
      dlg.innerHTML = `<div class="sheet__inner"><div class="sheet__top"><h2 id="ch-title">${S.challenge.title}</h2></div>
        <p>${S.challenge.body}</p><button type="button" class="btn btn--block" data-ok>${S.challenge.approve}</button>
        <button type="button" class="btn btn--quiet btn--block" data-fail>${S.challenge.fail}</button></div>`;
      document.body.append(dlg);
      const done = (v: boolean) => {
        dlg.close();
        dlg.remove();
        dispatchEvent(new Event("rmh:dialog"));
        resolve(v);
      };
      $("[data-ok]", dlg)!.addEventListener("click", () => done(true));
      $("[data-fail]", dlg)!.addEventListener("click", () => done(false));
      dlg.addEventListener("cancel", (e) => {
        e.preventDefault();
        done(false);
      });
      dlg.showModal();
      dispatchEvent(new Event("rmh:dialog"));
    });
  }

  /* ───────────── Express wallet ───────────── */
  let walletDestUsed: Dest = "address";
  const walletDest = (): Dest => (dest() !== "address" && pointRadio() ? dest() : "address");
  function updateExpressNote() {
    const help = $("[data-express-help]", form);
    if (!help) return;
    const pr = pointRadio();
    help.textContent = dest() !== "address" && pr ? tpl(S.order.expressPickupNote, pr.dataset.label ?? "") : help.dataset.default ?? help.textContent ?? "";
  }
  const helpEl = $("[data-express-help]", form);
  if (helpEl) helpEl.dataset.default = helpEl.textContent ?? "";

  interface WalletSheet {
    close(): void;
    error(msg: string): void;
  }

  function expressButton(where: "hero" | "form") {
    const wrap = document.createElement("div");
    wrap.className = "express-wrap";
    wrap.innerHTML = `<button type="button" class="express-btn" data-wallet-open>
        <svg viewBox="0 0 24 24" aria-hidden="true"><rect x="2.5" y="5.5" width="19" height="14" rx="3" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M2.5 9.5h19" stroke="currentColor" stroke-width="1.8"/><circle cx="17" cy="14.5" r="1.4" fill="currentColor"/></svg>
        <span>${S.order.walletButton}</span> <small>${S.preview.simulator}</small></button>
      <p class="fine commit" style="margin-top:.4rem" data-commit-total>${tpl(S.order.walletCommitment, money(totals("address", "wallet").total))}</p>`;
    $("button", wrap)!.addEventListener("click", () => {
      markOrderButton();
      track("route_wallet");
      if (dest() !== "address" && !pointRadio() && where === "form") {
        showFieldErrors(form, { pointId: S.errors.point }, IDS, S.order.errorSummary, "error-summary");
        return;
      }
      openWalletSheet();
    });
    return wrap;
  }

  function openWalletSheet() {
    const W = S.wallet;
    const pickup = walletDest() !== "address";
    const pr = pointRadio();
    const identity =
      locale === "bg"
        ? { name: "Иван Петров", email: "ivan.petrov@example.test", phone: "+359 2 000 0000" }
        : { name: "Ivan Petrov", email: "ivan.petrov@example.test", phone: "+359 2 000 0000" };
    const addresses: Record<string, { label: string; delivery: Record<string, string> }> = {
      sofia: { label: W.addressSofia, delivery: { type: "address", street: locale === "bg" ? "ул. Тестова 1" : "1 Testova St", postcode: "1000", town: locale === "bg" ? "София" : "Sofia", country: "BG" } },
      plovdiv: { label: W.addressPlovdiv, delivery: { type: "address", street: locale === "bg" ? "бул. Пробен 8" : "8 Proben Blvd", postcode: "4000", town: locale === "bg" ? "Пловдив" : "Plovdiv", country: "BG" } },
      unsupported: { label: W.addressUnsupported, delivery: { type: "address", street: "Test 1", postcode: "9999", town: "Test", country: "BG" } },
      foreign: { label: W.addressForeign, delivery: { type: "address", street: "Odos Test 1", postcode: "5462", town: "Thessaloniki", country: "GR" } },
    };
    const dlg = document.createElement("dialog");
    dlg.className = "sheet";
    dlg.setAttribute("aria-labelledby", "w-title");
    const t = totals(walletDest(), "wallet");
    dlg.innerHTML = `<form method="dialog" class="sheet__inner" novalidate>
      <div class="sheet__top"><div><h2 id="w-title">${W.title}</h2><p class="sheet__sub">${W.payTo}. ${W.subtitle}</p></div>
        <button type="button" class="btn btn--quiet btn--small" data-cancel>${W.cancel}</button></div>
      <div class="sheet__rows">
        <div class="sheet__row"><span>${W.contact}</span><span>${identity.name}<br>${identity.email}<br>${identity.phone}</span></div>
        <div class="sheet__row"><span>${W.shipTo}</span><span>${
          pickup
            ? `${S.order.dest[walletDest()]}: ${pr?.dataset.label ?? ""}`
            : `<label class="sr-only" for="w-addr">${W.shipTo}</label><select id="w-addr">${Object.entries(addresses).map(([k, a]) => `<option value="${k}">${a.label}</option>`).join("")}</select>`
        }</span></div>
        <div class="sheet__row"><span>${W.method}</span><span>${S.order.dest[walletDest()]} · <span data-w-ship>${money(t.shipping)}</span></span></div>
      </div>
      <div class="sheet__total"><span>${S.order.total}</span><span data-w-total>${money(t.total)}</span></div>
      <p class="fine" data-commit-total>${tpl(S.order.walletCommitment, money(t.total))}</p>
      <div class="sheet__sim"><label for="w-outcome">${W.outcomeLabel}</label>
        <select id="w-outcome">${Object.entries(W.outcome).map(([k, v]) => `<option value="${k}">${v}</option>`).join("")}</select></div>
      <p class="sheet__error" role="alert" data-w-error hidden></p>
      <button type="submit" class="btn btn--ink btn--block" data-confirm>${/iPhone|iPad|Mac/.test(navigator.userAgent) ? W.confirm : W.confirmGeneric}</button>
    </form>`;
    document.body.append(dlg);
    const errEl = $("[data-w-error]", dlg)!;
    const confirmBtn = $<HTMLButtonElement>("[data-confirm]", dlg)!;
    const sheet: WalletSheet = {
      close() {
        if (dlg.open) dlg.close();
        dlg.remove();
        dispatchEvent(new Event("rmh:dialog"));
      },
      error(msg) {
        errEl.textContent = msg;
        errEl.removeAttribute("hidden");
        confirmBtn.disabled = false;
        confirmBtn.textContent = confirmLabel;
      },
    };
    const confirmLabel = confirmBtn.textContent ?? "";
    const addrSel = $<HTMLSelectElement>("#w-addr", dlg);
    addrSel?.addEventListener("change", () => {
      errEl.setAttribute("hidden", "");
      const k = addrSel.value;
      if (k === "unsupported") sheet.error(S.errors.unsupportedArea);
      if (k === "foreign") sheet.error(S.errors.foreignAddress);
      confirmBtn.disabled = k === "unsupported" || k === "foreign";
    });
    const cancel = () => {
      sheet.close();
      timing("wallet", "canceled", null);
      announce(S.errors.canceledWallet);
      const help = $("[data-express-help]", form);
      if (help) help.textContent = S.errors.canceledWallet;
    };
    $("[data-cancel]", dlg)!.addEventListener("click", cancel);
    dlg.addEventListener("cancel", (e) => {
      e.preventDefault();
      cancel();
    });
    $("form", dlg)!.addEventListener("submit", async (e) => {
      e.preventDefault();
      errEl.setAttribute("hidden", "");
      confirmBtn.disabled = true;
      confirmBtn.innerHTML = `<span class="spin" aria-hidden="true"></span> ${W.authorizing}`;
      walletDestUsed = walletDest();
      const delivery = pickup ? { type: walletDest(), pointId: pr?.value ?? "" } : addresses[addrSel?.value ?? "sofia"]!.delivery;
      const outcome = $<HTMLSelectElement>("#w-outcome", dlg)!.value;
      try {
        const { data } = await postJSON<OrderResponse>(
          "/api/orders",
          payload("wallet", { contact: { name: identity.name, email: identity.email, phone: identity.phone }, delivery, sim: { outcome } }),
        );
        await handleOrder(data, "wallet", sheet);
      } catch {
        sheet.error(S.errors.network);
      }
    });
    dlg.showModal();
    dispatchEvent(new Event("rmh:dialog"));
    confirmBtn.focus();
  }

  /* ───────────── Stripe test mode (only when test keys are configured) ───────────── */
  let stripeAmount: ((cents: number) => void) | null = null;
  let mountPaymentElement: (() => void) | null = null;
  let stripeCardPay: () => Promise<void> = async () => formError(S.errors.generic);

  if (mode === "stripe_test" && B.stripePk) void setupStripe(B.stripePk);

  async function setupStripe(pk: string) {
    await new Promise<void>((res, rej) => {
      const s = document.createElement("script");
      s.src = "https://js.stripe.com/v3/";
      s.onload = () => res();
      s.onerror = () => rej(new Error("stripe.js failed"));
      document.head.append(s);
    }).catch(() => null);
    const StripeCtor = (window as unknown as { Stripe?: (pk: string, o: object) => any }).Stripe;
    if (!StripeCtor) return;
    const stripe = StripeCtor(pk, { locale });
    const elements = stripe.elements({
      mode: "payment",
      amount: totals().total,
      currency: "eur",
      appearance: { variables: { colorPrimary: "#77390F", colorText: "#261C17", colorBackground: "#FFFEFB", borderRadius: "4px", fontFamily: "Source Sans 3, system-ui, sans-serif" } },
    });
    stripeAmount = (cents) => elements.update({ amount: cents });

    // Express Checkout Element (Apple Pay / Google Pay when the device supports them)
    const slot = $("[data-express-hero]") ?? $("[data-express-slot]", form);
    if (slot) {
      const ece = elements.create("expressCheckout", {
        buttonHeight: 52,
        emailRequired: true,
        phoneNumberRequired: true,
        shippingAddressRequired: walletDest() === "address",
        allowedShippingCountries: ["BG"],
        shippingRates: walletDest() === "address" ? [{ id: "address", displayName: S.order.dest.address, amount: B.fees.address }] : undefined,
      });
      ece.mount(slot);
      if (slot.matches("[data-express-slot]")) $("[data-express]", form)?.removeAttribute("hidden");
      ece.on("ready", (ev: { availablePaymentMethods?: Record<string, boolean> | null }) => {
        const any = ev.availablePaymentMethods && Object.values(ev.availablePaymentMethods).some(Boolean);
        track(any ? "wallet_eligible" : "wallet_ineligible");
      });
      ece.on("click", (ev: { resolve: (o: object) => void }) => {
        markOrderButton();
        ev.resolve({ lineItems: [{ name: "Real Mad Honey 50 g", amount: B.item }] });
      });
      ece.on("shippingaddresschange", async (ev: { address: { postal_code: string; country: string }; resolve: (o: object) => void; reject: () => void }) => {
        const { data } = await postJSON<{ ok: boolean; quote?: { totalCents: number; shippingCents: number } }>("/api/quote", {
          destType: "address",
          postcode: ev.address.postal_code,
          country: ev.address.country,
          payment: "wallet",
          locale,
        });
        if (!data.ok || !data.quote) return ev.reject();
        elements.update({ amount: data.quote.totalCents });
        ev.resolve({ lineItems: [{ name: "Real Mad Honey 50 g", amount: B.item }, { name: S.order.dest.address, amount: data.quote.shippingCents }] });
      });
      ece.on("confirm", async (ev: { billingDetails?: { name?: string; email?: string; phone?: string }; shippingAddress?: { name?: string; address: { line1: string; line2?: string; postal_code: string; city: string; country: string } }; paymentFailed: (o?: object) => void }) => {
        walletDestUsed = walletDest();
        const a = ev.shippingAddress?.address;
        const delivery: Record<string, string> = a
          ? { type: "address", street: [a.line1, a.line2].filter(Boolean).join(", "), postcode: a.postal_code, town: a.city, country: a.country }
          : { type: walletDest(), pointId: pointRadio()?.value ?? "" };
        const contact = { name: ev.billingDetails?.name ?? ev.shippingAddress?.name ?? "", email: ev.billingDetails?.email ?? "", phone: ev.billingDetails?.phone ?? "" };
        const { data } = await postJSON<OrderResponse>("/api/orders", payload("wallet", { contact, delivery }));
        if (!data.ok || !data.clientSecret) {
          ev.paymentFailed({ reason: "fail" });
          await handleOrder(data, "wallet");
          return;
        }
        const r = await stripe.confirmPayment({ elements, clientSecret: data.clientSecret, confirmParams: { return_url: location.origin + data.statusUrl }, redirect: "if_required" });
        if (r.error) {
          ev.paymentFailed({ reason: "fail" });
          formError(r.error.message ?? S.errors.decline);
          return;
        }
        const { data: synced } = await postJSON<OrderResponse>(`/api/orders/${data.order!.ref}/sync`, { k: data.token, locale });
        await handleOrder({ ...synced, next: synced.order?.payState === "processing" ? "pending" : "done" }, "wallet");
      });
    }

    // Payment Element for cards
    let pe: any = null;
    mountPaymentElement = () => {
      if (pe) return;
      const host = $("[data-stripe-payment]", form);
      if (!host) return;
      pe = elements.create("payment", { layout: "tabs", wallets: { applePay: "never", googlePay: "never" }, fields: { billingDetails: { name: "never", email: "never", phone: "never" } } });
      pe.mount(host);
    };
    if (pay() === "card") mountPaymentElement();
    stripeCardPay = async () => {
      busy(true);
      try {
        const sub = await elements.submit();
        if (sub.error) return formError(sub.error.message ?? S.errors.card);
        const { data } = await postJSON<OrderResponse>("/api/orders", payload("card"));
        if (!data.ok || !data.clientSecret) {
          await handleOrder(data, "card");
          return;
        }
        const r = await stripe.confirmPayment({
          elements,
          clientSecret: data.clientSecret,
          confirmParams: { return_url: location.origin + data.statusUrl, payment_method_data: { billing_details: { name: val("name"), email: val("email"), phone: val("phone") } } },
          redirect: "if_required",
        });
        if (r.error) {
          timing("card", "declined", null);
          return formError(r.error.message ?? S.errors.decline);
        }
        const { data: synced } = await postJSON<OrderResponse>(`/api/orders/${data.order!.ref}/sync`, { k: data.token, locale });
        await handleOrder({ ...synced, next: synced.order?.payState === "processing" ? "pending" : "done" }, "card");
      } catch {
        formError(S.errors.network);
      } finally {
        busy(false);
      }
    };
  }

  /* ───────────── Initialise ───────────── */
  restoreForm();
  syncPanels();
  if (mode === "simulator") {
    const heroSlot = $("[data-express-hero]");
    if (heroSlot) heroSlot.append(expressButton("hero"));
    const formSlot = $("[data-express-slot]", form);
    if (formSlot) {
      formSlot.append(expressButton("form"));
      $("[data-express]", form)!.removeAttribute("hidden");
    }
    track("wallet_eligible");
    document.body.dataset.expressReadyMs = String(Math.round(performance.now() - perfMarks.navStart));
  }
}
