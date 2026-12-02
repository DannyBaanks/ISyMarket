import { expect, test } from "bun:test";
import { signStandardWebhook, verifyStandardWebhook } from "../src/payments/standard_webhooks";

// Published example from the Standard Webhooks spec / reference libraries.
const SECRET = "whsec_MfKQ9r8GKYqrTwjUPD8ILPZIo2LaLaSw";
const ID = "msg_p5jXN8AQM9LWM0D4loKWxJek";
const TS = 1614265330;
const BODY = '{"test": 2432232314}';
const EXPECTED = "v1,g0hM9SsE+OTPJTGt/tmIKtSyZlE3uFJELVlNIOLJ1OE=";

test("matches the Standard Webhooks reference vector", () => {
  expect(signStandardWebhook(SECRET, ID, TS, BODY)).toBe(EXPECTED);
  expect(verifyStandardWebhook(SECRET, BODY, { id: ID, timestamp: String(TS), signature: EXPECTED }, TS)).toEqual({ id: ID, timestamp: TS });
});

test("rejects tampered body, wrong secret, old timestamp, missing headers", () => {
  const hdr = { id: ID, timestamp: String(TS), signature: EXPECTED };
  expect(() => verifyStandardWebhook(SECRET, BODY.replace("2432", "9999"), hdr, TS)).toThrow(/no matching/);
  expect(() => verifyStandardWebhook("whsec_" + Buffer.from("other").toString("base64"), BODY, hdr, TS)).toThrow(/no matching/);
  expect(() => verifyStandardWebhook(SECRET, BODY, hdr, TS + 301)).toThrow(/tolerance/);
  expect(() => verifyStandardWebhook(SECRET, BODY, { ...hdr, signature: null }, TS)).toThrow(/missing/);
});

test("accepts any one valid signature among several (secret rotation)", () => {
  const sig = `v1,AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA= ${EXPECTED}`;
  expect(verifyStandardWebhook(SECRET, BODY, { id: ID, timestamp: String(TS), signature: sig }, TS).id).toBe(ID);
});
