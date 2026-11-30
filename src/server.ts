/**
 * Entry point: `npm run dev` (watch) or `npm run build && npm start`.
 */
import { serve } from "@hono/node-server";
import { serveStatic } from "@hono/node-server/serve-static";
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { ConfigError, loadConfig } from "./config.js";
import { freshDB, Shop } from "./domain/shop.js";
import type { DB } from "./domain/types.js";
import { createApp } from "./server/app.js";
import { setAssets } from "./web/assets.js";
import { renderEmail } from "./web/emails.js";

function loadEnvFile() {
  if (!existsSync(".env")) return;
  for (const line of readFileSync(".env", "utf8").split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (m && process.env[m[1]!] === undefined) process.env[m[1]!] = m[2]!.replace(/^["']|["']$/g, "");
  }
}

function main() {
  loadEnvFile();
  let cfg;
  try {
    cfg = loadConfig();
  } catch (e) {
    if (e instanceof ConfigError) {
      console.error(`\n✖ ${e.message}\n`);
      process.exit(1);
    }
    throw e;
  }

  const buildDir = "public/build";
  if (!existsSync(`${buildDir}/manifest.json`) || !existsSync(`${buildDir}/styles.css`)) {
    console.error("✖ Client assets missing. Run `npm run build` (or `npm run dev`).");
    process.exit(1);
  }
  setAssets(JSON.parse(readFileSync(`${buildDir}/manifest.json`, "utf8")));
  const css = readFileSync(`${buildDir}/styles.css`, "utf8");

  // Preview persistence: a JSON file with atomic, debounced writes. Swap for a database before any launch.
  let db: DB | undefined;
  if (cfg.dataFile && existsSync(cfg.dataFile)) {
    try {
      db = { ...freshDB(), ...JSON.parse(readFileSync(cfg.dataFile, "utf8")) } as DB;
    } catch {
      console.warn("! Could not read preview data; starting fresh.");
    }
  }
  let timer: NodeJS.Timeout | null = null;
  const persist = (d: DB) => {
    if (!cfg.dataFile) return;
    if (timer) clearTimeout(timer);
    timer = setTimeout(() => {
      mkdirSync(dirname(cfg.dataFile!), { recursive: true });
      const tmp = `${cfg.dataFile}.tmp`;
      writeFileSync(tmp, JSON.stringify(d));
      renameSync(tmp, cfg.dataFile!);
    }, 150);
  };

  const shop = new Shop({ db, onChange: persist, renderEmail, simulatorSecret: cfg.simulatorSecret });
  setInterval(() => shop.sweep(), 30_000).unref();

  const immutable = "public, max-age=31536000, immutable";
  const app = createApp({
    cfg,
    shop,
    css,
    registerStatic: (a) => {
      a.use("/fonts/*", serveStatic({ root: "./public", onFound: (_p, c) => c.header("Cache-Control", immutable) }));
      a.use("/build/*", serveStatic({ root: "./public", onFound: (_p, c) => c.header("Cache-Control", immutable) }));
      a.get("/favicon.svg", serveStatic({ path: "./public/favicon.svg", onFound: (_p, c) => c.header("Cache-Control", "public, max-age=86400") }));
    },
  });
  serve({ fetch: app.fetch, port: cfg.port, hostname: cfg.host }, (info) => {
    console.log(`\nReal Mad Honey — private preview`);
    console.log(`  URL:       http://${info.address === "::" ? "localhost" : info.address}:${info.port}/`);
    console.log(`  Payments:  ${cfg.paymentMode === "stripe_test" ? "Stripe TEST mode" : "built-in simulator (no Stripe keys set)"}`);
    console.log(`  Password:  ${cfg.previewPasswordGenerated ? `${cfg.previewPassword}  (generated — set PREVIEW_PASSWORD to fix it)` : "from PREVIEW_PASSWORD"}`);
    console.log(`  Ops:       /preview/ops${cfg.opsEnabled ? "" : " (disabled)"}`);
    console.log(`  Data:      ${cfg.dataFile ?? "in memory"}\n`);
  });
}

main();
