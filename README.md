# Real Mad Honey Bulgaria — private storefront concept

> **Private preview. All orders are tests.** This repository is a working concept built from the founder brief of 29 November 2026. It takes no live payments, books no courier, sends no messages and does not represent the brand publicly. Live Stripe keys are refused at start-up. Selling the Nepal jar is blocked on open legal questions; see [docs/launch-decisions.md](docs/launch-decisions.md) before anything else.

A mobile-first, bilingual (Bulgarian default, full English parity) shop for **one product**: a Nepal-origin Real Mad Honey 50 g jar.

- **First screen** (390 × 844): product name, origin sentence, net weight with the EU ℮ mark, test price and unit price, the safety note, a large **Поръчай сега** button, an express wallet button, and **За дистрибутори** in the header.
- **Checkout**:
  - express wallet, simulated unless Stripe test keys are set
  - guest card form, or cash on delivery
  - delivery to an address, a courier office or a parcel locker
  - confirmation on the same page, with an order-status link
- **Batch lookup** by lot code. Five states: verified, awaiting documents, on hold, corrected, not found.
- **Distributors**: one-tap phone and WhatsApp actions (they explain the preview state until real contacts are approved) and a short enquiry form.
- **Online withdrawal** (Bulgarian consumer law, Art. 52a): a review step, then a confirmation step, then a durable acknowledgement with date, time and content.
- **Legal and privacy pages**, a consent-based first-party analytics counter, and an **ops console** for testers.

![Mobile first screen](docs/screenshots/mobile-first-screen-bg.png)

---

## Offline preview: no install

`npm run build:static` writes **`dist-static/real-mad-honey-preview.html`**: the whole storefront in one file of about 380 KB, with scripts, styles and fonts inlined. Double-click it and it opens in your browser, with no Node.js, Terminal or network needed.

- **How it works:** the real server code runs inside the page, so the pages, checkout simulator, batch lookup, withdrawal flow and ops console all work as they do on localhost.
- **What's stored:** orders exist only in that browser tab and disappear on reload.
- **Sharing:** it uses the brand name under terms that are still open with the supplier, so share it only with people allowed to see the concept. Don't host it publicly.

## Quick start

**On a Mac, the easy way:** double-click `start-preview.command` in Finder. The first time, it installs dependencies and creates `.env` with the password `preview`. Then it opens http://localhost:3000. Close the Terminal window to stop the site.

**Any system** (requires **Node.js 20.11+**):

```bash
npm install
cp .env.example .env          # set PREVIEW_PASSWORD
npm run dev                   # http://localhost:3000
```

Open the URL and enter the preview password. If `PREVIEW_PASSWORD` is empty, a random one is generated and printed in the terminal.

Production-like run:

```bash
npm run build && npm start
```

| Command | What it does |
|---|---|
| `npm run dev` | Builds client assets, then runs the server with auto-reload |
| `npm run build` | Hashed client bundles, minified CSS, server bundle in `dist/` |
| `npm test` | 40 unit and HTTP tests (domain rules, idempotency, webhooks, pages) |
| `npm run test:browser` | 67 end-to-end checks in real Chrome. Writes [docs/browser-check.md](docs/browser-check.md) and screenshots |
| `npm run bench` | Checkout timing benchmark. Writes [docs/timings.md](docs/timings.md) |
| `npm run build:static` | Builds the offline single-file preview (`dist-static/`) |
| `npm run test:offline` | Builds it and runs 10 checks with the file opened from disk in Chrome |
| `npm run art` | Exports the neutral hero mockup to `docs/art/` |
| `npm run typecheck` | TypeScript strict check |

The browser checks and the benchmark use `playwright-core` with your installed Chrome. Set `CHROME_PATH` if it isn't found automatically.

## Trying it (usability-session script)

| To test | Do this |
|---|---|
| Express wallet (~10-second path) | On the first screen tap **Плати с портфейл → Потвърди**. The sheet's "simulated outcome" also gives *processing*, *bank challenge* and *declined*. |
| Card | 4242 4242 4242 4242 succeeds · 4000 0000 0000 0002 is declined · 4000 0027 6000 3184 needs bank confirmation. Any future expiry, any CVC. |
| Cash on delivery | Choose a home address or courier office, then **С наложен платеж** (+€1.20 example fee). Lockers never take COD. |
| Pickup points | Search **София, Пловдив, Варна, Бургас, Русе, Стара Загора, Плевен, Велико Търново, Благоевград, Шумен** or a postcode such as 1000. |
| A point that becomes unavailable | Locker **"Автомат София Тест (става недостъпен)"**: listed as available, refused when you order |
| Unsupported area | Postcode **9999**, or the wallet's "address in Greece" |
| Batch lookup | DEMO-NP-050 verified · DEMO-NP-048 corrected · DEMO-NP-051 awaiting documents · DEMO-NP-047 on hold · anything else: not found |
| Held lot | `/preview/ops` → **Hold** both released lots. Ordering stops and the page says so. |
| Duplicate or out-of-order callbacks | `/preview/ops` → simulator settings, or **Replay last event** / **Late 'processing'** on an order |
| Withdrawal | Footer → **Откажете се от договора тук** |
| Outbox | `/preview/ops` → the confirmation emails that *would* be sent, in the buyer's language |

## Test fixture

| Item | Value |
|---|---|
| SKU | `NP-50-DEMO`, quantity fixed at 1 (no bundles, subscriptions or upsells) |
| Item price | **€35.00** internal test price (integer cents; shown as `35,00 €` / `€35.00`) |
| Delivery | address €4.00 · office €3.50 · locker €3.00 · COD fee €1.20 (all examples) |
| Example total | €35.00 + €4.00 = **€39.00** |
| Lots | Fictitious `DEMO-` codes. No public certificate or real best-before date is attached to a simulated jar. |
| Stock | 27 sellable jars across the two released lots; 15-minute reservations for unpaid card/wallet orders |

Business details live in `src/content/site.ts` (seller, contacts, price, delivery, required checks). Seed lots and pickup points live in `src/content/seed.ts`. All copy is in `src/content/i18n/bg.ts` and `en.ts`. TypeScript and a unit test fail the build if English drifts from Bulgarian.

## How it works

```
src/
  config.ts            env parsing; refuses live Stripe keys
  content/             site config, seed data, routes, BG/EN dictionaries
  domain/              isomorphic shop logic (no Node APIs)
    shop.ts            quotes · idempotent orders · reservations · lot holds · payment events
    delivery.ts        carrier-neutral pricing and mock coverage (Econt/Speedy adapters later)
    signature.ts       Stripe-compatible webhook signatures (also used by the simulator)
  server/app.ts        Hono routes: pages, no-JS form handlers, JSON API, webhook, ops
  server/stripe.ts     minimal Stripe TEST-mode client (PaymentIntents), no SDK
  web/                 server-rendered HTML, the label-panel components, styles, emails, SVG art
  client/              main.ts (every page, ~7 KB) · checkout.ts (order flow, ~20 KB)
  static/entry.ts      offline preview: runs the server app in the browser (one HTML file)
```

- **Server-rendered, progressively enhanced.** Every page is usable with JavaScript off. The order form posts normally (COD and the card simulator), and the pickup search works with a submit button. The delivery and payment panels switch with CSS `:has()`. JavaScript adds the express wallet, live totals, inline validation and same-page confirmation.
- **Server price authority.** The browser sends the total the buyer saw. If it doesn't match the server's price at that moment (fee change, expired quote, different method), no order is created and the new total is shown for re-confirmation.
- **One order per attempt.** Each checkout carries an order-attempt ID, kept across refreshes. Repeating a request returns the same order. Stock is reserved once, allocated once, confirmed once and booked once.
- **Payments.** "Paid" is set only by a verified success event. COD orders are "due on delivery". Duplicate events are ignored. A late "processing" after success is ignored. A success arriving after a lot hold stops fulfilment and flags reconciliation. A success after a reservation expired re-reserves stock, or flags reconciliation if none is left.
- **Held lots** are blocked before reservation, before a payment session is created and before dispatch.
- **Data.** The preview keeps state in a JSON file (`data/preview-db.json`, atomic writes). Swap it for a database before any launch.
- **Security.**
  - Password gate with signed cookie, rate-limited
  - Nonce-based CSP, `frame-ancestors 'none'`
  - Same-origin check on POSTs
  - Order pages are capability URLs (reference + random token, `Referrer-Policy: no-referrer`)
  - `noindex` everywhere; `robots.txt` disallows all; no sitemap or structured data

## Stripe test mode

Leave the Stripe variables empty to use the built-in simulator. To try Stripe:

1. Put **test** keys in `.env`: `STRIPE_SECRET_KEY=sk_test_…`, `STRIPE_PUBLISHABLE_KEY=pk_test_…`.
2. Forward webhooks: `stripe listen --forward-to localhost:3000/api/stripe/webhook`, then put the printed `whsec_…` in `STRIPE_WEBHOOK_SECRET`.
3. For Apple Pay / Google Pay on a real phone, serve the preview over HTTPS and [register the payment-method domain](https://docs.stripe.com/payments/payment-methods/pmd-registration) in the test environment.

The integration uses the **Express Checkout Element** for wallets (shipping-address changes are re-priced on the server) and the **Payment Element** for cards, with server-created PaymentIntents and idempotency keys.

> ⚠️ The Stripe path was written against Stripe's documented APIs but **was not exercised in this build environment**: no test keys, and no network access to Stripe. Everything else was run end to end with the simulator. Stripe's newer Checkout Sessions + Elements integration could replace PaymentIntents later; PaymentIntents were chosen because shipping re-pricing in the wallet sheet is well established there.

## Accessibility and performance

The target is WCAG 2.2 AA across the whole journey, measured by `npm run test:browser` (all 67 checks pass; [details](docs/browser-check.md)):

- **axe-core**: no violations on 13 key pages × mobile and desktop, both languages
- **Keyboard**: a full order and a distributor enquiry completed by keyboard only; skip link; focus moves to the confirmation; error summaries link to their fields
- **Reflow**: no horizontal scrolling at 320 CSS px or at 200% zoom
- **Motion**: reduced motion hides the optional light animation; the sticky order bar gives way to typing, dialogs and the consent prompt
- **Controls**: tap targets of 48 px or more; visible labels and `autocomplete` on every field
- **Fonts**: self-hosted Spectral and Source Sans 3, subset to Latin and Bulgarian Cyrillic (about 55 KB on a first Bulgarian visit), with metric-matched fallbacks
- **Page weight**: HTML about 20 KB compressed with critical CSS inlined; JavaScript about 10 KB compressed in total; no third-party scripts in simulator mode

**Not yet done** (needs people and devices): VoiceOver/Safari, TalkBack/Chrome and NVDA sessions; real Apple Pay and Google Pay sheets; field Web Vitals (INP needs real interaction data).

## Checkout timing

See [docs/timings.md](docs/timings.md) for the full table, conditions and sample counts. In brief: on a throttled "slow 4G" connection with 4× CPU slowdown, **the scripted express path confirms a test order in about 1.5 s median from navigation start** (10 cold runs). That is what the software and network contribute. It **is not** a claim about a real shopper: no reading time, no Face ID, simulated wallet, local server. Confirming the brief's ≤10-second target needs at least ten measured runs per platform on real iOS Safari + Apple Pay and Android Chrome + Google Pay with eligible test wallets.

Testers who allow analytics also send each checkout's timing to `/preview/ops` (median, p75, range, per path and outcome; failures kept).

## Art direction

- **Palette** (from the brief): ivory `#F7F2E8`, ink `#261C17`, dark amber `#77390F` on cream `#FFFCF5`, secondary `#63574B`, focus `#214F72`, decorative amber `#BD8135`.
- **Type**: Spectral for titles, Source Sans 3 for everything else. Every word on the page is HTML text.
- **Signature device**: product facts are set like a printed jar label (ruled panel, ℮ mark). The same device carries the price, safety note, batch result and receipt.
- **Hero**: a neutral, unlabelled bamboo jar drawn in SVG code (`src/web/art.ts`). Exports are in `docs/art/`: `hero-jar.svg`, `hero-mobile-4x5.jpg`, `hero-desktop-4x3.jpg`. It follows the brief's Higgsfield prompt (no lettering, insignia, mountains, people, awards or lab marks). **No Higgsfield connector was available in this session**, so no generated still or clip exists yet. The page is complete without one, and the optional four-second "light drift" runs only when the visitor presses play.
- **Later**: replace the mockup with cleared photos of the exact 50 g pack. Record ownership, permission, territory, expiry, permitted edits and the lot/SKU pictured. Keep AI studio art visibly separate from evidence of harvesting, packing or testing.

## Privacy and analytics

- Only cookies needed for preview access are set before a choice: the session cookie and the consent choice itself.
- The consent prompt waits until the visitor scrolls past the first screen, so it never covers the buy action. Ordering works the same whether analytics are accepted or declined.
- Accepted analytics count only whitelisted event names, such as `order_start`, `route_cod` and `batch_not_found`, plus anonymous checkout timings. Never names, emails, phones, addresses, pickup choices, order references or form text.

## External dependencies

| Dependency | Why |
|---|---|
| `hono`, `@hono/node-server` | HTTP server and routing (the only runtime dependencies) |
| Stripe.js from `js.stripe.com` | Loaded **only** in Stripe test mode, by Stripe's requirement |
| `typescript`, `tsx`, `esbuild` | Build and dev tooling |
| `playwright-core`, `axe-core` | Browser checks and benchmark (use your local Chrome; no browser download) |
| `@fontsource/spectral`, `@fontsource-variable/source-sans-3` | Font sources, subset into `public/fonts/` (SIL OFL; licences included) |

## Brief's definition of done: status

| Item | Status |
|---|---|
| Named jar, large order action and distributor entry on the first screen; safety info findable before ordering | ✅ Verified at 390 × 844 |
| BG and EN for order, batch, distributor and support journeys, errors, receipts and emails | ✅ Type-enforced parity; tests check that no Cyrillic is left on English pages |
| Simulated wallet, test card, COD, cancellation, pending, duplicate callback, unavailable point, held lot | ✅ Unit tests and Chrome journeys |
| Stripe test card when credentials are available | ⚠️ Implemented but not run: no test keys here |
| Distributor reaches phone/WhatsApp in one step; demo enquiry by keyboard; disabled live destination explained | ✅ |
| Static poster first; reduced motion, declined analytics, slow network, 320 px, 200% zoom, keyboard | ✅ Automated. Screen-reader sessions still needed |
| Run instructions, fixtures, art paths, timings with conditions and sample counts | ✅ This README, [docs/timings.md](docs/timings.md), [docs/art/](docs/art) |
| External dependencies and open launch decisions | ✅ Above and in [docs/launch-decisions.md](docs/launch-decisions.md) |
| A measured end-to-end ten-second result | ⚠️ Scripted lab measurements only; real-device runs required |
