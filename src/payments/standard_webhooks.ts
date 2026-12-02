import { createHmac, timingSafeEqual } from "node:crypto";

// Pey signs webhooks with Standard Webhooks (https://docs.pey.mx/docs/webhooks/introduction/,
// spec: https://github.com/standard-webhooks/standard-webhooks/blob/main/spec/standard-webhooks.md).
//   signed content = `${webhook-id}.${webhook-timestamp}.${raw body}`
//   key            = base64-decode(secret without the "whsec_" prefix)
//   signature      = base64(HMAC-SHA256(key, signed content)), header "webhook-signature: v1,<sig> [v1,<sig2> ...]"
// Implemented here without a dependency so it is auditable; tested against the spec's published vector.

export const DEFAULT_TOLERANCE_S = 5 * 60;

export class WebhookVerificationError extends Error {}

export function verifyStandardWebhook(
  secret: string,
  rawBody: string,
  headers: { id: string | null; timestamp: string | null; signature: string | null },
  nowSeconds = Math.floor(Date.now() / 1000),
  toleranceS = DEFAULT_TOLERANCE_S,
): { id: string; timestamp: number } {
  const { id, timestamp, signature } = headers;
  if (!id || !timestamp || !signature) throw new WebhookVerificationError("missing webhook-id, webhook-timestamp or webhook-signature");
  if (!/^\d{1,12}$/.test(timestamp)) throw new WebhookVerificationError("bad timestamp");
  const ts = Number(timestamp);
  if (Math.abs(nowSeconds - ts) > toleranceS) throw new WebhookVerificationError("timestamp outside tolerance");
  const key = Buffer.from(secret.startsWith("whsec_") ? secret.slice(6) : secret, "base64");
  if (key.length === 0) throw new WebhookVerificationError("empty secret");
  const expected = createHmac("sha256", key).update(`${id}.${timestamp}.${rawBody}`).digest();
  for (const part of signature.split(" ")) {
    const [ver, sig] = part.split(",", 2);
    if (ver !== "v1" || !sig) continue;
    const got = Buffer.from(sig, "base64");
    if (got.length === expected.length && timingSafeEqual(got, expected)) return { id, timestamp: ts };
  }
  throw new WebhookVerificationError("no matching signature");
}

/** For tests and local fixtures only: produce a header the way a sender would. */
export function signStandardWebhook(secret: string, id: string, timestamp: number, rawBody: string): string {
  const key = Buffer.from(secret.startsWith("whsec_") ? secret.slice(6) : secret, "base64");
  return "v1," + createHmac("sha256", key).update(`${id}.${timestamp}.${rawBody}`).digest("base64");
}
