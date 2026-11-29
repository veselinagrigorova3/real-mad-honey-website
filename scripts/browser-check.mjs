// End-to-end checks in a real Chrome: journeys, accessibility (axe), reflow, zoom,
// reduced motion and no-JavaScript. Writes docs/browser-check.md and screenshots.
//   npm run test:browser
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { desktop, launch, mobile, sessionState, startServer } from "./lib/harness.mjs";

const SHOTS = "docs/screenshots";
mkdirSync(SHOTS, { recursive: true });
const axeSource = readFileSync("node_modules/axe-core/axe.min.js", "utf8");
const results = [];
const check = (name, ok, detail = "") => {
  results.push({ name, ok: !!ok, detail });
  console.log(`${ok ? "✔" : "✖"} ${name}${detail ? ` — ${detail}` : ""}`);
};

const srv = await startServer(3200);
const base = srv.base;
const browser = await launch();

async function page(opts = mobile, ctxExtra = {}) {
  const ctx = await browser.newContext({ ...opts, ...ctxExtra, storageState: await sessionState(browser, base) });
  const p = await ctx.newPage();
  p.errors = [];
  p.on("pageerror", (e) => p.errors.push(e.message));
  p.on("console", (m) => m.type() === "error" && p.errors.push(m.text()));
  return p;
}

async function fillAddressContact(p) {
  await p.fill("#f-street", "ул. Тестова 1");
  await p.fill("#f-postcode", "1000");
  await p.fill("#f-town", "София");
  await p.fill("#f-name", "Иван Петров");
  await p.fill("#f-phone", "0888 123 456");
  await p.fill("#f-email", "ivan@example.test");
}
async function fillCard(p, number) {
  await p.fill("#f-card-number", number);
  await p.fill("#f-card-expiry", "12/30");
  await p.fill("#f-card-cvc", "123");
}
const receiptText = (p) => p.locator("[data-order-result] [data-receipt-title]").innerText();

try {
  /* 1. First screen on a 390 × 844 phone */
  {
    const p = await page();
    await p.goto(base + "/", { waitUntil: "networkidle" });
    const cta = await p.locator("#hero-cta").boundingBox();
    const safety = await p.locator(".hero .safety").boundingBox();
    const trade = await p.locator(".header-trade").boundingBox();
    const wallet = await p.locator("[data-express-hero] .express-btn").boundingBox();
    check("Session reused (not on the gate page)", !p.url().includes("/preview/login"));
    check("Mobile 390×844: 'Поръчай сега' fully inside the first screen", cta && cta.y + cta.height <= 844, `bottom at ${Math.round(cta.y + cta.height)} px`);
    check("Mobile: safety note above the order button", safety && safety.y < cta.y);
    check("Mobile: 'За дистрибутори' visible in the header", trade && trade.y + trade.height <= 844 && trade.x + trade.width <= 390);
    check("Mobile: express wallet renders next to purchase info", wallet && wallet.y + wallet.height <= 844, `bottom at ${Math.round(wallet.y + wallet.height)} px`);
    check("Mobile: CTA ≥ 48 px tall", cta && cta.height >= 48, `${Math.round(cta.height)} px`);
    check("Mobile: no consent prompt over the first screen", !(await p.locator("#consent").isVisible()));
    await p.screenshot({ path: `${SHOTS}/mobile-first-screen-bg.png` });
    await p.locator("#hero-cta").click();
    await p.waitForTimeout(600);
    const focused = await p.evaluate(() => document.activeElement?.id);
    const orderTop = await p.locator("#order").boundingBox();
    check("One tap on 'Поръчай сега' brings the order controls into view", focused === "order-h" && orderTop.y < 200, `focus=${focused}`);
    check("No JavaScript errors on the product page", p.errors.length === 0, p.errors.join(" | "));
    await p.context().close();
  }

  /* 2. Express wallet (simulator) from the first screen */
  {
    const p = await page();
    await p.goto(base + "/", { waitUntil: "networkidle" });
    await p.locator("[data-express-hero] .express-btn").click();
    await p.locator("dialog.sheet[open]").waitFor();
    await p.waitForTimeout(450);
    await p.screenshot({ path: `${SHOTS}/mobile-wallet-sheet-bg.png` });
    await p.locator("dialog.sheet [data-confirm]").click();
    await p.locator("[data-order-result] [data-receipt]").waitFor();
    const title = await receiptText(p);
    await p.waitForFunction(() => document.body.dataset.confirmedMs);
    const ms = await p.evaluate(() => document.body.dataset.confirmedMs);
    check("Express wallet → confirmed test order", /потвърдена/.test(title), `${title} (${ms} ms after navigation start, scripted)`);
    check("Receipt shows the measured timing", await p.locator("[data-order-result] [data-timing]").isVisible());
    await p.screenshot({ path: `${SHOTS}/mobile-receipt-bg.png` });
    await p.context().close();
  }

  /* 3. Wallet: cancel, unsupported address, pending */
  {
    const p = await page();
    await p.goto(base + "/", { waitUntil: "networkidle" });
    await p.locator("[data-express-hero] .express-btn").click();
    await p.locator("dialog.sheet [data-cancel]").click();
    check("Wallet cancel closes the sheet and keeps the page", (await p.locator("dialog.sheet").count()) === 0 && (await p.locator("[data-order-body]").isVisible()));
    await p.locator("[data-express-hero] .express-btn").click();
    await p.selectOption("#w-addr", "unsupported");
    check("Wallet: unsupported postcode is explained before commitment", (await p.locator("[data-w-error]").innerText()).length > 0 && (await p.locator("[data-confirm]").isDisabled()));
    await p.selectOption("#w-addr", "sofia");
    await p.selectOption("#w-outcome", "processing");
    await p.locator("dialog.sheet [data-confirm]").click();
    await p.locator("[data-order-result] [data-receipt]").waitFor();
    const pendingTitle = await receiptText(p);
    check("Pending payment shows a refreshable reference", /обработва/.test(pendingTitle), pendingTitle);
    await p.waitForFunction(() => document.querySelector("[data-order-result] [data-receipt]")?.getAttribute("data-pay-state") === "paid", null, { timeout: 15000 });
    check("Pending payment later resolves to paid", true);
    await p.context().close();
  }

  /* 4. Standard card: success, decline then retry, bank challenge */
  {
    const p = await page();
    await p.goto(base + "/", { waitUntil: "networkidle" });
    await p.locator("[data-submit]").click();
    check("Empty submit shows a linked error summary", await p.locator("#error-summary:not([hidden]) a").first().isVisible());
    await fillAddressContact(p);
    await fillCard(p, "4000 0000 0000 0002");
    await p.locator("[data-submit]").click();
    await p.waitForFunction(() => /отказа/.test(document.querySelector("#error-summary")?.textContent ?? ""));
    check("Declined card: clear message, selection preserved", (await p.inputValue("#f-street")) === "ул. Тестова 1");
    await fillCard(p, "4242 4242 4242 4242");
    await p.locator("[data-submit]").click();
    await p.locator("[data-order-result] [data-receipt]").waitFor();
    check("Retry with a good card confirms", /потвърдена/.test(await receiptText(p)));
    await p.context().close();

    const q = await page();
    await q.goto(base + "/", { waitUntil: "networkidle" });
    await fillAddressContact(q);
    await fillCard(q, "4000 0027 6000 3184");
    await q.locator("[data-submit]").click();
    await q.locator("dialog.sheet[open] [data-ok]").click();
    await q.locator("[data-order-result] [data-receipt]").waitFor();
    check("Card needing bank confirmation → challenge → confirmed", /потвърдена/.test(await receiptText(q)));
    await q.context().close();
  }

  /* 5. Office with cash on delivery; locker rules; point that becomes unavailable */
  {
    const p = await page();
    await p.goto(base + "/", { waitUntil: "networkidle" });
    await p.locator("input[name=destType][value=office]").check();
    await p.fill("#f-place", "Пловдив");
    await p.locator("input[name=pointId]").first().waitFor();
    await p.locator("input[name=pointId]").first().check();
    await p.locator("input[name=payment][value=cod]").check();
    const total = await p.locator("[data-sum=total]").innerText();
    await p.fill("#f-name", "Мария Георгиева");
    await p.fill("#f-phone", "0888123456");
    await p.fill("#f-email", "maria@example.test");
    await p.locator("[data-submit]").click();
    await p.locator("[data-order-result] [data-receipt]").waitFor();
    check("Courier office + COD → 'due on delivery'", /при доставка/i.test(await receiptText(p)), `total shown before commit: ${total}`);
    await p.context().close();

    const q = await page();
    await q.goto(base + "/", { waitUntil: "networkidle" });
    await q.locator("input[name=destType][value=locker]").check();
    check("Locker: cash on delivery disabled with an explanation", (await q.locator("input[name=payment][value=cod]").isDisabled()) && (await q.locator("[data-cod-locker]").isVisible()));
    await q.fill("#f-place", "София");
    await q.locator("input[name=pointId][value=LK-019]").waitFor();
    check("Locker: temporarily unavailable point cannot be selected", await q.locator("input[name=pointId][value=LK-012]").isDisabled());
    await q.locator("input[name=pointId][value=LK-019]").check();
    await q.fill("#f-name", "Иван Петров");
    await q.fill("#f-phone", "0888123456");
    await q.fill("#f-email", "ivan@example.test");
    await fillCard(q, "4242 4242 4242 4242");
    await q.locator("[data-submit]").click();
    await q.waitForFunction(() => /не е наличен/.test(document.querySelector("#error-summary")?.textContent ?? ""));
    check("Point that becomes unavailable at commit is refused, never switched to home delivery", (await q.locator("input[name=destType][value=locker]").isChecked()) && (await q.locator("[data-order-result]").isHidden()));
    await q.screenshot({ path: `${SHOTS}/mobile-locker-unavailable-bg.png`, fullPage: false });
    await q.context().close();
  }

  /* 6. Distributor journey: one step from the first screen, keyboard-only enquiry */
  {
    const p = await page(desktop);
    await p.goto(base + "/en/", { waitUntil: "networkidle" });
    await p.locator(".header-trade").click();
    await p.waitForURL(/\/en\/distributors/);
    const callVisible = await p.locator("text=Call us").first().isVisible();
    const waVisible = await p.locator("text=Message on WhatsApp").first().isVisible();
    check("Distributor: phone and WhatsApp reachable in one navigation step", callVisible && waVisible);
    await p.locator("text=Call us").first().click();
    check("Disabled live destination explains the preview state", await p.evaluate(() => document.activeElement?.id === "trade-preview"));
    await p.locator("#q-company").focus();
    await p.keyboard.type("Shop Ltd");
    await p.keyboard.press("Tab");
    await p.keyboard.press("Tab");
    await p.keyboard.type("buyer@example.test");
    await p.keyboard.press("Enter");
    await p.locator("text=Your test enquiry has been recorded in the preview.").waitFor();
    check("Distributor enquiry sent by keyboard (EN)", true);
    await p.screenshot({ path: `${SHOTS}/desktop-distributors-en.png` });
    await p.context().close();
  }

  /* 7. Keyboard-only order (desktop, EN) */
  {
    const p = await page(desktop, { locale: "en-GB" });
    await p.goto(base + "/en/", { waitUntil: "networkidle" });
    await p.keyboard.press("Tab");
    const skip = await p.evaluate(() => document.activeElement?.textContent?.trim());
    check("First Tab reaches the skip link", skip === "Skip to content", skip);
    await p.locator("#hero-cta").focus();
    await p.keyboard.press("Enter");
    await p.waitForTimeout(400);
    await p.locator("#f-street").focus();
    for (const [sel, v] of [["#f-street", "1 Testova St"], ["#f-postcode", "1000"], ["#f-town", "Sofia"], ["#f-name", "Ivan Petrov"], ["#f-phone", "0888123456"], ["#f-email", "ivan@example.test"]]) {
      await p.locator(sel).focus();
      await p.keyboard.type(v);
    }
    await p.locator("input[name=payment][value=cod]").focus();
    await p.keyboard.press("Space");
    await p.locator("[data-submit]").focus();
    await p.keyboard.press("Enter");
    await p.locator("[data-order-result] [data-receipt]").waitFor();
    const focusOnTitle = await p.evaluate(() => document.activeElement?.hasAttribute("data-receipt-title"));
    check("Keyboard-only order completes; focus moves to the confirmation", focusOnTitle, await receiptText(p));
    await p.screenshot({ path: `${SHOTS}/desktop-receipt-en.png` });
    await p.context().close();
  }

  /* 8. Held lots block ordering */
  {
    const p = await page(desktop);
    for (const code of ["DEMO-NP-048", "DEMO-NP-050"]) await p.request.post(`${base}/preview/ops`, { form: { op: "lot", code, status: "on_hold" } });
    await p.goto(base + "/", { waitUntil: "networkidle" });
    check("All lots held → no order button, clear notice", (await p.locator("#hero-cta").count()) === 0 && (await p.locator(".stock-note").isVisible()));
    check("Batch lookup shows the held state", /задържана/.test(await (await p.request.get(`${base}/api/batch?lot=DEMO-NP-050&locale=bg`)).text()));
    for (const code of ["DEMO-NP-048", "DEMO-NP-050"]) await p.request.post(`${base}/preview/ops`, { form: { op: "lot", code, status: "released" } });
    await p.context().close();
  }

  /* 9. Accessibility: axe (WCAG 2.2 AA rules) on both languages */
  {
    const pages = ["/", "/produkt-i-bezopasnost", "/proverka-na-partida?lot=DEMO-NP-050", "/dostavka-i-vrashtane", "/za-distributori", "/poruchka", "/otkaz", "/targovets", "/en/", "/en/batch-check?lot=nope", "/en/distributors", "/en/withdrawal", "/en/privacy"];
    for (const [label, opts] of [["mobile", mobile], ["desktop", desktop]]) {
      const p = await page(opts, { bypassCSP: true });
      for (const url of pages) {
        await p.goto(base + url, { waitUntil: "networkidle" });
        await p.addScriptTag({ content: axeSource });
        const r = await p.evaluate(async () => {
          const res = await window.axe.run(document, { runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa", "best-practice"] } });
          return res.violations.map((v) => `${v.id} (${v.impact}): ${v.nodes.length}× ${v.nodes[0]?.target}`);
        });
        check(`axe ${label} ${url}`, r.length === 0, r.join("; "));
      }
      await p.context().close();
    }
  }

  /* 10. Reflow at 320 px, 200% zoom, reduced motion */
  {
    const p = await page({ ...mobile, viewport: { width: 320, height: 640 } });
    for (const url of ["/", "/en/distributors", "/proverka-na-partida?lot=DEMO-NP-050", "/otkaz"]) {
      await p.goto(base + url, { waitUntil: "networkidle" });
      const over = await p.evaluate(() => document.documentElement.scrollWidth - innerWidth);
      check(`320 px: no horizontal scrolling on ${url}`, over <= 0, `overflow ${over}px`);
    }
    await p.goto(base + "/", { waitUntil: "networkidle" });
    await p.screenshot({ path: `${SHOTS}/mobile-320.png`, fullPage: false });
    await p.context().close();

    // 200% zoom ≈ a 1280-wide window at half the CSS width
    const z = await page({ viewport: { width: 640, height: 450 }, deviceScaleFactor: 2 });
    await z.goto(base + "/", { waitUntil: "networkidle" });
    const over = await z.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    check("200% zoom: content reflows without horizontal scrolling", over <= 0, `overflow ${over}px`);
    await z.context().close();

    const rm = await page(mobile, { reducedMotion: "reduce" });
    await rm.goto(base + "/", { waitUntil: "networkidle" });
    check("Reduced motion: light animation control hidden", !(await rm.locator("[data-light-toggle]").isVisible()));
    await rm.context().close();
  }

  /* 11. Sticky order bar yields to typing */
  {
    const p = await page();
    await p.goto(base + "/", { waitUntil: "networkidle" });
    await p.evaluate(() => scrollTo(0, document.querySelector("#safety").offsetTop));
    await p.waitForTimeout(300);
    const yields = (await p.locator("#consent").isVisible()) && (await p.locator("#sticky.is-on").count()) === 0;
    await p.locator("[data-consent='denied']").click();
    await p.evaluate(() => scrollBy(0, 40));
    await p.waitForTimeout(400);
    const on = await p.locator("#sticky.is-on").count();
    check("Consent prompt appears only after scrolling past the hero; sticky bar yields to it", yields);
    await p.locator("#lot-input").focus();
    await p.waitForTimeout(300);
    const offWhileTyping = await p.locator("#sticky.is-on").count();
    check("Sticky order bar appears after the hero and hides while typing", on === 1 && offWhileTyping === 0, `on=${on} typing=${offWhileTyping}`);
    await p.context().close();
  }

  /* 12. JavaScript disabled */
  {
    const p = await page(mobile, { javaScriptEnabled: false });
    await p.goto(base + "/produkt-i-bezopasnost");
    check("No-JS: product information readable", /граянотоксини/.test(await p.locator("main").innerText()));
    await p.goto(base + "/");
    await p.locator("input[name=destType][value=office]").check();
    await p.fill("#f-place", "Варна");
    await p.locator("[data-points-btn]").click();
    await p.locator("input[name=pointId]").first().check();
    await p.locator("input[name=payment][value=cod]").check();
    await p.fill("#f-name", "Иван Петров");
    await p.fill("#f-phone", "0888123456");
    await p.fill("#f-email", "ivan@example.test");
    await p.locator("[data-submit]").click();
    await p.waitForLoadState("load");
    const requoted = await p.locator("text=Цената или доставката се промени").count();
    check("No-JS: changed total is shown again before commitment (re-quote)", requoted === 1, `new total ${await p.locator("[data-sum=total]").innerText()}`);
    if (requoted) {
      for (const [sel, v] of [["#f-name", "Иван Петров"], ["#f-phone", "0888123456"], ["#f-email", "ivan@example.test"]]) if (!(await p.inputValue(sel))) await p.fill(sel, v);
      await p.locator("[data-submit]").click();
    }
    await p.waitForURL(/\/poruchka\/T-/);
    check("No-JS: office + COD order completes via plain form posts", /при доставка/i.test(await p.locator("main").innerText()));
    await p.context().close();
  }

  /* 13. Desktop look */
  {
    const p = await page(desktop);
    await p.goto(base + "/", { waitUntil: "networkidle" });
    await p.screenshot({ path: `${SHOTS}/desktop-first-screen-bg.png` });
    await p.goto(base + "/en/", { waitUntil: "networkidle" });
    await p.locator("#hero-cta").click();
    await p.waitForTimeout(500);
    await p.screenshot({ path: `${SHOTS}/desktop-order-en.png` });
    await p.goto(base + "/preview/ops", { waitUntil: "networkidle" });
    await p.screenshot({ path: `${SHOTS}/desktop-ops.png` });
    await p.context().close();
  }
} catch (e) {
  check("Harness completed without an exception", false, String(e?.stack ?? e).split("\n").slice(0, 3).join(" "));
} finally {
  await browser.close();
  srv.stop();
}

const passed = results.filter((r) => r.ok).length;
const md = [
  "# Browser check results",
  "",
  `Run: ${new Date().toISOString()} · Chrome (headless) via playwright-core · simulator payments · in-memory data`,
  "",
  `**${passed}/${results.length} checks passed.**`,
  "",
  "| Result | Check | Detail |",
  "|---|---|---|",
  ...results.map((r) => `| ${r.ok ? "✅" : "❌"} | ${r.name} | ${r.detail.replace(/\|/g, "\\|")} |`),
  "",
  "Not covered here: real VoiceOver/Safari and TalkBack/Chrome sessions, real Apple Pay / Google Pay sheets and Stripe test-mode cards (no keys in this environment). See README → Testing.",
].join("\n");
writeFileSync("docs/browser-check.md", md + "\n");
console.log(`\n${passed}/${results.length} passed → docs/browser-check.md`);
process.exit(passed === results.length ? 0 : 1);
