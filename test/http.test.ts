import assert from "node:assert/strict";
import { before, describe, it } from "node:test";
import { loadConfig } from "../src/config.js";
import { Shop } from "../src/domain/shop.js";
import { createApp } from "../src/server/app.js";
import { renderEmail } from "../src/web/emails.js";

const cfg = loadConfig({ PREVIEW_PASSWORD: "pw-test", SESSION_SECRET: "s".repeat(32), DATA_FILE: "memory" } as NodeJS.ProcessEnv);
const shop = new Shop({ renderEmail, simulatorSecret: cfg.simulatorSecret, schedule: (fn) => fn() });
const app = createApp({ cfg, shop, css: "" });
let cookie = "";

const get = (path: string) => app.request(path, { headers: { Cookie: cookie } });
const postJSON = (path: string, body: unknown, headers: Record<string, string> = {}) =>
  app.request(path, { method: "POST", headers: { Cookie: cookie, "Content-Type": "application/json", Host: "localhost", ...headers }, body: JSON.stringify(body) });
const postForm = (path: string, data: Record<string, string>) =>
  app.request(path, { method: "POST", headers: { Cookie: cookie, "Content-Type": "application/x-www-form-urlencoded" }, body: new URLSearchParams(data).toString() });

describe("preview access and indexing", () => {
  it("redirects to the gate without a session", async () => {
    const r = await app.request("/");
    assert.equal(r.status, 302);
    assert.match(r.headers.get("location") ?? "", /^\/preview\/login/);
    assert.equal(r.headers.get("x-robots-tag"), "noindex, nofollow, noarchive, nosnippet");
  });
  it("blocks crawling and has no sitemap", async () => {
    assert.equal(await (await app.request("/robots.txt")).text(), "User-agent: *\nDisallow: /\n");
    assert.equal((await app.request("/sitemap.xml")).status, 404);
  });
  it("rejects a wrong password and accepts the right one", async () => {
    const bad = await app.request("/preview/login", { method: "POST", body: new URLSearchParams({ password: "nope", next: "/" }), headers: { "Content-Type": "application/x-www-form-urlencoded" } });
    assert.match(bad.headers.get("location") ?? "", /e=1/);
    const ok = await app.request("/preview/login", { method: "POST", body: new URLSearchParams({ password: "pw-test", next: "/" }), headers: { "Content-Type": "application/x-www-form-urlencoded" } });
    assert.equal(ok.status, 303);
    cookie = (ok.headers.get("set-cookie") ?? "").split(";")[0]!;
    assert.match(cookie, /^rmh_preview=/);
  });
});

describe("pages", () => {
  before(async () => {
    if (!cookie) {
      const ok = await app.request("/preview/login", { method: "POST", body: new URLSearchParams({ password: "pw-test", next: "/" }), headers: { "Content-Type": "application/x-www-form-urlencoded" } });
      cookie = (ok.headers.get("set-cookie") ?? "").split(";")[0]!;
    }
  });
  it("Bulgarian product page: first-screen essentials and noindex", async () => {
    const r = await get("/");
    const h = await r.text();
    assert.equal(r.status, 200);
    for (const s of ['lang="bg"', "Real Mad Honey от Непал", "Поръчай сега", "За дистрибутори", "граянотоксини", "Тестова цена", "noindex", "Частен прототип. Поръчките са тестови."])
      assert.ok(h.includes(s), `missing ${s}`);
    assert.match(r.headers.get("content-security-policy") ?? "", /frame-ancestors 'none'/);
  });
  it("English parity on every page", async () => {
    for (const p of ["/en/", "/en/product-and-safety", "/en/batch-check", "/en/delivery-and-returns", "/en/distributors", "/en/checkout", "/en/withdrawal", "/en/seller", "/en/terms", "/en/privacy", "/en/accessibility"]) {
      const h = await (await get(p)).text();
      assert.ok(h.includes('lang="en"'), p);
      assert.ok(!/[А-Яа-я]{4,}/.test(h.replace(/<a[^>]*lang="bg"[^>]*>.*?<\/a>/g, "").replace(/<span class="sr-only">[^<]*<\/span>/g, "")), `Cyrillic text left on ${p}`);
    }
  });
  it("batch lookup: found, held, unknown", async () => {
    assert.match(await (await get("/proverka-na-partida?lot=demo%20np%20050")).text(), /Документите са проверени/);
    assert.match(await (await get("/en/batch-check?lot=DEMO-NP-047")).text(), /Batch on hold/);
    assert.match(await (await get("/en/batch-check?lot=XYZ")).text(), /couldn&#39;t find a report/);
  });
});

describe("ordering", () => {
  it("JSON API: express wallet (simulator) creates exactly one paid order", async () => {
    const body = {
      attemptId: "att_http_wallet_1",
      expectedTotalCents: 3900,
      delivery: { type: "address", street: "ул. Тестова 1", postcode: "1000", town: "София", country: "BG" },
      contact: { name: "Иван Петров", phone: "+359 2 000 0000", email: "ivan.petrov@example.test" },
      payment: "wallet",
      locale: "bg",
      sim: { outcome: "succeed" },
    };
    const r1 = await (await postJSON("/api/orders", body)).json();
    const r2 = await (await postJSON("/api/orders", body)).json();
    assert.equal(r1.ok, true);
    assert.equal(r1.order.payState, "paid");
    assert.equal(r2.order.ref, r1.order.ref);
    assert.ok(!JSON.stringify(r1.order).includes("ivan"), "public order payload must not carry personal data");
    const status = await get(r1.statusUrl);
    assert.equal(status.status, 200);
    assert.equal(status.headers.get("referrer-policy"), "no-referrer");
    assert.equal((await get(r1.statusUrl.replace(/k=[^&]+/, "k=wrong"))).status, 404);
  });
  it("refuses cross-origin POSTs", async () => {
    const r = await postJSON("/api/orders", {}, { Origin: "https://evil.example" });
    assert.equal(r.status, 403);
  });
  it("no-JavaScript checkout: errors re-render, COD redirects to the receipt", async () => {
    const bad = await postForm("/poruchka", { attemptId: "att_nojs_1_xxxx", destType: "address", payment: "cod", expectedTotal: "4020" });
    assert.equal(bad.status, 422);
    assert.match(await bad.text(), /Поправете следните полета/);
    const ok = await postForm("/poruchka", {
      attemptId: "att_nojs_2_xxxx",
      destType: "office",
      place: "Пловдив",
      pointId: "OF-021",
      payment: "cod",
      name: "Мария Георгиева",
      phone: "0888123456",
      email: "maria@example.test",
      expectedTotal: String(3500 + 350 + 120),
      action: "place",
    });
    assert.equal(ok.status, 303);
    const receipt = await (await get(ok.headers.get("location")!)).text();
    assert.match(receipt, /Плащане при доставка/);
  });
  it("withdrawal: review step then a durable acknowledgement", async () => {
    const review = await postForm("/en/withdrawal", { name: "Ivan Petrov", orderRef: "T-0000-0000", contact: "ivan@example.test", step: "review" });
    assert.match(await review.text(), /Confirm withdrawal/);
    const done = await postForm("/en/withdrawal", { name: "Ivan Petrov", orderRef: "T-0000-0000", contact: "ivan@example.test", step: "confirm" });
    const h = await done.text();
    assert.match(h, /Your withdrawal request has been received/);
    assert.match(h, /W-[0-9A-Z]{4}-[0-9A-Z]{4}/);
  });
  it("distributor enquiry is stored only in the test inbox", async () => {
    const r = await (await postJSON("/api/enquiries", { company: "Shop Ltd", replyChannel: "email", replyDetail: "shop@example.test", locale: "en" })).json();
    assert.equal(r.ok, true);
    assert.equal(shop.db.enquiries[0]?.status, "test_inbox");
    assert.equal(shop.db.outbox.every((m) => m.sent === false), true);
  });
  it("analytics are ignored without consent", async () => {
    await postJSON("/api/metrics", { event: "order_start" });
    assert.equal(shop.db.metrics.counts.order_start, undefined);
  });
});
