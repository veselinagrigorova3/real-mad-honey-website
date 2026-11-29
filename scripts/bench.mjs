// Checkout timing benchmark (brief §4 "Testing protocol").
//   npm run bench            → 10 runs per main scenario (RUNS=20 npm run bench for more)
//
// Measures, inside the page, the time from navigation start to the visible confirmation of
// a server-accepted order with a reference (document.body.dataset.confirmedMs is written by
// the checkout script after two animation frames). Network: Lighthouse "slow 4G"
// (150 ms RTT, 1.6 Mbit/s down, 750 kbit/s up). CPU: 4× slowdown (mid-range phone).
//
// IMPORTANT: these are scripted runs with no human reading, tapping or biometric time and
// a SIMULATED wallet. They show what the software contributes; they are not a claim that a
// real shopper completes in this time. Real-device Apple Pay / Google Pay runs are required.
import { mkdirSync, writeFileSync } from "node:fs";
import { desktop, launch, mobile, sessionState, startServer, stats, throttle } from "./lib/harness.mjs";

const RUNS = Number(process.env.RUNS ?? 10);
const srv = await startServer(3300);
const base = srv.base;
const browser = await launch();
const storage = await sessionState(browser, base);
const cookies = [...storage.cookies, { name: "rmh_consent", value: "denied", domain: "127.0.0.1", path: "/", expires: -1, httpOnly: false, secure: false, sameSite: "Lax" }];

async function vitals(p) {
  return p.evaluate(
    () =>
      new Promise((resolve) => {
        let lcp = 0;
        let cls = 0;
        new PerformanceObserver((l) => l.getEntries().forEach((e) => (lcp = Math.max(lcp, e.startTime)))).observe({ type: "largest-contentful-paint", buffered: true });
        new PerformanceObserver((l) => l.getEntries().forEach((e) => !e.hadRecentInput && (cls += e.value))).observe({ type: "layout-shift", buffered: true });
        const fcp = performance.getEntriesByName("first-contentful-paint")[0]?.startTime ?? null;
        setTimeout(() => resolve({ lcp: Math.round(lcp), cls: Number(cls.toFixed(4)), fcp: fcp && Math.round(fcp) }), 50);
      }),
  );
}

const confirmed = (p) => p.waitForFunction(() => document.body.dataset.confirmedMs, null, { timeout: 60000 }).then(() => p.evaluate(() => Number(document.body.dataset.confirmedMs)));

const scenarios = {
  /** Eligible express shopper: first visit, wallet ready, address from wallet. */
  async "express · cold · slow 4G + 4× CPU"(ctx) {
    const p = await ctx.newPage();
    await throttle(p);
    await p.goto(base + "/", { waitUntil: "commit" });
    await p.locator("[data-express-hero] .express-btn").click();
    await p.locator("dialog.sheet[open] [data-confirm]").click();
    const ms = await confirmed(p);
    return { ms, ...(await vitals(p)), expressReady: Number(await p.evaluate(() => document.body.dataset.expressReadyMs)) };
  },
  /** Returning shopper: same browser, cached fonts and scripts. */
  async "express · warm · slow 4G + 4× CPU"(ctx) {
    const warm = await ctx.newPage();
    await warm.goto(base + "/", { waitUntil: "networkidle" });
    await warm.close();
    const p = await ctx.newPage();
    await throttle(p);
    await p.goto(base + "/", { waitUntil: "commit" });
    await p.locator("[data-express-hero] .express-btn").click();
    await p.locator("dialog.sheet[open] [data-confirm]").click();
    const ms = await confirmed(p);
    return { ms, ...(await vitals(p)) };
  },
  /** Reference: same express path without throttling. */
  async "express · cold · unthrottled"(ctx) {
    const p = await ctx.newPage();
    await p.goto(base + "/", { waitUntil: "commit" });
    await p.locator("[data-express-hero] .express-btn").click();
    await p.locator("dialog.sheet[open] [data-confirm]").click();
    return { ms: await confirmed(p), ...(await vitals(p)) };
  },
  /** First-time buyer without a wallet: guest form + card (scripted fill = no typing time). */
  async "card form · cold · slow 4G + 4× CPU"(ctx) {
    const p = await ctx.newPage();
    await throttle(p);
    await p.goto(base + "/", { waitUntil: "commit" });
    await p.locator("#hero-cta").click();
    await p.fill("#f-street", "ул. Тестова 1");
    await p.fill("#f-postcode", "1000");
    await p.fill("#f-town", "София");
    await p.fill("#f-name", "Иван Петров");
    await p.fill("#f-phone", "0888123456");
    await p.fill("#f-email", "ivan@example.test");
    await p.fill("#f-card-number", "4242 4242 4242 4242");
    await p.fill("#f-card-expiry", "12/30");
    await p.fill("#f-card-cvc", "123");
    await p.locator("[data-submit]").click();
    return { ms: await confirmed(p) };
  },
  /** Pickup + cash on delivery: town search, point list, COD. */
  async "office + COD · cold · slow 4G + 4× CPU"(ctx) {
    const p = await ctx.newPage();
    await throttle(p);
    await p.goto(base + "/", { waitUntil: "commit" });
    await p.locator("#hero-cta").click();
    await p.locator("input[name=destType][value=office]").check();
    await p.fill("#f-place", "Пловдив");
    await p.locator("input[name=pointId]").first().check();
    await p.locator("input[name=payment][value=cod]").check();
    await p.fill("#f-name", "Мария Георгиева");
    await p.fill("#f-phone", "0888123456");
    await p.fill("#f-email", "maria@example.test");
    await p.locator("[data-submit]").click();
    return { ms: await confirmed(p) };
  },
  /** Decline, then retry with a good card (whole experience timed). */
  async "card declined → retry · cold · slow 4G + 4× CPU"(ctx) {
    const p = await ctx.newPage();
    await throttle(p);
    await p.goto(base + "/", { waitUntil: "commit" });
    await p.locator("#hero-cta").click();
    for (const [s, v] of [["#f-street", "ул. Тестова 1"], ["#f-postcode", "1000"], ["#f-town", "София"], ["#f-name", "Иван Петров"], ["#f-phone", "0888123456"], ["#f-email", "ivan@example.test"], ["#f-card-number", "4000 0000 0000 0002"], ["#f-card-expiry", "12/30"], ["#f-card-cvc", "123"]]) await p.fill(s, v);
    await p.locator("[data-submit]").click();
    await p.waitForFunction(() => !document.querySelector("#error-summary")?.hidden);
    await p.fill("#f-card-number", "4242 4242 4242 4242");
    await p.locator("[data-submit]").click();
    return { ms: await confirmed(p) };
  },
  /** Card that needs bank confirmation (simulated 3-D Secure). */
  async "card + bank challenge · cold · slow 4G + 4× CPU"(ctx) {
    const p = await ctx.newPage();
    await throttle(p);
    await p.goto(base + "/", { waitUntil: "commit" });
    await p.locator("#hero-cta").click();
    for (const [s, v] of [["#f-street", "ул. Тестова 1"], ["#f-postcode", "1000"], ["#f-town", "София"], ["#f-name", "Иван Петров"], ["#f-phone", "0888123456"], ["#f-email", "ivan@example.test"], ["#f-card-number", "4000 0027 6000 3184"], ["#f-card-expiry", "12/30"], ["#f-card-cvc", "123"]]) await p.fill(s, v);
    await p.locator("[data-submit]").click();
    await p.locator("dialog.sheet[open] [data-ok]").click();
    return { ms: await confirmed(p) };
  },
};

const out = {};
const t0 = Date.now();
for (const [name, fn] of Object.entries(scenarios)) {
  const runs = name.includes("declined") || name.includes("challenge") ? Math.max(5, Math.round(RUNS / 2)) : RUNS;
  const rows = [];
  let failures = 0;
  for (let i = 0; i < runs; i++) {
    const ctx = await browser.newContext({ ...mobile, storageState: { cookies, origins: [] } });
    // Each run starts from the seed stock (27 sellable demo jars would otherwise run out).
    await ctx.request.post(`${base}/preview/ops`, { form: { op: "reset" }, maxRedirects: 0 });
    try {
      const r = await fn(ctx);
      rows.push(r);
      console.log(`  ${name} run ${i + 1}/${runs}: ${r.ms} ms`);
    } catch (e) {
      failures++;
      console.log(`  run ${i + 1} failed: ${String(e).split("\n")[0]}`);
    }
    await ctx.close();
  }
  const s = stats(rows.map((r) => r.ms));
  out[name] = {
    ...s,
    failures,
    lcp: rows[0]?.lcp !== undefined ? stats(rows.map((r) => r.lcp)) : null,
    cls: rows[0]?.cls !== undefined ? Math.max(...rows.map((r) => r.cls)) : null,
    fcp: rows[0]?.fcp !== undefined ? stats(rows.map((r) => r.fcp)) : null,
    expressReady: rows[0]?.expressReady ? stats(rows.map((r) => r.expressReady)) : null,
    raw: rows.map((r) => r.ms),
  };
  console.log(`${name}: median ${s.median} ms · p75 ${s.p75} · range ${s.min}–${s.max} · n=${s.n}${failures ? ` · ${failures} failed` : ""}`);
}
await browser.close();
srv.stop();

const fmt = (ms) => (ms === null || ms === undefined ? "—" : `${(ms / 1000).toFixed(2)} s`);
mkdirSync("bench-results", { recursive: true });
const meta = {
  date: new Date().toISOString(),
  node: process.version,
  chrome: "headless Chrome via playwright-core",
  viewport: "390×844 @3x, touch, isMobile",
  network: "Lighthouse slow 4G: 150 ms RTT, 1.6 Mbit/s down, 750 kbit/s up (unless 'unthrottled')",
  cpu: "4× slowdown (unless 'unthrottled')",
  payments: "built-in simulator (no Stripe keys)",
  analytics: "declined (consent cookie = denied)",
  server: "local, same machine (no real network distance to the server)",
};
writeFileSync("bench-results/latest.json", JSON.stringify({ meta, results: out }, null, 2));
const md = [
  "# Checkout timing benchmark",
  "",
  "Time from **navigation start** on the product page to **visible confirmation of a server-accepted order with a reference**, measured inside the page.",
  "",
  ...Object.entries(meta).map(([k, v]) => `- **${k}**: ${v}`),
  `- **duration**: ${Math.round((Date.now() - t0) / 1000)} s`,
  "",
  "| Scenario | n | Median | p75 | Min | Max | Failed |",
  "|---|---:|---:|---:|---:|---:|---:|",
  ...Object.entries(out).map(([k, r]) => `| ${k} | ${r.n} | ${fmt(r.median)} | ${fmt(r.p75)} | ${fmt(r.min)} | ${fmt(r.max)} | ${r.failures} |`),
  "",
  "## Page-load vitals (express scenarios)",
  "",
  "| Scenario | LCP median | LCP p75 | FCP median | Max CLS | Wallet button ready (median) |",
  "|---|---:|---:|---:|---:|---:|",
  ...Object.entries(out)
    .filter(([, r]) => r.lcp)
    .map(([k, r]) => `| ${k} | ${fmt(r.lcp?.median)} | ${fmt(r.lcp?.p75)} | ${fmt(r.fcp?.median)} | ${r.cls ?? "—"} | ${fmt(r.expressReady?.median)} |`),
  "",
  "## How to read this",
  "",
  "- These runs are **scripted**: clicks happen as soon as elements are ready and forms are filled instantly. They measure what the software and network contribute, not a person's reading, typing or Face ID time.",
  "- The wallet is the **built-in simulator**. Real Apple Pay (iOS Safari) and Google Pay (Android Chrome) sheets, issuer challenges and Stripe test-mode latency are **not** included. The brief's ≤10 s target must be confirmed with at least ten runs per platform on real devices with eligible test wallets.",
  "- INP needs real interaction data and is not reported here. Lab LCP/CLS come from the same throttled runs.",
  "- Failures are counted, never dropped.",
].join("\n");
writeFileSync("docs/timings.md", md + "\n");
console.log("→ docs/timings.md, bench-results/latest.json");
