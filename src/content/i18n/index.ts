import type { Locale } from "../types.js";
import { bg, type Dict } from "./bg.js";
import { en } from "./en.js";

export const dictionaries: Record<Locale, Dict> = { bg, en };
export const t = (locale: Locale): Dict => dictionaries[locale];
export type { Dict };
