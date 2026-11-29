import type { Boot } from "../web/client-data.js";

export const $ = <T extends Element = HTMLElement>(sel: string, root: ParentNode = document) => root.querySelector<T>(sel);
export const $$ = <T extends Element = HTMLElement>(sel: string, root: ParentNode = document) => Array.from(root.querySelectorAll<T>(sel));

let bootCache: Boot | null = null;
export function getBoot(): Boot | null {
  if (bootCache) return bootCache;
  const el = document.getElementById("boot");
  if (!el?.textContent) return null;
  bootCache = JSON.parse(el.textContent) as Boot;
  return bootCache;
}

export const fmtMoney = (cents: number, intl: string) =>
  new Intl.NumberFormat(intl, { style: "currency", currency: "EUR" }).format(cents / 100);

export const tpl = (s: string, ...args: string[]) => args.reduce((acc, a, i) => acc.replace(`{${i}}`, a), s);

export const reducedMotion = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

export function consentState(): "granted" | "denied" | null {
  const m = document.cookie.match(/(?:^|;\s*)rmh_consent=(granted|denied)/);
  return (m?.[1] as "granted" | "denied") ?? null;
}

export function track(event: string) {
  if (consentState() !== "granted") return;
  void fetch("/api/metrics", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ event }), keepalive: true }).catch(() => {});
}

/** Polite announcement for screen readers. */
export function announce(msg: string) {
  let el = document.getElementById("sr-live");
  if (!el) {
    el = document.createElement("div");
    el.id = "sr-live";
    el.className = "sr-only";
    el.setAttribute("aria-live", "polite");
    document.body.append(el);
  }
  el.textContent = "";
  requestAnimationFrame(() => (el!.textContent = msg));
}

export async function postJSON<T = Record<string, unknown>>(url: string, body: unknown): Promise<{ status: number; data: T }> {
  const res = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body), credentials: "same-origin" });
  const data = (await res.json().catch(() => ({}))) as T;
  return { status: res.status, data };
}

/** Shared timeline for the ten-second measurement (navigation start = 0). */
export const perfMarks: { firstInteraction: number | null; orderButton: number | null } = (window as unknown as { __rmh?: typeof perfMarks }).__rmh ??
  ((window as unknown as { __rmh: typeof perfMarks }).__rmh = { firstInteraction: null, orderButton: null });

export function markOrderButton() {
  if (perfMarks.orderButton === null) perfMarks.orderButton = performance.now();
}

export const store = {
  get<T>(k: string): T | null {
    try {
      const v = sessionStorage.getItem(k);
      return v ? (JSON.parse(v) as T) : null;
    } catch {
      return null;
    }
  },
  set(k: string, v: unknown) {
    try {
      sessionStorage.setItem(k, JSON.stringify(v));
    } catch {
      /* storage can be unavailable (private mode, embedded views) */
    }
  },
  del(k: string) {
    try {
      sessionStorage.removeItem(k);
    } catch {
      /* ignore */
    }
  },
};

export function showFieldErrors(form: HTMLFormElement, fields: Record<string, string>, ids: Record<string, string>, title: string, summaryId: string) {
  $$(".field-error", form).forEach((el) => el.remove());
  $$("[aria-invalid]", form).forEach((el) => {
    el.removeAttribute("aria-invalid");
    const d = el.getAttribute("aria-describedby")?.split(" ").filter((x) => !x.endsWith("-err")).join(" ");
    d ? el.setAttribute("aria-describedby", d) : el.removeAttribute("aria-describedby");
  });
  const items: string[] = [];
  for (const [k, msg] of Object.entries(fields)) {
    const id = ids[k];
    const input = id ? document.getElementById(id) : null;
    if (!input) continue;
    const err = document.createElement("span");
    err.className = "field-error";
    err.id = `${id}-err`;
    err.textContent = msg;
    input.closest(".field")?.querySelector("label")?.after(err);
    input.setAttribute("aria-invalid", "true");
    input.setAttribute("aria-describedby", [input.getAttribute("aria-describedby"), err.id].filter(Boolean).join(" "));
    items.push(`<li><a href="#${id}">${msg}</a></li>`);
  }
  const summary = document.getElementById(summaryId);
  if (summary) {
    summary.innerHTML = `<p class="error-summary__title">${title}</p><ul>${items.join("")}</ul>`;
    summary.toggleAttribute("hidden", !items.length);
    if (items.length) summary.focus();
  }
}

