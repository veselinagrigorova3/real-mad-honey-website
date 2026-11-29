import { Hono, type Context } from "hono";
import { compress } from "hono/compress";
import { serveStatic } from "@hono/node-server/serve-static";
import { getCookie, setCookie } from "hono/cookie";
import type { AppConfig } from "../config.js";
import { t } from "../content/i18n/index.js";
import { batchReportPath, orderPath, otherLocale, pageIds, path, paths, type PageId } from "../content/routes.js";
import type { Locale } from "../content/types.js";
import { findPoints } from "../domain/delivery.js";
import { Shop, type OrderError } from "../domain/shop.js";
import type { DestType, LotStatus, Order, PaymentMethod } from "../domain/types.js";
import { hmacHex, safeEqual, token, uid } from "../domain/util.js";
import { batchResult, orderForm, pointItem, receipt, totals, type OrderFormState } from "../web/components.js";
import { boot } from "../web/client-data.js";
import { html } from "../web/html.js";
import { layout } from "../web/layout.js";
import { opsBody } from "../web/ops.js";
import {
  batchBody,
  checkoutBody,
  deliveryBody,
  distributorsBody,
  gateBody,
  homeBody,
  infoBody,
  legalBody,
  notFoundBody,
  orderBody,
  reportBody,
  withdrawBody,
} from "../web/pages.js";
import { intentStatusEvent, mapStripeEvent, StripeTest } from "./stripe.js";

type Env = { Variables: { nonce: string } };

export interface AppDeps {
  cfg: AppConfig;
  shop: Shop;
  css: string;
}

const COOKIE = "rmh_preview";
const CONSENT = "rmh_consent";

export function createApp({ cfg, shop, css }: AppDeps) {
  const app = new Hono<Env>();
  const stripe = cfg.stripe ? new StripeTest(cfg.stripe.secretKey) : null;
  const secure = cfg.baseUrl.startsWith("https://");

  /* ───────────────────────── Security headers & noindex ───────────────────────── */
  app.use("*", async (c, next) => {
    const nonce = token(16);
    c.set("nonce", nonce);
    await next();
    const h = c.res.headers;
    h.set("X-Robots-Tag", "noindex, nofollow, noarchive, nosnippet");
    h.set("X-Content-Type-Options", "nosniff");
    h.set("Referrer-Policy", h.get("Referrer-Policy") ?? "strict-origin-when-cross-origin");
    h.set("Permissions-Policy", 'payment=(self "https://js.stripe.com"), camera=(), microphone=(), geolocation=()');
    h.set("Cross-Origin-Opener-Policy", "same-origin");
    if ((h.get("Content-Type") ?? "").includes("text/html")) {
      const stripeSrc = stripe ? " https://js.stripe.com" : "";
      h.set(
        "Content-Security-Policy",
        [
          "default-src 'self'",
          `script-src 'self' 'nonce-${nonce}'${stripeSrc}`,
          stripe ? "style-src 'self' 'unsafe-inline'" : `style-src 'self' 'nonce-${nonce}'`,
          "style-src-attr 'unsafe-inline'",
          "img-src 'self' data:",
          "font-src 'self'",
          `connect-src 'self'${stripe ? " https://api.stripe.com" : ""}`,
          `frame-src ${stripe ? "https://js.stripe.com https://hooks.stripe.com" : "'none'"}`,
          "frame-ancestors 'none'",
          "base-uri 'none'",
          "form-action 'self'",
        ].join("; "),
      );
      h.set("Cache-Control", "no-store");
    }
  });
  app.use("*", compress());

  /* ───────────────────────── Public, ungated routes ───────────────────────── */
  app.get("/robots.txt", (c) => c.text("User-agent: *\nDisallow: /\n"));
  app.get("/sitemap.xml", (c) => c.text("Not found", 404));
  app.get("/healthz", (c) => c.json({ ok: true, preview: true }));

  // Stripe cannot log in to the preview: the webhook is authenticated by its signature instead.
  app.post("/api/stripe/webhook", async (c) => {
    if (!cfg.stripe?.webhookSecret) return c.json({ ok: false, error: "webhook_not_configured" }, 400);
    const payload = await c.req.text();
    const sig = c.req.header("Stripe-Signature") ?? null;
    const { verifySignature } = await import("../domain/signature.js");
    if (!(await verifySignature(cfg.stripe.webhookSecret, payload, sig))) return c.json({ ok: false }, 400);
    const raw = JSON.parse(payload);
    const ev = mapStripeEvent(raw);
    if (!ev) return c.json({ ok: true, ignored: raw.type });
    return c.json({ ok: true, result: shop.applyEvent(ev) });
  });

  /* ───────────────────────── Preview gate ───────────────────────── */
  const attempts = new Map<string, { n: number; reset: number }>();
  const limited = (key: string, max: number, windowMs: number) => {
    const now = Date.now();
    const a = attempts.get(key);
    if (!a || a.reset < now) {
      attempts.set(key, { n: 1, reset: now + windowMs });
      return false;
    }
    a.n += 1;
    return a.n > max;
  };
  const ip = (c: Context) => c.req.header("x-forwarded-for")?.split(",")[0]?.trim() ?? "local";

  async function validCookie(v: string | undefined) {
    if (!v) return false;
    const [exp, sig] = v.split(".");
    if (!exp || !sig || Number(exp) < Date.now()) return false;
    return safeEqual(sig, await hmacHex(cfg.sessionSecret, `preview.${exp}`));
  }

  const gateLocale = (c: Context): Locale => {
    const lang = c.req.query("lang");
    if (lang === "en" || lang === "bg") return lang;
    const next = c.req.query("next") ?? "";
    return next.startsWith("/en") ? "en" : "bg";
  };
  const safeNext = (n: string | undefined) => (n && n.startsWith("/") && !n.startsWith("//") && !n.startsWith("/\\") ? n : "/");

  app.get("/preview/login", (c) => {
    const locale = gateLocale(c);
    return c.html(
      layout({
        locale,
        pageId: "gate",
        title: t(locale).gate.title,
        altHref: "/",
        nonce: c.get("nonce"),
        css,
        bare: true,
        scripts: [],
        body: gateBody(locale, { error: c.req.query("e") === "1", next: safeNext(c.req.query("next")), action: "/preview/login" }),
      }),
    );
  });

  app.post("/preview/login", async (c) => {
    const form = await c.req.parseBody();
    const next = safeNext(String(form.next ?? "/"));
    const lang = form.lang === "en" ? "en" : "bg";
    if (limited(`login:${ip(c)}`, 10, 60_000)) return c.text("Too many attempts. Wait a minute.", 429);
    const ok = safeEqual(String(form.password ?? ""), cfg.previewPassword);
    if (!ok) return c.redirect(`/preview/login?e=1&lang=${lang}&next=${encodeURIComponent(next)}`, 303);
    const exp = Date.now() + 30 * 86_400_000;
    setCookie(c, COOKIE, `${exp}.${await hmacHex(cfg.sessionSecret, `preview.${exp}`)}`, {
      httpOnly: true,
      sameSite: "Lax",
      secure,
      path: "/",
      maxAge: 30 * 86_400,
    });
    return c.redirect(next, 303);
  });

  app.use("*", async (c, next) => {
    const p = c.req.path;
    if (p.startsWith("/fonts/") || p === "/favicon.svg") return next();
    if (await validCookie(getCookie(c, COOKIE))) return next();
    if (p.startsWith("/api/")) return c.json({ ok: false, error: "preview_login_required" }, 401);
    return c.redirect(`/preview/login?next=${encodeURIComponent(p + (c.req.url.includes("?") ? "?" + c.req.url.split("?")[1] : ""))}`, 302);
  });

  /* ───────────────────────── Same-origin guard for state-changing requests ───────────────────────── */
  app.use("*", async (c, next) => {
    if (c.req.method === "POST") {
      const origin = c.req.header("Origin");
      const host = c.req.header("Host");
      if (origin && host && new URL(origin).host !== host) return c.text("Cross-origin request refused", 403);
    }
    return next();
  });

  /* ───────────────────────── Static assets ───────────────────────── */
  const immutable = { onFound: (_p: string, c: Context) => c.header("Cache-Control", "public, max-age=31536000, immutable") };
  app.use("/fonts/*", serveStatic({ root: "./public", ...immutable }));
  app.use("/build/*", serveStatic({ root: "./public", ...immutable }));
  app.get("/favicon.svg", serveStatic({ path: "./public/favicon.svg", onFound: (_p, c) => c.header("Cache-Control", "public, max-age=86400") }));

  /* ───────────────────────── Helpers ───────────────────────── */
  const consented = (c: Context) => getCookie(c, CONSENT) === "granted";
  const stripePk = cfg.stripe?.publishableKey ?? null;

  const render = (
    c: Context<Env>,
    locale: Locale,
    pageId: PageId | "order" | "notfound" | "report" | "ops",
    title: string,
    body: ReturnType<typeof html>,
    o: { checkout?: boolean; status?: number; altHref?: string; extraBoot?: Record<string, unknown> } = {},
  ) => {
    const isPage = (pageIds as readonly string[]).includes(pageId);
    const altHref = o.altHref ?? (isPage ? paths[otherLocale(locale)][pageId as PageId] : path(otherLocale(locale), "home"));
    return c.html(
      layout({
        locale,
        pageId,
        title,
        altHref,
        nonce: c.get("nonce"),
        css,
        body,
        scripts: o.checkout ? ["main", "checkout"] : ["main"],
        stripe: !!(o.checkout && stripe),
        showSticky: pageId === "home",
        boot: boot(locale, cfg.paymentMode, stripePk, o.extraBoot ?? {}),
      }),
      (o.status ?? 200) as 200,
    );
  };

  const formState = (overrides: Partial<OrderFormState> = {}): OrderFormState => ({
    attemptId: uid("att"),
    values: { destType: "address", payment: "card" },
    errors: {},
    stock: shop.stockState(),
    paymentMode: cfg.paymentMode,
    standalone: false,
    ...overrides,
  });

  const errMsg = (locale: Locale, code: string) => (t(locale).errors as Record<string, string>)[code] ?? t(locale).errors.generic;
  const fieldMsgs = (locale: Locale, fields: Record<string, string> = {}) =>
    Object.fromEntries(Object.entries(fields).map(([k, v]) => [k, errMsg(locale, v)]));

  /* ───────────────────────── Pages (both locales) ───────────────────────── */
  for (const locale of ["bg", "en"] as Locale[]) {
    const d = t(locale);
    const P = paths[locale];

    app.get(P.home, (c) => render(c, locale, "home", d.hero.title, homeBody(locale, formState()), { checkout: true }));
    if (locale === "en") app.get("/en", (c) => c.redirect("/en/", 301));
    app.get(P.info, (c) => render(c, locale, "info", d.info.title, infoBody(locale)));
    app.get(P.delivery, (c) => render(c, locale, "delivery", d.deliveryPage.title, deliveryBody(locale)));
    app.get(P.legal, (c) => render(c, locale, "legal", d.legal.title, legalBody(locale, "legal")));
    app.get(P.terms, (c) => render(c, locale, "terms", d.legal.termsTitle, legalBody(locale, "terms")));
    app.get(P.privacy, (c) => render(c, locale, "privacy", d.legal.privacyTitle, legalBody(locale, "privacy")));
    app.get(P.accessibility, (c) => render(c, locale, "accessibility", d.legal.a11yTitle, legalBody(locale, "accessibility")));

    app.get(P.batch, (c) => {
      const raw = c.req.query("lot");
      const submitted = raw !== undefined;
      const { code, lot } = shop.lookupLot(raw ?? "");
      if (submitted && consented(c)) shop.track(lot ? "batch_found" : "batch_not_found");
      const alt = `${paths[otherLocale(locale)].batch}${submitted ? `?lot=${encodeURIComponent(code)}` : ""}`;
      return render(c, locale, "batch", d.batch.title, batchBody(locale, { code, lot, submitted }), { altHref: alt });
    });
    app.get(`${P.batch}/:code/document`, (c) => {
      const lot = shop.lot(Shop.normaliseLotCode(c.req.param("code")));
      if (!lot || !lot.reportDate || lot.reportState === "awaiting") return render(c, locale, "notfound", d.notFound.title, notFoundBody(locale), { status: 404 });
      return render(c, locale, "report", d.batch.reportTitle, reportBody(locale, lot), { altHref: batchReportPath(otherLocale(locale), lot.code) });
    });

    app.get(P.distributors, (c) =>
      render(c, locale, "distributors", d.trade.title, distributorsBody(locale, { values: { replyChannel: "email" }, errors: {} })),
    );
    app.post(P.distributors, async (c) => {
      const f = (await c.req.parseBody()) as Record<string, string>;
      if (limited(`enq:${ip(c)}`, 20, 600_000)) return c.text("Too many requests", 429);
      const r = shop.submitEnquiry(f, locale);
      if (r.ok) return render(c, locale, "distributors", d.trade.title, distributorsBody(locale, { values: {}, errors: {}, done: true }));
      return render(c, locale, "distributors", d.trade.title, distributorsBody(locale, { values: f, errors: r.fields }), { status: 422 });
    });

    app.get(P.withdraw, (c) =>
      render(c, locale, "withdraw", d.withdraw.title, withdrawBody(locale, { step: "form", values: { orderRef: c.req.query("order") ?? "" }, errors: {} })),
    );
    app.post(P.withdraw, async (c) => {
      const f = (await c.req.parseBody()) as Record<string, string>;
      const step = f.step;
      const { values, errors } = shop.validateWithdrawal(f);
      if (step === "edit") return render(c, locale, "withdraw", d.withdraw.title, withdrawBody(locale, { step: "form", values, errors: {} }));
      if (Object.keys(errors).length)
        return render(c, locale, "withdraw", d.withdraw.title, withdrawBody(locale, { step: "form", values, errors }), { status: 422 });
      if (step === "confirm") {
        const r = shop.submitWithdrawal(values, locale);
        if (r.ok) return render(c, locale, "withdraw", d.withdraw.doneTitle, withdrawBody(locale, { step: "done", values, errors: {}, withdrawal: r.withdrawal }));
      }
      return render(c, locale, "withdraw", d.withdraw.review, withdrawBody(locale, { step: "review", values, errors: {} }));
    });

    /* Checkout page and the no-JavaScript order flow */
    app.get(P.checkout, (c) => render(c, locale, "checkout", d.order.heading, checkoutBody(locale, formState({ standalone: true })), { checkout: true }));
    app.post(P.checkout, async (c) => {
      const f = (await c.req.parseBody()) as Record<string, string>;
      const destType = (["address", "office", "locker"].includes(f.destType ?? "") ? f.destType : "address") as DestType;
      const payment = (f.payment === "cod" ? "cod" : "card") as PaymentMethod;
      const values = { ...f, destType, payment };
      delete (values as Record<string, string>).cardNumber;
      delete (values as Record<string, string>).cardCvc;
      const base = { attemptId: /^[A-Za-z0-9_-]{8,64}$/.test(f.attemptId ?? "") ? f.attemptId! : uid("att"), values, standalone: true };
      const again = (o: Partial<OrderFormState>, status = 422) =>
        render(c, locale, "checkout", d.order.heading, checkoutBody(locale, formState({ ...base, ...o })), { checkout: true, status });

      if (f.action === "points") {
        const pts = destType === "address" ? null : findPoints(f.place ?? "", destType);
        return again({ points: pts }, 200);
      }
      if (payment === "card" && cfg.paymentMode === "stripe_test") return again({ formError: "card" });

      const r = shop.placeOrder({
        attemptId: base.attemptId,
        quoteId: f.quoteId ?? "",
        expectedTotalCents: Number(f.expectedTotal ?? 0),
        delivery: { type: destType, street: f.street, postcode: f.postcode, town: f.town, pointId: f.pointId },
        contact: { name: f.name, phone: f.phone, email: f.email },
        payment,
        locale,
        provider: "simulator",
        ageConfirmed: f.age === "1",
      });
      const pts = destType !== "address" && f.place ? findPoints(f.place, destType) : null;
      if (!r.ok) {
        if (r.code === "requote") return again({ requoteTotal: r.quote?.totalCents ?? null, values: { ...values, quoteId: r.quote?.id ?? "" }, points: pts }, 409);
        return again({ errors: r.fields ?? {}, formError: r.code === "validation" ? null : r.code, points: pts });
      }
      const order = r.order;
      if (payment === "card" && !["paid", "processing"].includes(order.payment.state)) {
        const ok = shop.ensureSellableReservation(order);
        if (!ok.ok) return again({ formError: ok.code });
        shop.createSimIntent(order);
        const conf = await shop.simConfirm(order, { card: { number: f.cardNumber ?? "", expiry: f.cardExpiry ?? "", cvc: f.cardCvc ?? "" } });
        if (!conf.ok) {
          const fields: Record<string, string> = conf.code === "card" ? { cardNumber: "card" } : {};
          return again({ formError: conf.code === "card" ? null : conf.code, errors: fields, points: pts });
        }
      }
      return c.redirect(orderPath(locale, order.ref, order.accessToken), 303);
    });

    /* Order status (capability URL: ref + secret token) */
    const orderBase = locale === "bg" ? "/poruchka" : "/en/order";
    const orderPage = (c: Context<Env>, o: Order, notice: string | null = null) => {
      const canCancel =
        ["requires_payment", "failed", "requires_action", "canceled"].includes(o.payment.state) && !["canceled", "expired"].includes(o.fulfilment.state)
          ? true
          : o.payment.state === "due_on_delivery" && ["allocated", "held"].includes(o.fulfilment.state);
      const body = orderBody(locale, o, {
        statusHref: orderPath(locale, o.ref, o.accessToken),
        withdrawalDeadline: shop.withdrawalDeadline(o),
        cancelAction: `${orderBase}/${o.ref}/cancel?k=${encodeURIComponent(o.accessToken)}`,
        canCancel,
        notice,
      });
      const challenge =
        o.payment.state === "requires_action" && o.payment.provider === "simulator"
          ? html`<div class="wrap measure no-print" style="padding-bottom:3rem"><div class="label"><h2 style="font-size:var(--s1)">${d.challenge.title}</h2><p>${d.challenge.body}</p>
            <form method="post" action="${orderBase}/${o.ref}/authenticate?k=${encodeURIComponent(o.accessToken)}" style="display:flex;gap:.5rem;margin-top:1rem">
            <button class="btn" name="pass" value="1">${d.challenge.approve}</button><button class="btn btn--quiet" name="pass" value="0">${d.challenge.fail}</button></form></div></div>`
          : "";
      c.header("Referrer-Policy", "no-referrer");
      return render(c, locale, "order", `${d.confirm.reference} ${o.ref}`, html`${body}${challenge}`, {
        altHref: orderPath(otherLocale(locale), o.ref, o.accessToken),
      });
    };
    app.get(`${orderBase}/:ref`, (c) => {
      shop.sweep();
      const o = shop.getOrder(c.req.param("ref"), c.req.query("k"));
      if (!o) return render(c, locale, "notfound", d.errors.orderNotFound, notFoundBody(locale), { status: 404 });
      return orderPage(c, o, c.req.query("n") === "canceled" ? d.confirm.canceledNote : null);
    });
    app.post(`${orderBase}/:ref/cancel`, (c) => {
      const o = shop.getOrder(c.req.param("ref"), c.req.query("k"));
      if (!o) return render(c, locale, "notfound", d.errors.orderNotFound, notFoundBody(locale), { status: 404 });
      shop.cancelOrder(o);
      return c.redirect(`${orderPath(locale, o.ref, o.accessToken)}&n=canceled`, 303);
    });
    app.post(`${orderBase}/:ref/authenticate`, async (c) => {
      const o = shop.getOrder(c.req.param("ref"), c.req.query("k"));
      if (!o) return render(c, locale, "notfound", d.errors.orderNotFound, notFoundBody(locale), { status: 404 });
      const f = await c.req.parseBody();
      await shop.simAuthenticate(o, f.pass === "1");
      return c.redirect(orderPath(locale, o.ref, o.accessToken), 303);
    });
  }

  /* ───────────────────────── JSON API ───────────────────────── */
  const loc = (v: unknown): Locale => (v === "en" ? "en" : "bg");
  const publicOrder = (o: Order) => ({ ref: o.ref, payState: o.payment.state, fulfilState: o.fulfilment.state, totalCents: o.totalCents, lotCode: o.fulfilment.lotCode });
  const orderPayload = (o: Order, locale: Locale) => {
    const statusUrl = orderPath(locale, o.ref, o.accessToken);
    return {
      order: publicOrder(o),
      statusUrl,
      token: o.accessToken,
      receiptHtml: receipt(locale, o, { statusHref: statusUrl, withdrawalDeadline: shop.withdrawalDeadline(o) }).value,
    };
  };

  app.post("/api/quote", async (c) => {
    const b = await c.req.json().catch(() => ({}));
    const locale = loc(b.locale);
    const payment = (["wallet", "card", "cod"].includes(b.payment) ? b.payment : "card") as PaymentMethod;
    const r = shop.quote({ type: b.destType, postcode: b.postcode, pointId: b.pointId, country: b.country }, payment);
    if (!r.ok) return c.json({ ok: false, code: r.code, message: errMsg(locale, r.code) }, 422);
    return c.json({ ok: true, quote: r.quote });
  });

  app.get("/api/points", (c) => {
    const locale = loc(c.req.query("locale"));
    const type = c.req.query("type") === "locker" ? "locker" : "office";
    const payment = (c.req.query("payment") === "cod" ? "cod" : "card") as PaymentMethod;
    const r = findPoints(c.req.query("q") ?? "", type);
    const d = t(locale);
    return c.json({
      count: r.points.length,
      countText: r.points.length ? d.order.pointsCount(r.points.length) : d.order.noPoints,
      html: r.points.map((p) => pointItem(d, locale, p, false, payment).value).join(""),
    });
  });

  app.get("/api/batch", (c) => {
    const locale = loc(c.req.query("locale"));
    const raw = c.req.query("lot") ?? "";
    const { code, lot } = shop.lookupLot(raw);
    if (consented(c)) shop.track(lot ? "batch_found" : "batch_not_found");
    return c.json({ found: !!lot, code, html: batchResult(t(locale), locale, code, lot, true).value });
  });

  app.post("/api/enquiries", async (c) => {
    const b = await c.req.json().catch(() => ({}));
    const locale = loc(b.locale);
    if (limited(`enq:${ip(c)}`, 20, 600_000)) return c.json({ ok: false, message: errMsg(locale, "generic") }, 429);
    const r = shop.submitEnquiry(b, locale);
    if (r.ok) return c.json({ ok: true });
    const d = t(locale);
    const fields = Object.fromEntries(
      Object.entries(r.fields).map(([k, v]) => [k, ((d.trade as Record<string, unknown>)[v] as string) ?? errMsg(locale, v)]),
    );
    return c.json({ ok: false, fields }, 422);
  });

  const fail = (c: Context, locale: Locale, r: { code: OrderError | string; fields?: Record<string, string>; quote?: unknown }, status = 422) =>
    c.json({ ok: false, code: r.code, message: errMsg(locale, r.code === "validation" ? "generic" : r.code), fields: fieldMsgs(locale, r.fields), quote: r.quote ?? null }, status as 422);

  app.post("/api/orders", async (c) => {
    const b = await c.req.json().catch(() => ({}));
    const locale = loc(b.locale);
    const payment = (["wallet", "card", "cod"].includes(b.payment) ? b.payment : "card") as PaymentMethod;
    const provider = payment === "cod" ? "none" : cfg.paymentMode;
    const r = shop.placeOrder({
      attemptId: String(b.attemptId ?? ""),
      quoteId: String(b.quoteId ?? ""),
      expectedTotalCents: Number(b.expectedTotalCents ?? 0),
      delivery: b.delivery ?? { type: "address" },
      contact: b.contact ?? {},
      payment,
      locale,
      provider,
      ageConfirmed: !!b.ageConfirmed,
    });
    if (!r.ok) return fail(c, locale, r, r.code === "requote" ? 409 : 422);
    const order = r.order;
    if (payment === "cod" || ["paid", "processing", "due_on_delivery"].includes(order.payment.state)) {
      return c.json({ ok: true, next: order.payment.state === "processing" ? "pending" : "done", ...orderPayload(order, locale) });
    }
    const ready = shop.ensureSellableReservation(order);
    if (!ready.ok) return fail(c, locale, ready);

    if (cfg.paymentMode === "stripe_test" && stripe) {
      try {
        const pi = await stripe.createIntent({ amountCents: order.totalCents, orderRef: order.ref, attempt: order.payment.attempts + 1, method: payment as "wallet" | "card", email: order.contact.email });
        shop.recordIntent(order, pi.id, "stripe_test");
        return c.json({ ok: true, next: "stripe_confirm", clientSecret: pi.client_secret, ...orderPayload(order, locale) });
      } catch {
        return fail(c, locale, { code: "generic" }, 502);
      }
    }

    shop.createSimIntent(order);
    const conf = await shop.simConfirm(order, payment === "card" ? { card: b.card ?? {} } : { outcome: b.sim?.outcome });
    if (!conf.ok) return fail(c, locale, conf, 402);
    return c.json({ ok: true, next: conf.next, ...orderPayload(order, locale) });
  });

  app.get("/api/orders/:ref", (c) => {
    shop.sweep();
    const locale = loc(c.req.query("locale"));
    const o = shop.getOrder(c.req.param("ref"), c.req.query("k"));
    if (!o) return c.json({ ok: false, message: errMsg(locale, "orderNotFound") }, 404);
    return c.json({ ok: true, ...orderPayload(o, locale) });
  });

  app.post("/api/orders/:ref/authenticate", async (c) => {
    const b = await c.req.json().catch(() => ({}));
    const locale = loc(b.locale);
    const o = shop.getOrder(c.req.param("ref"), b.k);
    if (!o) return c.json({ ok: false, message: errMsg(locale, "orderNotFound") }, 404);
    const r = await shop.simAuthenticate(o, !!b.pass);
    if (!r.ok) return fail(c, locale, r, 402);
    return c.json({ ok: true, next: "done", ...orderPayload(o, locale) });
  });

  app.post("/api/orders/:ref/sync", async (c) => {
    const b = await c.req.json().catch(() => ({}));
    const locale = loc(b.locale);
    const o = shop.getOrder(c.req.param("ref"), b.k);
    if (!o) return c.json({ ok: false, message: errMsg(locale, "orderNotFound") }, 404);
    if (stripe && o.payment.provider === "stripe_test" && o.payment.intentId) {
      try {
        const ev = intentStatusEvent(await stripe.retrieveIntent(o.payment.intentId));
        if (ev) shop.applyEvent(ev);
      } catch {
        /* keep current state; the webhook will follow */
      }
    }
    return c.json({ ok: true, ...orderPayload(o, locale) });
  });

  app.post("/api/orders/:ref/cancel", async (c) => {
    const b = await c.req.json().catch(() => ({}));
    const locale = loc(b.locale);
    const o = shop.getOrder(c.req.param("ref"), b.k);
    if (!o) return c.json({ ok: false, message: errMsg(locale, "orderNotFound") }, 404);
    const r = shop.cancelOrder(o);
    if (!r.ok) return fail(c, locale, r, 409);
    return c.json({ ok: true, ...orderPayload(o, locale) });
  });

  app.post("/api/metrics", async (c) => {
    if (!consented(c)) return c.body(null, 204);
    const b = await c.req.json().catch(() => ({}));
    shop.track(String(b.event ?? ""));
    return c.body(null, 204);
  });

  app.post("/api/metrics/timing", async (c) => {
    if (!consented(c)) return c.body(null, 204);
    const b = await c.req.json().catch(() => ({}));
    const ms = Number(b.ms);
    if (!Number.isFinite(ms) || ms <= 0 || ms > 30 * 60_000) return c.body(null, 400);
    const str = (v: unknown, max = 24) => String(v ?? "").replace(/[^a-z0-9_\-.]/gi, "").slice(0, max);
    shop.recordTiming(
      {
        path: str(b.path),
        mode: b.mode === "stripe_test" ? "stripe_test" : "simulator",
        ms: Math.round(ms),
        outcome: (["confirmed", "pending", "declined", "canceled", "error"].includes(b.outcome) ? b.outcome : "error") as "confirmed",
        warm: !!b.warm,
        connection: str(b.connection, 12),
        device: str(b.device, 12),
        sinceOrderButtonMs: Number.isFinite(Number(b.sinceOrderButtonMs)) ? Math.round(Number(b.sinceOrderButtonMs)) : null,
        firstInteractionMs: Number.isFinite(Number(b.firstInteractionMs)) ? Math.round(Number(b.firstInteractionMs)) : null,
      },
      typeof b.ref === "string" ? b.ref : undefined,
    );
    return c.body(null, 204);
  });

  /* ───────────────────────── Ops console ───────────────────────── */
  if (cfg.opsEnabled) {
    app.get("/preview/ops", (c) =>
      render(c, "en", "ops", "Preview operations", opsBody(shop, cfg, c.req.query("flash") ?? null, c.req.query("msg") ?? null), { altHref: "/preview/ops" }),
    );
    app.post("/preview/ops", async (c) => {
      const f = (await c.req.parseBody()) as Record<string, string>;
      let flash = "Done.";
      switch (f.op) {
        case "lot":
          shop.setLotStatus(f.code ?? "", (f.status ?? "released") as LotStatus);
          flash = `Lot ${f.code} → ${f.status}`;
          break;
        case "dispatch": {
          const r = shop.simulateDispatch(f.ref ?? "");
          flash = r.ok ? `Test booking ${r.bookingId} (not sent to a courier)` : `Not booked: ${r.code}`;
          break;
        }
        case "delivered": {
          const r = shop.simulateDelivered(f.ref ?? "");
          flash = r.ok ? `Marked delivered (simulated)` : `Not changed: ${r.code}`;
          break;
        }
        case "replay":
          flash = `Replayed last event: ${await shop.replayLastEvent(f.ref ?? "")}`;
          break;
        case "late":
          flash = `Late processing event: ${await shop.sendLateProcessing(f.ref ?? "")}`;
          break;
        case "sim":
          shop.setSim({
            duplicateEvents: f.duplicateEvents === "1",
            outOfOrderEvents: f.outOfOrderEvents === "1",
            pendingDelayMs: Math.max(0, Math.min(60_000, Number(f.pendingDelayMs) || 4000)),
            latencyMs: Math.max(0, Math.min(10_000, Number(f.latencyMs) || 0)),
          });
          flash = "Simulator settings saved.";
          break;
        case "reset":
          shop.reset();
          flash = "Preview data reset.";
          break;
      }
      return c.redirect(`/preview/ops?flash=${encodeURIComponent(flash)}`, 303);
    });
  }

  app.notFound((c) => {
    const locale: Locale = c.req.path.startsWith("/en") ? "en" : "bg";
    return render(c as Context<Env>, locale, "notfound", t(locale).notFound.title, notFoundBody(locale), { status: 404 });
  });

  return app;
}

export { totals, orderForm };
