/**
 * Field validation shared by the server, the no-JS form handler and the browser.
 * Returns i18n error keys (see `errors` in the dictionaries).
 */
import type { Contact, DeliveryInput } from "./types.js";

export type FieldErrors = Record<string, string>;

export const clean = (v: unknown, max = 200) =>
  (typeof v === "string" ? v : "").replace(/[\u0000-\u001f\u007f]/g, " ").trim().slice(0, max);

/** Normalise a Bulgarian phone number to +359XXXXXXXXX, or return null. */
export function normalisePhone(raw: string): string | null {
  const digits = raw.replace(/[\s\-().\/]/g, "");
  let n = digits;
  if (n.startsWith("00359")) n = "+" + n.slice(2);
  if (n.startsWith("0")) n = "+359" + n.slice(1);
  if (n.startsWith("359")) n = "+" + n;
  return /^\+359[2-9]\d{7,8}$/.test(n) ? n : null;
}

export const isEmail = (s: string) => /^[^\s@]{1,64}@[^\s@]{1,255}\.[^\s@]{2,}$/.test(s);
export const isPostcode = (s: string) => /^[1-9]\d{3}$/.test(s);

export function validateContact(input: Partial<Contact>): { contact: Contact; errors: FieldErrors } {
  const errors: FieldErrors = {};
  const name = clean(input.name, 80);
  const phoneRaw = clean(input.phone, 30);
  const email = clean(input.email, 254).toLowerCase();
  if (name.length < 2 || !/\s/.test(name)) errors.name = "name";
  const phone = normalisePhone(phoneRaw);
  if (!phone) errors.phone = "phone";
  if (!isEmail(email)) errors.email = "email";
  return { contact: { name, phone: phone ?? phoneRaw, email }, errors };
}

export function validateDeliveryFields(input: DeliveryInput): { delivery: DeliveryInput; errors: FieldErrors } {
  const errors: FieldErrors = {};
  const d: DeliveryInput = {
    type: input.type,
    postcode: clean(input.postcode, 4),
    town: clean(input.town, 60),
    street: clean(input.street, 120),
    pointId: clean(input.pointId, 20),
    country: clean(input.country, 2).toUpperCase() || "BG",
  };
  if (d.type === "address") {
    if (!d.street || d.street.length < 3) errors.street = "street";
    if (!isPostcode(d.postcode ?? "")) errors.postcode = "postcode";
    if (!d.town) errors.town = "town";
  } else if (!d.pointId) {
    errors.pointId = "point";
  }
  return { delivery: d, errors };
}

/** Luhn check for the card simulator's client- and server-side validation. */
export function luhn(num: string): boolean {
  const s = num.replace(/\D/g, "");
  if (s.length < 12 || s.length > 19) return false;
  let sum = 0;
  let dbl = false;
  for (let i = s.length - 1; i >= 0; i--) {
    let d = Number(s[i]);
    if (dbl) {
      d *= 2;
      if (d > 9) d -= 9;
    }
    sum += d;
    dbl = !dbl;
  }
  return sum % 10 === 0;
}
