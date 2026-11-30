/**
 * Runs on every page. Small on purpose: sticky order bar, consent, analytics (only after
 * consent), batch lookup, distributor form, copy buttons and the optional light motion.
 */
import { $, $$, announce, consentState, getBoot, markOrderButton, perfMarks, postJSON, reducedMotion, showFieldErrors, store, track, writeConsent } from "./shared.js";

/** Set up page behaviour. `signal` removes document-level listeners when the offline preview swaps pages. */
export function initMain(signal?: AbortSignal) {
  const boot = getBoot();
  const page = document.body.dataset.page;
  const locale = document.body.dataset.locale ?? "bg";

  /* First interaction (for the timing breakdown) */
  const firstInteraction = () => {
    if (perfMarks.firstInteraction === null) perfMarks.firstInteraction = performance.now();
  };
  addEventListener("pointerdown", firstInteraction, { once: true, capture: true, signal });
  addEventListener("keydown", firstInteraction, { once: true, capture: true, signal });

  /* ───────────────────────── Consent ───────────────────────── */
  const consent = $("#consent");
  function setConsent(v: "granted" | "denied") {
    writeConsent(v);
    consent?.setAttribute("hidden", "");
    if (boot) announce(boot.s.consent.saved);
    updateSticky();
    if (v === "granted" && page === "home") track("landing_view");
  }
  // On the product page the prompt waits until the visitor scrolls past the first screen,
  // so it never covers the order button. No analytics run until a choice is made.
  if (consent && consentState() === null) {
    if (page === "home") {
      const show = () => {
        if (scrollY > innerHeight * 0.6) {
          consent.removeAttribute("hidden");
          removeEventListener("scroll", show);
          updateSticky();
        }
      };
      addEventListener("scroll", show, { passive: true, signal });
    } else consent.removeAttribute("hidden");
  }
  $$("[data-consent]").forEach((b) => b.addEventListener("click", () => setConsent(b.dataset.consent as "granted" | "denied")));
  $$("[data-consent-open]").forEach((b) =>
    b.addEventListener("click", () => {
      consent?.removeAttribute("hidden");
      $<HTMLButtonElement>("[data-consent='denied']", consent!)?.focus();
    }),
  );
  if (page === "home") track("landing_view");
  document.addEventListener(
    "click",
    (e) => {
      const el = (e.target as Element).closest<HTMLElement>("[data-track]");
      if (el) track(el.dataset.track!);
    },
    { signal },
  );

  /* ───────────────────────── Order CTA and sticky bar ───────────────────────── */
  const order = $("#order");
  const sticky = $("#sticky");
  const heroCta = $("#hero-cta");
  let heroVisible = true;
  let orderVisible = false;

  function goToOrder(e: Event) {
    if (!order) return;
    e.preventDefault();
    markOrderButton();
    track("order_start");
    order.scrollIntoView({ behavior: reducedMotion() ? "auto" : "smooth", block: "start" });
    const h = $<HTMLElement>("#order-h");
    h?.focus({ preventScroll: true });
    history.replaceState(null, "", "#order");
  }
  $$("[data-order-cta]").forEach((a) => a.addEventListener("click", goToOrder));

  function typingFocus() {
    const a = document.activeElement;
    return !!a && (a.tagName === "INPUT" || a.tagName === "TEXTAREA" || a.tagName === "SELECT") && (a as HTMLInputElement).type !== "radio";
  }
  function updateSticky() {
    if (!sticky) return;
    const consentOpen = consent && !consent.hasAttribute("hidden");
    const dialogOpen = !!document.querySelector("dialog[open]");
    const done = !!$("[data-order-result]:not([hidden])");
    const on = !heroVisible && !orderVisible && !typingFocus() && !consentOpen && !dialogOpen && !done;
    sticky.classList.toggle("is-on", on);
    sticky.setAttribute("aria-hidden", on ? "false" : "true");
    $("a", sticky)?.setAttribute("tabindex", on ? "0" : "-1");
  }
  if (sticky && "IntersectionObserver" in window) {
    const ios: IntersectionObserver[] = [];
    if (heroCta) ios.push(new IntersectionObserver(([e]) => ((heroVisible = !!e?.isIntersecting), updateSticky())));
    if (heroCta) ios[ios.length - 1]!.observe(heroCta);
    if (order) {
      const io = new IntersectionObserver(([e]) => ((orderVisible = !!e?.isIntersecting), updateSticky()), { rootMargin: "0px 0px -35% 0px" });
      io.observe(order);
      ios.push(io);
    }
    signal?.addEventListener("abort", () => ios.forEach((io) => io.disconnect()));
    document.addEventListener("focusin", updateSticky, { signal });
    document.addEventListener("focusout", () => setTimeout(updateSticky, 50), { signal });
    addEventListener("rmh:dialog", updateSticky, { signal });
  }

  /* ───────────────────────── Language switch keeps place ───────────────────────── */
  $$<HTMLAnchorElement>("[data-lang-switch]").forEach((a) =>
    a.addEventListener("click", () => {
      if (location.hash) a.href = a.href.split("#")[0] + location.hash;
      if (page === "batch" && location.search) a.href = a.href.split("?")[0] + location.search;
    }),
  );

  /* ───────────────────────── Restore an order in progress ───────────────────────── */
  const pending = store.get<{ ref: string; statusUrl: string; payState: string }>("rmh_order");
  const restore = $("[data-restore]");
  if (pending && restore && boot && ["processing", "requires_action", "requires_payment"].includes(pending.payState)) {
    restore.innerHTML = `<p class="notice notice--warn" role="status">${boot.s.order.restore.replace("{0}", pending.ref)} <a href="${pending.statusUrl}">${boot.s.order.restoreLink}</a></p>`;
    restore.removeAttribute("hidden");
  }

  /* ───────────────────────── Light motion (optional, user-triggered) ───────────────────────── */
  const fig = $("[data-light]");
  const lightBtn = $<HTMLButtonElement>("[data-light-toggle]");
  if (fig && lightBtn) {
    const rect = $("svg .jar__sweep rect", fig);
    const label = $("span", lightBtn)!;
    const setBtn = (playing: boolean) => {
      lightBtn.setAttribute("aria-pressed", String(playing));
      label.textContent = playing ? lightBtn.dataset.pause! : lightBtn.dataset.play!;
    };
    lightBtn.addEventListener("click", () => {
      if (reducedMotion()) return;
      if (fig.classList.contains("is-lit") && !fig.classList.contains("is-paused")) {
        fig.classList.add("is-paused");
        setBtn(false);
        return;
      }
      if (fig.classList.contains("is-paused")) {
        fig.classList.remove("is-paused");
        setBtn(true);
        return;
      }
      fig.classList.add("is-lit");
      setBtn(true);
    });
    rect?.addEventListener("animationend", () => {
      fig.classList.remove("is-lit", "is-paused");
      setBtn(false);
    });
  }

  /* ───────────────────────── Distributor contact (preview) ───────────────────────── */
  $$<HTMLAnchorElement>("[data-preview-contact]").forEach((a) =>
    a.addEventListener("click", (e) => {
      e.preventDefault();
      const note = $<HTMLElement>("#trade-preview");
      if (note) {
        note.focus();
        announce(note.textContent ?? "");
      }
    }),
  );
  $$<HTMLButtonElement>("[data-copy]").forEach((b) =>
    b.addEventListener("click", async () => {
      try {
        await navigator.clipboard.writeText(b.dataset.copy!);
        const old = b.textContent;
        b.textContent = b.dataset.copied!;
        announce(b.dataset.copied!);
        setTimeout(() => (b.textContent = old), 1800);
      } catch {
        /* clipboard unavailable: the number stays visible to copy manually */
      }
    }),
  );

  /* ───────────────────────── Batch lookup ───────────────────────── */
  $$<HTMLFormElement>("[data-batch-form]").forEach((form) => {
    form.addEventListener("submit", async (e) => {
      e.preventDefault();
      const input = $<HTMLInputElement>("input[name=lot]", form)!;
      const result = form.parentElement?.querySelector<HTMLElement>("[data-batch-result]");
      if (!result) return form.submit();
      try {
        const res = await fetch(`/api/batch?locale=${locale}&lot=${encodeURIComponent(input.value)}`, { credentials: "same-origin" });
        const data = (await res.json()) as { found: boolean; code: string; html: string };
        result.outerHTML = data.html;
        if (data.code) input.value = data.code;
        if (page === "batch") history.replaceState(null, "", `?lot=${encodeURIComponent(data.code)}`);
      } catch {
        form.submit();
      }
    });
  });

  /* ───────────────────────── Distributor enquiry ───────────────────────── */
  const enquiry = $<HTMLFormElement>("[data-enquiry-form]");
  if (enquiry && boot) {
    const detail = $<HTMLInputElement>("#q-detail", enquiry)!;
    const detailLabel = $<HTMLLabelElement>("label[for=q-detail]", enquiry)!;
    $$<HTMLInputElement>("[data-reply-radio]", enquiry).forEach((r) =>
      r.addEventListener("change", () => {
        const phone = r.value === "phone" && r.checked;
        detail.type = phone ? "tel" : "email";
        detail.autocomplete = phone ? "tel" : "email";
        detailLabel.textContent = phone ? boot.s.trade.replyDetailPhone : boot.s.trade.replyDetailEmail;
      }),
    );
    enquiry.addEventListener("submit", async (e) => {
      e.preventDefault();
      const fd = new FormData(enquiry);
      const body = Object.fromEntries(fd.entries());
      try {
        const { status, data } = await postJSON<{ ok: boolean; fields?: Record<string, string> }>("/api/enquiries", { ...body, locale });
        if (data.ok) {
          const done = document.createElement("div");
          done.className = "notice notice--ok reveal";
          done.setAttribute("role", "status");
          done.tabIndex = -1;
          done.innerHTML = `<p><strong>${boot.s.trade.done}</strong></p><p>${boot.s.trade.doneNext}</p>`;
          enquiry.replaceWith(done);
          done.focus();
          return;
        }
        if (status === 422 && data.fields) showFieldErrors(enquiry, data.fields, { company: "q-company", replyDetail: "q-detail" }, boot.s.order.errorSummary, "enquiry-errors");
      } catch {
        enquiry.submit();
      }
    });
  }

  /* ───────────────────────── Print ───────────────────────── */
  $$("[data-print]").forEach((b) => b.addEventListener("click", () => print()));
}
