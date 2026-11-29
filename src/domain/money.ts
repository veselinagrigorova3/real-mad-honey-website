import type { Locale } from "../content/types.js";

const fmt: Record<Locale, Intl.NumberFormat> = {
  bg: new Intl.NumberFormat("bg-BG", { style: "currency", currency: "EUR" }),
  en: new Intl.NumberFormat("en-IE", { style: "currency", currency: "EUR" }),
};

/** Integer euro cents → "35,00 €" (bg) or "€35.00" (en). */
export function money(cents: number, locale: Locale): string {
  if (!Number.isInteger(cents)) throw new Error(`money() expects integer cents, got ${cents}`);
  return fmt[locale].format(cents / 100).replace(/ /g, " ");
}

/** Price per kilogram for a net mass in grams (EU unit-price indication). */
export function unitPricePerKg(cents: number, grams: number): number {
  return Math.round((cents * 1000) / grams);
}

const dateFmt: Record<Locale, Intl.DateTimeFormat> = {
  bg: new Intl.DateTimeFormat("bg-BG", { timeZone: "Europe/Sofia", dateStyle: "long", timeStyle: "medium" }),
  en: new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Sofia", dateStyle: "long", timeStyle: "medium" }),
};
const dayFmt: Record<Locale, Intl.DateTimeFormat> = {
  bg: new Intl.DateTimeFormat("bg-BG", { timeZone: "Europe/Sofia", dateStyle: "long" }),
  en: new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Sofia", dateStyle: "long" }),
};

export const dateTime = (iso: string, locale: Locale) => dateFmt[locale].format(new Date(iso)) + (locale === "bg" ? " ч." : "");
export const day = (iso: string, locale: Locale) => dayFmt[locale].format(new Date(iso));

/** "2029-06" → "06/2029" */
export const monthYear = (ym: string) => {
  const [y, m] = ym.split("-");
  return `${m}/${y}`;
};
