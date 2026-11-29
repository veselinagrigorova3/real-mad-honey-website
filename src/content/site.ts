/**
 * Editable business configuration for the private concept.
 *
 * Everything here is DEMO data until Filip approves the real values. Keep these rules:
 *  - Unknown and zero are different: use `null` for "not yet known".
 *  - Real phone / WhatsApp / e-mail values are only bound when `approved: true`.
 *    The Amsterdam supplier's phone and address belong to the supplier and must not be used here.
 *  - The fixture price is an internal test price, not a retail price.
 */
import type { Localized } from "./types.js";

export const PREVIEW = true as const;

export const seller = {
  approved: false,
  legalName: { bg: "Търговец: предстои потвърждение (демо)", en: "Seller: to be confirmed (demo)" } as Localized,
  registration: null as string | null, // ЕИК / VAT number once confirmed
  address: null as Localized | null,
  foodRegistration: null as string | null, // regional food safety directorate registration (service 3181)
};

export const contacts = {
  /** Bind real details only after approval. While false, actions show a preview explanation. */
  approved: false,
  phoneDisplay: "+359 XX XXX XXXX",
  phoneE164: null as string | null, // e.g. "+359888123456" once approved
  whatsappE164: null as string | null,
  tradeEmail: null as string | null,
  supportEmail: null as string | null,
  whatsappGreeting: {
    bg: "Здравейте, интересувам се от дистрибуция на Real Mad Honey.",
    en: "Hello, I'm interested in distributing Real Mad Honey.",
  } as Localized,
};

export const product = {
  sku: "NP-50-DEMO",
  brandIdentifier: "Real Mad Honey", // internal identifier; sales name awaits legal review
  salesName: {
    approved: false,
    bg: "Наименование за продажба: предстои одобрение",
    en: "Sales name: awaiting approval",
  },
  netMassGrams: 50,
  countryOfHarvest: { bg: "Непал", en: "Nepal" } as Localized,
  /** Integer euro cents. Internal test price only — the public price awaits wholesale terms. */
  itemPriceCents: 3500,
  priceIsTest: true,
  /** "sellable" | "not_sellable" | "unknown" — unknown blocks ordering just like not_sellable. */
  sellableStatus: "sellable" as "sellable" | "not_sellable" | "unknown",
  maxQuantity: 1,
};

/** Checks that must appear in BOTH checkout paths if legal review requires them. */
export const requiredChecks = {
  ageConfirmation: false,
};

export const delivery = {
  country: "BG",
  feesCents: { address: 400, office: 350, locker: 300 },
  codFeeCents: 120,
  quoteTtlMinutes: 20,
  reservationMinutes: 15,
  /** Postcode used to exercise the "no service" path in tests and usability sessions. */
  unsupportedTestPostcode: "9999",
};

export const fixture = {
  orderRefPrefix: "T",
  lotExample: "DEMO-NP-050",
};
