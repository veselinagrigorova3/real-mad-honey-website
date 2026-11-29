import type { Locale } from "./types.js";

/** Page identifiers and their language-specific paths. The home page is the product page. */
export const pageIds = [
  "home",
  "info",
  "batch",
  "delivery",
  "distributors",
  "checkout",
  "withdraw",
  "legal",
  "terms",
  "privacy",
  "accessibility",
] as const;
export type PageId = (typeof pageIds)[number];

export const paths: Record<Locale, Record<PageId, string>> = {
  bg: {
    home: "/",
    info: "/produkt-i-bezopasnost",
    batch: "/proverka-na-partida",
    delivery: "/dostavka-i-vrashtane",
    distributors: "/za-distributori",
    checkout: "/poruchka",
    withdraw: "/otkaz",
    legal: "/targovets",
    terms: "/obshti-usloviya",
    privacy: "/poveritelnost",
    accessibility: "/dostapnost",
  },
  en: {
    home: "/en/",
    info: "/en/product-and-safety",
    batch: "/en/batch-check",
    delivery: "/en/delivery-and-returns",
    distributors: "/en/distributors",
    checkout: "/en/checkout",
    withdraw: "/en/withdrawal",
    legal: "/en/seller",
    terms: "/en/terms",
    privacy: "/en/privacy",
    accessibility: "/en/accessibility",
  },
};

export const orderPath = (locale: Locale, ref: string, token: string) =>
  `${locale === "bg" ? "/poruchka" : "/en/order"}/${encodeURIComponent(ref)}?k=${encodeURIComponent(token)}`;

export const batchReportPath = (locale: Locale, code: string) =>
  `${locale === "bg" ? "/proverka-na-partida" : "/en/batch-check"}/${encodeURIComponent(code)}/document`;

export const path = (locale: Locale, id: PageId) => paths[locale][id];

export function otherLocale(locale: Locale): Locale {
  return locale === "bg" ? "en" : "bg";
}
