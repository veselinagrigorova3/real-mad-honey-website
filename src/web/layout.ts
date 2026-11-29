import { t, type Dict } from "../content/i18n/index.js";
import { path, type PageId } from "../content/routes.js";
import { product } from "../content/site.js";
import type { Locale } from "../content/types.js";
import { money } from "../domain/money.js";
import { assets } from "./assets.js";
import { html, raw, type Raw } from "./html.js";

export interface LayoutOpts {
  locale: Locale;
  pageId: PageId | "order" | "gate" | "ops" | "notfound" | "report";
  title: string;
  altHref: string;
  nonce: string;
  css: string;
  body: Raw;
  boot?: Record<string, unknown>;
  scripts?: Array<"main" | "checkout">;
  stripe?: boolean;
  bare?: boolean; // gate page: no header/footer navigation
  showSticky?: boolean;
}

export const icons = {
  alert: raw(
    `<svg class="safety__icon" viewBox="0 0 20 20" aria-hidden="true"><path d="M10 2.2 18.4 17H1.6L10 2.2Z" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/><path d="M10 7.5v4.6" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/><circle cx="10" cy="14.6" r="1" fill="currentColor"/></svg>`,
  ),
  check: raw(`<svg viewBox="0 0 20 20" aria-hidden="true"><path d="m4.5 10.5 3.5 3.5 7.5-8" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>`),
  clock: raw(`<svg viewBox="0 0 20 20" aria-hidden="true"><circle cx="10" cy="10" r="7" fill="none" stroke="currentColor" stroke-width="2"/><path d="M10 6v4.3l2.8 1.7" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>`),
  play: raw(`<svg viewBox="0 0 12 12" aria-hidden="true"><path d="M3 1.8v8.4L10 6z" fill="currentColor"/></svg>`),
  wallet: raw(`<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="2.5" y="5.5" width="19" height="14" rx="3" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M2.5 9.5h19" stroke="currentColor" stroke-width="1.8"/><circle cx="17" cy="14.5" r="1.4" fill="currentColor"/></svg>`),
};

function header(d: Dict, locale: Locale, altHref: string) {
  return html`<header class="site-header"><div class="ribbon" role="note">${d.preview.ribbon}</div><div class="wrap">
    <a class="wordmark" href="${path(locale, "home")}">${d.meta.siteName}<span class="sr-only">, ${d.nav.home}</span></a>
    <nav class="lang" aria-label="${d.nav.language}">
      ${locale === "bg" ? html`<span aria-current="true" lang="bg">BG</span>` : html`<a href="${altHref}" lang="bg" hreflang="bg" data-lang-switch><span class="sr-only">${t("en").nav.switchLabel}: </span>BG</a>`}
      ${locale === "en" ? html`<span aria-current="true" lang="en">EN</span>` : html`<a href="${altHref}" lang="en" hreflang="en" data-lang-switch><span class="sr-only">${t("bg").nav.switchLabel}: </span>EN</a>`}
    </nav>
    <a class="header-trade" href="${path(locale, "distributors")}" data-track="trade_click_form">${d.nav.distributors}</a>
  </div></header>`;
}

function footer(d: Dict, locale: Locale) {
  const p = (id: PageId) => path(locale, id);
  return html`<footer class="site-footer"><div class="wrap">
    <div>
      <p class="footer-word">${d.meta.siteName}</p>
      <p class="fine">${d.nav.footerNote}</p>
      <p class="fine">${d.preview.ribbon}</p>
    </div>
    <ul>
      <li><a href="${p("info")}">${d.nav.productInfo}</a></li>
      <li><a href="${p("batch")}">${d.nav.batch}</a></li>
      <li><a href="${p("delivery")}">${d.nav.delivery}</a></li>
      <li><a href="${p("distributors")}">${d.nav.distributors}</a></li>
    </ul>
    <ul>
      <li><a href="${p("withdraw")}">${d.nav.withdraw}</a></li>
      <li><a href="${p("legal")}">${d.nav.legal}</a></li>
      <li><a href="${p("terms")}">${d.nav.terms}</a></li>
      <li><a href="${p("privacy")}">${d.nav.privacy}</a></li>
      <li><a href="${p("accessibility")}">${d.nav.accessibility}</a></li>
      <li><button type="button" class="link-btn" data-consent-open>${d.nav.cookieSettings}</button></li>
    </ul>
  </div></footer>`;
}

function consentBar(d: Dict) {
  return html`<div class="consent" id="consent" role="region" aria-label="${d.nav.cookieSettings}" hidden>
    <p>${d.consent.text}</p>
    <div class="consent__actions">
      <button type="button" class="btn btn--quiet" data-consent="denied">${d.consent.decline}</button>
      <button type="button" class="btn" data-consent="granted">${d.consent.accept}</button>
    </div>
  </div>`;
}

function stickyBar(d: Dict, locale: Locale) {
  return html`<div class="sticky" id="sticky" aria-hidden="true">
    <div class="sticky__text"><span>${d.sticky.label}</span><span class="sticky__price" data-sticky-price>${money(product.itemPriceCents, locale)}</span></div>
    <a class="btn" href="#order" data-order-cta tabindex="-1">${d.sticky.action}</a>
  </div>`;
}

const FONT_PRELOADS: Record<Locale, string[]> = {
  bg: ["spectral-500-latin", "spectral-500-cyrillic", "sourcesans3-cyrillic", "sourcesans3-latin"],
  en: ["spectral-500-latin", "sourcesans3-latin"],
};

export function layout(o: LayoutOpts): string {
  const d = t(o.locale);
  const scripts = o.scripts ?? ["main"];
  const boot = o.boot ? JSON.stringify(o.boot).replace(/</g, "\\u003c") : null;
  return (
    "<!doctype html>" +
    html`<html lang="${d.meta.htmlLang}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>${o.title} · ${d.meta.titleSuffix}</title>
<meta name="robots" content="noindex, nofollow, noarchive, nosnippet">
<meta name="description" content="${d.meta.description}">
<meta name="theme-color" content="#F7F2E8">
<meta name="referrer" content="strict-origin-when-cross-origin">
<link rel="icon" href="/favicon.svg" type="image/svg+xml">
${FONT_PRELOADS[o.locale].map((f) => html`<link rel="preload" href="/fonts/${f}.woff2" as="font" type="font/woff2" crossorigin>`)}
${o.stripe ? html`<link rel="preconnect" href="https://js.stripe.com">` : ""}
<style nonce="${o.nonce}">${raw(o.css)}</style>
${scripts.map((s) => html`<script type="module" src="${assets[s]}" nonce="${o.nonce}"></script>`)}
</head>
<body data-page="${o.pageId}" data-locale="${o.locale}">
<a class="skip" href="#main">${d.nav.skip}</a>
${o.bare ? html`<header><div class="ribbon" role="note">${d.preview.ribbon}</div></header>` : header(d, o.locale, o.altHref)}
<main id="main" tabindex="-1">${o.body}</main>
${o.bare ? "" : footer(d, o.locale)}
${o.bare ? "" : consentBar(d)}
${o.showSticky ? stickyBar(d, o.locale) : ""}
${boot ? html`<script type="application/json" id="boot" nonce="${o.nonce}">${raw(boot)}</script>` : ""}
</body>
</html>`.value
  );
}
