// Checks the offline single-file preview opened from disk (file://).
//   npm run build:static && node scripts/offline-check.mjs
import { resolve } from "node:path";
import { launch, mobile } from "./lib/harness.mjs";

const file = "file://" + resolve("dist-static/real-mad-honey-preview.html");
const results = [];
const check = (name, ok, detail = "") => {
  results.push(ok);
  console.log(`${ok ? "✔" : "✖"} ${name}${detail ? ` — ${detail}` : ""}`);
};
const browser = await launch();
try {
  const ctx = await browser.newContext({ ...mobile });
  const p = await ctx.newPage();
  const errors = [];
  p.on("pageerror", (e) => errors.push(e.message));
  p.on("console", (m) => m.type() === "error" && errors.push(m.text()));
  await p.goto(file);
  await p.locator("#hero-cta").waitFor();
  check("Opens from disk and renders the product page", /Real Mad Honey от Непал/.test(await p.locator("h1").innerText()));

  await p.locator("[data-express-hero] .express-btn").click();
  await p.locator("dialog.sheet [data-confirm]").click();
  await p.locator("[data-order-result] [data-receipt]").waitFor();
  check("Express wallet order confirms offline", /потвърдена/.test(await p.locator("[data-receipt-title]").innerText()));
  const ref = await p.locator("[data-order-result] .ref").innerText();

  await p.locator("[data-order-result] [data-status-link]").click();
  await p.waitForFunction((r) => document.body.dataset.page === "order" && document.body.innerText.includes(r), ref);
  check("Order status page opens via its link", true, ref);

  await p.locator("a[lang=en]").first().click();
  await p.waitForFunction(() => document.documentElement.lang === "en");
  check("Language switch renders the English order page", /Order number/.test(await p.locator("main").innerText()));

  await p.locator(".header-trade").click();
  await p.waitForFunction(() => document.body.dataset.page === "distributors");
  await p.fill("#q-company", "Shop Ltd");
  await p.fill("#q-detail", "buyer@example.test");
  await p.locator("[data-enquiry-form] button[type=submit]").click();
  await p.locator("text=Your test enquiry has been recorded in the preview.").waitFor();
  check("Distributor enquiry works offline", true);

  await p.goBack();
  await p.waitForFunction(() => document.body.dataset.page === "order");
  check("Browser Back returns to the previous page", true);

  await p.goto(file);
  await p.locator("#hero-cta").waitFor();
  await p.locator("footer a", { hasText: "Откажете се от договора тук" }).click();
  await p.fill("#w-name", "Иван Петров");
  await p.fill("#w-orderRef", "T-0000-0000");
  await p.fill("#w-contact", "ivan@example.test");
  await p.locator("button[value=review]").click();
  await p.locator("button[value=confirm]").click();
  await p.locator("[data-withdraw-done]").waitFor();
  check("Withdrawal: review → confirm → acknowledgement (plain form posts)", /W-/.test(await p.locator("[data-withdraw-done]").innerText()));

  await p.locator("footer a", { hasText: "Проверка на партида" }).click();
  await p.fill("#lot-input", "demo np 047");
  await p.locator(".batch-form button").click();
  await p.locator("text=Партидата е задържана").waitFor();
  check("Batch lookup works offline", true);

  await p.locator("a.wordmark").click();
  await p.locator("#hero-cta").waitFor();
  await p.locator("#hero-cta").click();
  await p.locator("input[name=destType][value=office]").check();
  await p.fill("#f-place", "Варна");
  await p.locator("input[name=pointId]").first().check();
  await p.locator("input[name=payment][value=cod]").check();
  await p.fill("#f-name", "Мария Георгиева");
  await p.fill("#f-phone", "0888123456");
  await p.fill("#f-email", "maria@example.test");
  await p.locator("[data-submit]").click();
  await p.locator("[data-order-result] [data-receipt]").waitFor();
  check("Office + cash on delivery order confirms offline", /при доставка/i.test(await p.locator("[data-receipt-title]").innerText()));

  check("No JavaScript errors", errors.length === 0, errors.join(" | "));
  await p.screenshot({ path: "docs/screenshots/offline-preview-receipt.png" });
  await ctx.close();
} catch (e) {
  check("Offline check completed", false, String(e).split("\n")[0]);
} finally {
  await browser.close();
}
const ok = results.every(Boolean);
console.log(`\n${results.filter(Boolean).length}/${results.length} passed`);
process.exit(ok ? 0 : 1);
