// Shared helpers for browser checks and the timing benchmark.
import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { chromium } from "playwright-core";

export const PW = "harness-preview";

export function chromePath() {
  const candidates = [
    process.env.CHROME_PATH,
    "/usr/bin/google-chrome",
    "/usr/bin/chromium",
    "/usr/bin/chromium-browser",
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
    "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
  ].filter(Boolean);
  const found = candidates.find((p) => existsSync(p));
  if (!found) throw new Error("Chrome not found. Set CHROME_PATH to a Chrome/Chromium executable.");
  return found;
}

export async function startServer(port, extraEnv = {}) {
  const proc = spawn(process.execPath, ["dist/server.js"], {
    env: { ...process.env, PORT: String(port), HOST: "127.0.0.1", PREVIEW_PASSWORD: PW, DATA_FILE: "memory", SESSION_SECRET: "h".repeat(40), STRIPE_SECRET_KEY: "", STRIPE_PUBLISHABLE_KEY: "", ...extraEnv },
    stdio: ["ignore", "pipe", "pipe"],
  });
  let log = "";
  proc.stdout.on("data", (d) => (log += d));
  proc.stderr.on("data", (d) => (log += d));
  const base = `http://127.0.0.1:${port}`;
  for (let i = 0; i < 50; i++) {
    try {
      const r = await fetch(`${base}/healthz`);
      if (r.ok) return { base, stop: () => proc.kill(), log: () => log };
    } catch {}
    await new Promise((r) => setTimeout(r, 100));
  }
  proc.kill();
  throw new Error("server did not start:\n" + log);
}

export async function launch() {
  return chromium.launch({ executablePath: chromePath(), args: ["--no-sandbox"] });
}

let storage = null;
/** Log in once per run (the gate is rate-limited) and reuse the session cookie. */
export async function sessionState(browser, base) {
  if (storage) return storage;
  const ctx = await browser.newContext();
  const r = await ctx.request.post(`${base}/preview/login`, { form: { password: PW, next: "/" }, maxRedirects: 0 });
  if (r.status() !== 303) throw new Error(`login failed: ${r.status()}`);
  storage = await ctx.storageState();
  await ctx.close();
  return storage;
}

export const mobile = { viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true, locale: "bg-BG" };
export const desktop = { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1, locale: "bg-BG" };

/** Lighthouse "slow 4G" profile + 4× CPU slowdown (mid-range phone). */
export async function throttle(page, { rttMs = 150, downKbps = 1638.4, upKbps = 750, cpu = 4 } = {}) {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Network.enable");
  await cdp.send("Network.emulateNetworkConditions", {
    offline: false,
    latency: rttMs,
    downloadThroughput: (downKbps * 1024) / 8,
    uploadThroughput: (upKbps * 1024) / 8,
  });
  await cdp.send("Emulation.setCPUThrottlingRate", { rate: cpu });
  return cdp;
}

export function stats(values) {
  const v = [...values].sort((a, b) => a - b);
  const q = (p) => {
    if (!v.length) return null;
    const i = (v.length - 1) * p;
    const lo = Math.floor(i);
    const hi = Math.ceil(i);
    return Math.round(v[lo] + (v[hi] - v[lo]) * (i - lo));
  };
  return { n: v.length, median: q(0.5), p75: q(0.75), min: v[0] ?? null, max: v[v.length - 1] ?? null };
}
