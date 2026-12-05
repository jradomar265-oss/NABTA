import { createHmac, timingSafeEqual } from "node:crypto";

/** Seconds a signed delivery stays valid. Redelivery is signed again, and event IDs stop replays. */
export const SIGNATURE_TOLERANCE_SECONDS = 300;

/**
 * Verifies a Paddle-Signature header ("ts=<unix>;h1=<hex>") over the raw body:
 * HMAC-SHA256 of `${ts}:${rawBody}` keyed with the notification destination secret.
 */
export function verifyPaddleSignature(
  rawBody: string,
  header: string | null,
  secret: string,
  nowSeconds = Math.floor(Date.now() / 1000),
): { ok: true } | { ok: false; reason: string } {
  if (!header) return { ok: false, reason: "missing signature" };
  const parts = Object.fromEntries(
    header.split(";").map((part) => {
      const index = part.indexOf("=");
      return [part.slice(0, index).trim(), part.slice(index + 1).trim()];
    }),
  );
  const ts = Number(parts.ts);
  const h1 = parts.h1;
  if (!Number.isInteger(ts) || !h1 || !/^[0-9a-f]{64}$/i.test(h1)) return { ok: false, reason: "malformed signature" };
  if (Math.abs(nowSeconds - ts) > SIGNATURE_TOLERANCE_SECONDS) return { ok: false, reason: "signature too old" };

  const expected = createHmac("sha256", secret).update(`${ts}:${rawBody}`).digest();
  const given = Buffer.from(h1, "hex");
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) return { ok: false, reason: "signature mismatch" };
  return { ok: true };
}
