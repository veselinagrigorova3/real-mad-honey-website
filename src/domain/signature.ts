/**
 * Webhook signature scheme compatible with Stripe's `Stripe-Signature` header:
 *   t=<unix seconds>,v1=<hex HMAC-SHA256 of "<t>.<raw body>">
 * Used for real Stripe test webhooks and for the simulator, so both travel the same verified path.
 */
import { hmacHex, safeEqual } from "./util.js";

export async function signPayload(secret: string, payload: string, t = Math.floor(Date.now() / 1000)) {
  return `t=${t},v1=${await hmacHex(secret, `${t}.${payload}`)}`;
}

export async function verifySignature(
  secret: string,
  payload: string,
  header: string | null | undefined,
  toleranceSec = 300,
  nowSec = Math.floor(Date.now() / 1000),
): Promise<boolean> {
  if (!header) return false;
  const parts = header.split(",").map((p) => p.trim().split("=") as [string, string]);
  const t = Number(parts.find(([k]) => k === "t")?.[1]);
  const sigs = parts.filter(([k]) => k === "v1").map(([, v]) => v);
  if (!Number.isFinite(t) || !sigs.length) return false;
  if (Math.abs(nowSec - t) > toleranceSec) return false;
  const expected = await hmacHex(secret, `${t}.${payload}`);
  return sigs.some((s) => safeEqual(s, expected));
}
