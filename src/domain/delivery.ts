/**
 * Carrier-neutral delivery model with mock coverage.
 * A future adapter (Econt, Speedy, …) replaces `findPoints` and `priceFor` once a courier is contracted.
 */
import { delivery as cfg } from "../content/site.js";
import { pickupPoints, towns, type DestType, type PickupPoint, type Town } from "../content/seed.js";
import type { Locale } from "../content/types.js";
import type { PaymentMethod } from "./types.js";
import { isPostcode } from "./validation.js";

export type DeliveryError = "postcode" | "unsupportedArea" | "foreignAddress" | "point" | "pointUnavailable" | "codUnavailable";

export function townForPostcode(postcode: string): Town | undefined {
  const n = Number(postcode);
  return towns.find((t) => t.ranges.some(([a, b]) => n >= a && n <= b));
}

const norm = (s: string) => s.toLocaleLowerCase("bg").replace(/\s+/g, " ").trim();

/** Search by town name (either language, prefix match) or by 4-digit postcode. */
export function findPoints(query: string, type: Exclude<DestType, "address">): { town: Town | null; points: PickupPoint[] } {
  const q = norm(query);
  if (!q) return { town: null, points: [] };
  let town: Town | undefined;
  if (/^\d{4}$/.test(q)) town = townForPostcode(q);
  else town = towns.find((t) => norm(t.name.bg).startsWith(q) || norm(t.name.en).startsWith(q));
  if (!town) return { town: null, points: [] };
  return { town, points: pickupPoints.filter((p) => p.townId === town.id && p.type === type) };
}

export const pointById = (id: string) => pickupPoints.find((p) => p.id === id);

export function pointLabel(p: PickupPoint, locale: Locale) {
  return `${p.name[locale]}, ${p.address[locale]}`;
}

export interface PriceResult {
  ok: true;
  shippingCents: number;
  codFeeCents: number;
  codAvailable: boolean;
  postcode: string | null;
  pointId: string | null;
}

export function priceFor(
  dest: { type: DestType; postcode?: string; pointId?: string; country?: string },
  payment: PaymentMethod,
  opts: { commit?: boolean } = {},
): PriceResult | { ok: false; code: DeliveryError } {
  if (dest.country && dest.country !== cfg.country) return { ok: false, code: "foreignAddress" };

  if (dest.type === "address") {
    const pc = dest.postcode ?? "";
    if (!isPostcode(pc)) return { ok: false, code: "postcode" };
    if (pc === cfg.unsupportedTestPostcode) return { ok: false, code: "unsupportedArea" };
    const codFeeCents = payment === "cod" ? cfg.codFeeCents : 0;
    return { ok: true, shippingCents: cfg.feesCents.address, codFeeCents, codAvailable: true, postcode: pc, pointId: null };
  }

  if (!dest.pointId) return { ok: false, code: "point" };
  const p = pointById(dest.pointId);
  if (!p || p.type !== dest.type || !p.active) return { ok: false, code: "pointUnavailable" };
  if (opts.commit && p.failsOnCommit) return { ok: false, code: "pointUnavailable" };
  if (payment === "cod" && !p.cod) return { ok: false, code: "codUnavailable" };
  return {
    ok: true,
    shippingCents: cfg.feesCents[dest.type],
    codFeeCents: payment === "cod" ? cfg.codFeeCents : 0,
    codAvailable: p.cod,
    postcode: null,
    pointId: p.id,
  };
}
