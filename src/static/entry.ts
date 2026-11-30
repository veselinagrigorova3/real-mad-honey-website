/**
 * Offline single-file preview.
 *
 * Runs the real server app (routes, pages, order logic, simulator) inside the browser:
 * page links, form posts and /api/ calls are routed to an in-memory instance, so the
 * whole storefront can be opened from one HTML file with no install and no network.
 * Data lives only in this browser tab and is gone on reload. Simulator payments only.
 */
import { initCheckout } from "../client/checkout-init.js";
import { initMain } from "../client/main-init.js";
import { resetPerf } from "../client/shared.js";
import type { AppConfig } from "../config.js";
import { Shop } from "../domain/shop.js";
import { createApp } from "../server/app.js";
import { renderEmail } from "../web/emails.js";

const simulatorSecret = Array.from(crypto.getRandomValues(new Uint8Array(24)), (b) => b.toString(16).padStart(2, "0")).join("");
const cfg: AppConfig = {
  port: 0,
  host: "offline",
  baseUrl: "http://offline.preview",
  previewPassword: "",
  previewPasswordGenerated: false,
  sessionSecret: simulatorSecret,
  dataFile: null,
  paymentMode: "simulator",
  stripe: null,
  simulatorSecret,
  opsEnabled: true,
};
const shop = new Shop({ renderEmail, simulatorSecret });
const app = createApp({ cfg, shop, css: "", gate: false, compression: false });

/* /api/ calls from the page scripts go to the in-browser app */
const realFetch = window.fetch.bind(window);
window.fetch = async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
  const raw = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
  if (raw.startsWith("/api/")) return app.request(raw, init);
  return realFetch(input, init);
};

let ctrl: AbortController | null = null;
let current = "/";

async function show(res: Response, hash?: string) {
  let r = res;
  for (let i = 0; i < 5 && r.status >= 300 && r.status < 400; i++) {
    const loc = r.headers.get("location") ?? "/";
    current = loc.split("#")[0]!;
    hash = loc.split("#")[1] ?? hash;
    r = await app.request(current);
  }
  const doc = new DOMParser().parseFromString(await r.text(), "text/html");
  ctrl?.abort();
  ctrl = new AbortController();
  document.title = doc.title;
  document.documentElement.lang = doc.documentElement.lang;
  for (const a of Array.from(document.body.attributes)) document.body.removeAttribute(a.name);
  for (const a of Array.from(doc.body.attributes)) document.body.setAttribute(a.name, a.value);
  document.body.innerHTML = doc.body.innerHTML;
  resetPerf(performance.now());
  initMain(ctrl.signal);
  initCheckout();
  const target = hash ? document.getElementById(hash) : null;
  if (target) target.scrollIntoView();
  else scrollTo(0, 0);
  document.getElementById("main")?.focus({ preventScroll: true });
}

async function go(href: string, push = true) {
  const [path, hash] = href.split("#");
  const p = path || current;
  current = p.split("#")[0]!;
  if (push) history.pushState({ href }, "");
  await show(await app.request(p), hash);
}

/* Same-site links render in place (after page scripts had their chance to handle the click) */
document.addEventListener("click", (e) => {
  if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
  const a = (e.target as Element).closest("a");
  const href = a?.getAttribute("href");
  if (!a || !href || href.startsWith("#") || /^[a-z][a-z0-9+.-]*:/i.test(href) || a.target === "_blank") return;
  e.preventDefault();
  void go(href);
});

/* Plain forms (withdrawal, no-JS fallbacks, ops console) post to the in-browser app */
document.addEventListener("submit", (e) => {
  if (e.defaultPrevented) return;
  const form = e.target as HTMLFormElement;
  const method = (form.getAttribute("method") ?? "get").toLowerCase();
  if (method === "dialog") return;
  e.preventDefault();
  const submitter = (e as SubmitEvent).submitter as HTMLButtonElement | null;
  const fd = new FormData(form);
  if (submitter?.name) fd.append(submitter.name, submitter.value);
  const params = new URLSearchParams();
  fd.forEach((v, k) => typeof v === "string" && params.append(k, v));
  const action = form.getAttribute("action") || current;
  const [path, hash] = action.split("#");
  if (method === "get") {
    void go(`${path}?${params}${hash ? `#${hash}` : ""}`);
    return;
  }
  history.pushState({ href: action }, "");
  void (async () =>
    show(await app.request(path!, { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: params.toString() }), hash))();
});

addEventListener("popstate", (e) => {
  const href = (e.state as { href?: string } | null)?.href;
  if (href) void go(href, false);
});

history.replaceState({ href: "/" }, "");
void go("/", false);
