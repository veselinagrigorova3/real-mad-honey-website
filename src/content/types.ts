export type Locale = "bg" | "en";
export const LOCALES: readonly Locale[] = ["bg", "en"] as const;
export type Localized = Record<Locale, string>;
