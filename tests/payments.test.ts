import { expect, test } from "bun:test";
import { Webhook } from "standardwebhooks";
import { verifyChain } from "../src/core/audit";
import { canonical, sha256Hex } from "../src/core/util";
import { FixturePeyClient } from "../src/payments/fixture_pey";
import { handlePeyWebhook, pinPaymentsMode, type PaymentsConfig } from "../src/payments/payments";
import { parseProviderPayoutKyc, provePayoutOwnership, resolvePayoutEligibility } from "../src/payments/payout_policy";
import { signStandardWebhook, verifyStandardWebhook } from "../src/payments/standard_webhooks";
import { activeContract, harness } from "./helpers";

const SECRET = "whsec_" + Buffer.from("isymarket-test-secret-0123456789").toString("base64");

function setup(opts: Partial<PaymentsConfig> = {}) {
  const pey = new FixturePeyClient();
  const cfg: PaymentsConfig = { mode: "fixture", client: pey, webhookSecret: SECRET, accountOwnerHandle: null, platformAuthorized: false, qrExpirationS: 900, ...opts };
  const h = harness(cfg);
  return { h, pey, cfg };
}

/** An ACTIVE contract whose work is ACCEPTED; the seller is made the pey account owner. */
async function acceptedContract(env: ReturnType<typeof setup>) {
  const s = await activeContract(env.h);
  const d = await s.seller.call("POST", `/v1/contracts/${s.contractId}/deliveries`, { content: "letra" });
  await s.buyer.call("POST", `/v1/deliveries/${d.json.delivery_id}/decision`, { decision: "ACCEPT", terms_hash: s.termsHash });
  const handle = (env.h.db.query("SELECT handle FROM users WHERE id = ?").get(s.seller.id) as { handle: string }).handle;
  env.cfg.accountOwnerHandle = handle;
  return s;
}

const post = (env: ReturnType<typeof setup>, hook: { body: string; headers: Headers }) =>
  env.h.app(new Request("http://t/v1/webhooks/pey", { method: "POST", headers: hook.headers, body: hook.body })).then(async (r) => ({ status: r.status, json: await r.json() }));

test("our verifier agrees with the official standardwebhooks library in both directions", () => {
  const wh = new Webhook(SECRET);
  const body = JSON.stringify({ type: "codi.qr.payment_received", amount: 450 });
  const ts = new Date();
  const theirs = wh.sign("msg_abc123", ts, body);
  const secs = Math.floor(ts.getTime() / 1000);
  expect(signStandardWebhook(SECRET, "msg_abc123", secs, body)).toBe(theirs);
  expect(verifyStandardWebhook(SECRET, body, { id: "msg_abc123", timestamp: String(secs), signature: theirs }).id).toBe("msg_abc123");
  const ours = signStandardWebhook(SECRET, "msg_x", secs, body);
  expect(() => wh.verify(body, { "webhook-id": "msg_x", "webhook-timestamp": String(secs), "webhook-signature": ours })).not.toThrow();
});

test("QR happy path: accepted -> QR -> signed webhook -> pey says PAID -> CONFIRMED, contract CLOSED, receipt", async () => {
  const env = setup();
  const s = await acceptedContract(env);
  const p = await s.buyer.call("POST", `/v1/contracts/${s.contractId}/payments`, { method: "QR" });
  expect(p.status).toBe(201);
  expect(p.json.status).toBe("REQUESTED");
  expect(p.json.live).toBe(false);
  expect(p.json.amount_cents).toBe(45000);
  expect(p.json.payout_route).toBe("OWN_ACCOUNT");
  const qr = env.pey.qrs.get(p.json.pey_qr_id)!;
  expect(qr.metadata).toEqual({ payment_request_id: p.json.id, contract_id: s.contractId, contract_version: "1", terms_hash: s.termsHash });
  expect(qr.expirationS).toBeGreaterThanOrEqual(360);
  expect(env.h.db.query("SELECT COUNT(*) AS n FROM events WHERE type = 'payment.request_ready' AND entity_id = ?").get(s.contractId)).toEqual({ n: 1 });

  const hook = env.pey.payQr(p.json.pey_qr_id, SECRET);
  const r = await post(env, hook);
  expect(r.json.outcome).toBe("CONFIRMED");
  const after = await s.buyer.call("GET", `/v1/payments/${p.json.id}`);
  expect(after.json.status).toBe("CONFIRMED");
  expect((await s.buyer.call("GET", `/v1/contracts/${s.contractId}`)).json.status).toBe("CLOSED");

  const rc = await s.seller.call("GET", `/v1/payments/${p.json.id}/receipt`);
  expect(rc.json.receipt.pey.transaction_id).toBe(hook.transactionId);
  expect(sha256Hex(canonical(rc.json.receipt))).toBe(rc.json.receipt_sha256);
  expect(rc.json.receipt.live).toBe(false);
  expect(env.h.db.query("SELECT status FROM webhook_receipts WHERE webhook_id = ?").get(hook.headers.get("webhook-id"))).toEqual({ status: "PROCESSED" });
  expect(env.h.db.query("SELECT COUNT(*) AS n FROM events WHERE type = 'webhook.processed' AND entity_id = ?").get(hook.headers.get("webhook-id"))).toEqual({ n: 1 });
  expect(verifyChain(env.h.db).ok).toBe(true);
});

test("push notification path confirms through GET /transaction", async () => {
  const env = setup();
  const s = await acceptedContract(env);
  expect((await s.buyer.call("POST", `/v1/contracts/${s.contractId}/payments`, { method: "PN", phone_number: "55123" })).status).toBe(400);
  const p = await s.buyer.call("POST", `/v1/contracts/${s.contractId}/payments`, { method: "PN", phone_number: "5512345678" });
  expect(p.json.pey_transaction_id).toBeTruthy();
  const r = await post(env, env.pey.payPn(p.json.pey_transaction_id, SECRET));
  expect(r.json.outcome).toBe("CONFIRMED");
});

test("forged, altered, stale and unsigned webhooks are refused and change nothing", async () => {
  const env = setup();
  const s = await acceptedContract(env);
  const p = await s.buyer.call("POST", `/v1/contracts/${s.contractId}/payments`, {});
  const hook = env.pey.payQr(p.json.pey_qr_id, SECRET);
  // wrong secret
  const forged = env.pey.webhook(JSON.parse(hook.body), "whsec_" + Buffer.from("attacker").toString("base64"));
  expect((await post(env, forged)).status).toBe(401);
  // body altered after signing
  expect((await post(env, { body: hook.body.replace('"amount":450', '"amount":1'), headers: hook.headers })).status).toBe(401);
  // replayed outside the tolerance window
  const old = env.pey.webhook(JSON.parse(hook.body), SECRET, undefined, Math.floor(Date.now() / 1000) - 3600);
  expect((await post(env, old)).status).toBe(401);
  // no signature
  expect((await post(env, { body: hook.body, headers: new Headers({ "content-type": "application/json" }) })).status).toBe(401);
  expect((await s.buyer.call("GET", `/v1/payments/${p.json.id}`)).json.status).toBe("REQUESTED");
});

test("a correctly signed webhook still cannot confirm a payment pey does not report as PAID", async () => {
  const env = setup();
  const s = await acceptedContract(env);
  const p = await s.buyer.call("POST", `/v1/contracts/${s.contractId}/payments`, {});
  // attacker-controlled or buggy event pointing at a transaction pey does not have
  const fake = env.pey.webhook({ type: "codi.qr.payment_received", codiQrId: p.json.pey_qr_id, transactionId: "01FAKE", amount: 450 }, SECRET);
  expect((await post(env, fake)).json.outcome).toBe("REJECTED");
  // a real transaction that belongs to a different QR
  const otherQr = await env.pey.createQr({ amountCents: 45000, concept: "x", expirationS: 900, numRef: "1", metadata: {} });
  const otherHook = env.pey.payQr(otherQr.id, SECRET);
  const spoof = env.pey.webhook({ ...JSON.parse(otherHook.body), codiQrId: p.json.pey_qr_id }, SECRET);
  expect((await post(env, spoof)).json.outcome).toBe("REJECTED");
  const after = await s.buyer.call("GET", `/v1/payments/${p.json.id}`);
  expect(after.json.status).toBe("REQUESTED");
  expect(after.json.anomalies.map((a: any) => a.kind)).toEqual(["TRANSACTION_NOT_FOUND", "TRANSACTION_MISMATCH"]);
});

test("PENDING transactions wait; refresh confirms once pey says PAID", async () => {
  const env = setup();
  const s = await acceptedContract(env);
  const p = await s.buyer.call("POST", `/v1/contracts/${s.contractId}/payments`, { method: "PN", phone_number: "5512345678" });
  const tx = p.json.pey_transaction_id;
  const early = env.pey.webhook({ type: "codi.pn.payment_received", transactionId: tx, amount: 450 }, SECRET);
  expect((await post(env, early)).json.outcome).toBe("PENDING");
  expect((await s.buyer.call("GET", `/v1/payments/${p.json.id}`)).json.status).toBe("AWAITING_BANK");
  env.pey.payPn(tx, SECRET); // bank settles; the webhook is "lost"
  const r = await s.seller.call("POST", `/v1/payments/${p.json.id}/refresh`, {});
  expect(r.json.status).toBe("CONFIRMED");
});

test("webhook replay is idempotent; a second payment of the same QR is an anomaly, not a balance", async () => {
  const env = setup();
  const s = await acceptedContract(env);
  const p = await s.buyer.call("POST", `/v1/contracts/${s.contractId}/payments`, {});
  const hook = env.pey.payQr(p.json.pey_qr_id, SECRET);
  expect((await post(env, hook)).json.outcome).toBe("CONFIRMED");
  expect((await post(env, hook)).json.duplicate).toBe(true);
  // same pey event redelivered with a fresh webhook-id: still counted once
  const redelivered = env.pey.webhook(JSON.parse(hook.body), SECRET);
  expect((await post(env, redelivered)).json.outcome).toBe("ALREADY");
  // the payer scans the same QR again (pey allows it until expiry)
  expect((await post(env, env.pey.payQr(p.json.pey_qr_id, SECRET))).json.outcome).toBe("EXTRA");
  const after = await s.buyer.call("GET", `/v1/payments/${p.json.id}`);
  expect(after.json.transactions.filter((t: any) => t.role === "SETTLEMENT")).toHaveLength(1);
  expect(after.json.anomalies.map((a: any) => a.kind)).toEqual(["EXTRA_PAYMENT"]);
});

test("wrong amount paid is recorded as anomaly and does not confirm", async () => {
  const env = setup();
  const s = await acceptedContract(env);
  const p = await s.buyer.call("POST", `/v1/contracts/${s.contractId}/payments`, {});
  expect((await post(env, env.pey.payQr(p.json.pey_qr_id, SECRET, { amountCents: 100 }))).json.outcome).toBe("EXTRA");
  const after = await s.buyer.call("GET", `/v1/payments/${p.json.id}`);
  expect(after.json.status).toBe("REQUESTED");
  expect(after.json.anomalies[0].kind).toBe("AMOUNT_MISMATCH");
});

test("no route lets a party, agent or client declare a payment as made", async () => {
  const env = setup();
  const s = await acceptedContract(env);
  const p = await s.buyer.call("POST", `/v1/contracts/${s.contractId}/payments`, {});
  for (const path of [`/v1/payments/${p.json.id}`, `/v1/payments/${p.json.id}/confirm`, `/v1/payments/${p.json.id}/status`]) {
    const r = await s.seller.call("POST", path, { status: "CONFIRMED" });
    expect(r.status).toBe(404);
  }
  // refresh asks pey, which has nothing paid
  expect((await s.seller.call("POST", `/v1/payments/${p.json.id}/refresh`, { status: "CONFIRMED" })).json.status).toBe("REQUESTED");
  // agents cannot request payments either
  const tok = await s.seller.call("POST", "/v1/tokens/agent", { provider_id: s.providerId });
  expect((await env.h.client(tok.json.token).call("POST", `/v1/contracts/${s.contractId}/payments`, {})).status).toBe(403); // payment:write is HUMAN_ONLY
  // the fixture "pay" route requires fixture mode and a party
  const eve = await env.h.user("eve");
  expect((await eve.call("POST", `/v1/dev/fixture/payments/${p.json.id}/pay`, {})).status).toBe(404);
});

test("payment gates: only after acceptance, only the buyer, one open request, only eligible payout routes", async () => {
  const env = setup();
  const s = await activeContract(env.h);
  expect((await s.buyer.call("POST", `/v1/contracts/${s.contractId}/payments`, {})).json.error.code).toBe("INVALID_STATE"); // not accepted
  const d = await s.seller.call("POST", `/v1/contracts/${s.contractId}/deliveries`, { content: "x" });
  await s.buyer.call("POST", `/v1/deliveries/${d.json.delivery_id}/decision`, { decision: "ACCEPT", terms_hash: s.termsHash });
  // seller is NOT the pey account holder and the platform has no clause-5.4 authorisation
  const ne = await s.buyer.call("POST", `/v1/contracts/${s.contractId}/payments`, {});
  expect(ne.json.error.code).toBe("PAYOUT_NOT_ELIGIBLE");
  // authorised platform, but the provider's own account is not yet ACTIVE
  env.cfg.platformAuthorized = true;
  env.h.db.query("INSERT INTO payout_accounts (provider_id, pey_bank_account_id, holder_name, clabe_last4, codi_status, owner_verified, updated_at) VALUES (?,?,?,?,?,?,?)").run(s.providerId, "01BANKACCT", "Ana", "5713", "PENDING", 1, "x");
  expect((await s.buyer.call("POST", `/v1/contracts/${s.contractId}/payments`, {})).json.error.code).toBe("PAYOUT_NOT_ELIGIBLE");
  // pey's bank.account.updated webhook activates it and records the state plus receipt audit.
  const bankHook = env.pey.webhook({ type: "bank.account.updated", bankAccountId: "01BANKACCT", codiStatus: "ACTIVE" }, SECRET);
  expect((await post(env, bankHook)).status).toBe(200);
  expect(env.h.db.query("SELECT status FROM webhook_receipts WHERE webhook_id = ?").get(bankHook.headers.get("webhook-id"))).toEqual({ status: "PROCESSED" });
  expect(env.h.db.query("SELECT COUNT(*) AS n FROM events WHERE type = 'provider.payout_account_webhook_updated' AND entity_id = ?").get(s.providerId)).toEqual({ n: 1 });
  const ok = await s.buyer.call("POST", `/v1/contracts/${s.contractId}/payments`, {});
  expect(ok.json.payout_route).toBe("PLATFORM_5_4");
  expect(env.pey.qrs.get(ok.json.pey_qr_id)!.bankAccountId).toBe("01BANKACCT");
  expect((await s.seller.call("POST", `/v1/contracts/${s.contractId}/payments`, {})).status).toBe(403); // seller cannot
  const again = await s.buyer.call("POST", `/v1/contracts/${s.contractId}/payments`, {});
  expect(again.json.id).toBe(ok.json.id); // same open request, no second QR
  expect(env.pey.qrs.size).toBe(1);
});

test("live platform payouts require an exact KYC-bound ownership proof", async () => {
  const env = setup({ platformAuthorized: true });
  const seller = await env.h.user("verified_merchant");
  const provider = (await seller.call("POST", "/v1/providers", { kind: "HUMAN", display_name: "Comercio Verificado" })).json;
  const payoutKyc = parseProviderPayoutKyc(JSON.stringify({
    [provider.id]: {
      legal_name: "Comercio Verificado",
      tax_id: "XAXX010101000",
      entity: "PERSON",
      clabe: "012180001234567899",
    },
  }));
  const livePolicy = { ...env.cfg, mode: "live" as const, accountOwnerHandle: null, payoutKyc };
  const verifiedRemote = {
    id: "BA_VERIFIED",
    codiStatus: "ACTIVE" as const,
    name: "Comercio Verificado",
    taxId: "XAXX010101000",
    entity: "PERSON" as const,
    clabe: "012180001234567899",
  };

  env.h.db.query("INSERT INTO payout_accounts (provider_id, pey_bank_account_id, holder_name, clabe_last4, codi_status, owner_verified, updated_at) VALUES (?,?,?,?,?,1,?)")
    .run(provider.id, "BA_ATTACKER", "Third Party", "5713", "ACTIVE", "x");
  expect(resolvePayoutEligibility(env.h.db, livePolicy, seller.id, provider.id).eligible).toBe(false);
  expect(provePayoutOwnership(livePolicy, provider.id, "BA_ATTACKER", verifiedRemote)).toBeNull();
  expect(provePayoutOwnership(livePolicy, provider.id, verifiedRemote.id, { ...verifiedRemote, name: "Third Party" })).toBeNull();
  expect(provePayoutOwnership(livePolicy, provider.id, verifiedRemote.id, { ...verifiedRemote, taxId: "XEXX010101000" })).toBeNull();
  expect(provePayoutOwnership(livePolicy, provider.id, verifiedRemote.id, { ...verifiedRemote, clabe: "012180015826225713" })).toBeNull();
  expect(provePayoutOwnership(livePolicy, provider.id, verifiedRemote.id, { ...verifiedRemote, taxId: undefined })).toBeNull();

  const proof = provePayoutOwnership(livePolicy, provider.id, verifiedRemote.id, verifiedRemote)!;
  env.h.db.query("UPDATE payout_accounts SET ownership_proof = ? WHERE provider_id = ?").run(proof, provider.id);
  expect(resolvePayoutEligibility(env.h.db, livePolicy, seller.id, provider.id).eligible).toBe(false);

  env.h.db.query("UPDATE payout_accounts SET pey_bank_account_id = ? WHERE provider_id = ?").run(verifiedRemote.id, provider.id);
  expect(resolvePayoutEligibility(env.h.db, livePolicy, seller.id, provider.id)).toEqual({
    eligible: true,
    route: "PLATFORM_5_4",
    bankAccountId: verifiedRemote.id,
  });
});

test("pey failures: rejection allows retry; lost response blocks a second QR, and a later webhook adopts it", async () => {
  const env = setup();
  const s = await acceptedContract(env);
  env.pey.failNext = "REJECTED";
  const r1 = await s.buyer.call("POST", `/v1/contracts/${s.contractId}/payments`, {});
  expect(r1.json.error.code).toBe("PEY_REJECTED");
  env.pey.failNext = "UNKNOWN_OUTCOME";
  const r2 = await s.buyer.call("POST", `/v1/contracts/${s.contractId}/payments`, {});
  expect(r2.json.status).toBe("UNKNOWN");
  const r3 = await s.buyer.call("POST", `/v1/contracts/${s.contractId}/payments`, {});
  expect(r3.json.id).toBe(r2.json.id); // does not risk a duplicate charge
  // pey actually created the QR (we never saw the response); its webhook carries our complete binding.
  const metadata = { payment_request_id: r2.json.id, contract_id: s.contractId, contract_version: "1", terms_hash: s.termsHash };
  const unbound = await env.pey.createQr({ amountCents: 45000, concept: "ISyMarket", expirationS: 900, numRef: "2", metadata: { payment_request_id: r2.json.id } });
  expect((await post(env, env.pey.payQr(unbound.id, SECRET))).json.matched).toBe(false);
  expect((await s.buyer.call("GET", `/v1/payments/${r2.json.id}`)).json.status).toBe("UNKNOWN");
  const qr = await env.pey.createQr({ amountCents: 45000, concept: "ISyMarket", expirationS: 900, numRef: "2", metadata });
  expect((await post(env, env.pey.payQr(qr.id, SECRET))).json.outcome).toBe("CONFIRMED");
  expect((await s.buyer.call("GET", `/v1/payments/${r2.json.id}`)).json.status).toBe("CONFIRMED");
  expect(env.h.db.query("SELECT COUNT(*) AS n FROM events WHERE type = 'payment.request_recovered' AND entity_id = ?").get(s.contractId)).toEqual({ n: 1 });
});

test("pey unreachable during verification: webhook answers 500 and the redelivery is processed", async () => {
  const env = setup();
  const s = await acceptedContract(env);
  const p = await s.buyer.call("POST", `/v1/contracts/${s.contractId}/payments`, {});
  const hook = env.pey.payQr(p.json.pey_qr_id, SECRET);
  env.pey.unavailable = true;
  expect((await post(env, hook)).status).toBe(500);
  env.pey.unavailable = false;
  expect((await post(env, hook)).json.outcome).toBe("CONFIRMED");
});

test("isolation: third parties cannot read payments or receipts", async () => {
  const env = setup();
  const s = await acceptedContract(env);
  const p = await s.buyer.call("POST", `/v1/contracts/${s.contractId}/payments`, {});
  await post(env, env.pey.payQr(p.json.pey_qr_id, SECRET));
  const eve = await env.h.user("eve");
  expect((await eve.call("GET", `/v1/payments/${p.json.id}`)).status).toBe(404);
  expect((await eve.call("GET", `/v1/payments/${p.json.id}/receipt`)).status).toBe(404);
  expect((await eve.call("POST", `/v1/payments/${p.json.id}/refresh`, {})).status).toBe(404);
});

test("real and fixture records cannot share a database; payments off by default", async () => {
  const h = harness();
  const s = await activeContract(h);
  expect((await s.buyer.call("POST", `/v1/contracts/${s.contractId}/payments`, {})).json.error.code).toBe("PAYMENTS_DISABLED");
  expect((await h.anon.call("GET", "/v1/config")).json.payments_mode).toBe("off");
  const off = await handlePeyWebhook(h.db, { mode: "off", client: null, webhookSecret: "", accountOwnerHandle: null, platformAuthorized: false, qrExpirationS: 900 }, "{}", new Headers());
  expect(off.status).toBe(503);
  pinPaymentsMode(h.db, "fixture");
  expect(() => pinPaymentsMode(h.db, "live")).toThrow(/refusing/);
});

test("webhook stores only a hash of the body (payer account data is not kept)", async () => {
  const env = setup();
  const s = await acceptedContract(env);
  const p = await s.buyer.call("POST", `/v1/contracts/${s.contractId}/payments`, {});
  const ev = { type: "codi.qr.payment_received", ...JSON.parse(env.pey.payQr(p.json.pey_qr_id, SECRET).body), metadata: { clabe: "012180015826225713", externalMetadata: {} } };
  const hook = env.pey.webhook(ev, SECRET);
  await post(env, hook);
  const dump = JSON.stringify(env.h.db.query("SELECT * FROM webhook_receipts").all()) + JSON.stringify(env.h.db.query("SELECT * FROM events").all());
  expect(dump).not.toContain("012180015826225713");
});

test("merchant registers CLABE payout account without exposing full 18 digits; agents and strangers are denied", async () => {
  const env = setup({ platformAuthorized: true });
  const ana = await env.h.user("ana_shop");
  const prov = (await ana.call("POST", "/v1/providers", { kind: "HUMAN", display_name: "Tienda Ana" })).json;
  const stranger = await env.h.user("stranger_shop");

  expect((await ana.call("GET", `/v1/providers/${prov.id}/payout-account`)).json.configured).toBe(false);
  expect((await stranger.call("GET", `/v1/providers/${prov.id}/payout-account`)).status).toBe(404);
  expect((await stranger.call("POST", `/v1/providers/${prov.id}/payout-account`, { clabe: "012180001234567899" })).status).toBe(404);
  expect((await ana.call("POST", `/v1/providers/${prov.id}/payout-account`, { clabe: "012180001234567890" })).status).toBe(400);

  const tok = (await ana.call("POST", "/v1/tokens/agent", { provider_id: prov.id, scopes: ["site:write"] })).json;
  expect((await env.h.client(tok.token).call("POST", `/v1/providers/${prov.id}/payout-account`, { clabe: "012180001234567899" })).status).toBe(403);

  const saved = await ana.call("POST", `/v1/providers/${prov.id}/payout-account`, {
    clabe: "0121 8000 1234 5678 99",
    holder_name: "Ana López",
  });
  expect(saved.status).toBe(201);
  expect(saved.json.configured).toBe(true);
  expect(saved.json.clabe_last4).toBe("7899");
  expect(saved.json.codi_status).toBe("ACTIVE");
  expect(JSON.stringify(saved.json)).not.toContain("012180001234567899");
  const dbDump = JSON.stringify(env.h.db.query("SELECT * FROM payout_accounts").all()) + JSON.stringify(env.h.db.query("SELECT * FROM events").all());
  expect(dbDump).not.toContain("012180001234567899");

  // Refresh checks GET /bank-account/{id} and flips owner_verified when ACTIVE
  env.pey.activateBankAccount(saved.json.pey_bank_account_id, "ACTIVE");
  const refreshed = await ana.call("POST", `/v1/providers/${prov.id}/payout-account/refresh`, {});
  expect(refreshed.status).toBe(201);
  expect(refreshed.json.codi_status).toBe("ACTIVE");
  expect(refreshed.json.owner_verified).toBe(true);
});

test("supports $0.01 MXN (1 centavo) product and CoDi QR charge via registered CLABE payout account", async () => {
  const env = setup({ platformAuthorized: true });
  const seller = await env.h.user("danny");
  const prov = (await seller.call("POST", "/v1/providers", { kind: "HUMAN", display_name: "Tienda Centavo" })).json;
  const acct = await seller.call("POST", `/v1/providers/${prov.id}/payout-account`, {
    clabe: "012180001234567899",
    holder_name: "Danny Tienda",
  });
  expect(acct.status).toBe(201);
  const site = (await seller.call("POST", "/v1/sites", { provider_id: prov.id, slug: "centavo-live", name: "Prueba Centavo", tagline: "Test $0.01" })).json;
  const prods = await seller.call("POST", `/v1/sites/${site.id}/products`, {
    products: [{ sku: "TEST-01", name: "Prueba 1 centavo", price_cents: 1, category: "Prueba" }],
  });
  expect(prods.status).toBe(201);
  expect((await seller.call("POST", `/v1/sites/${site.id}/publish`, {})).status).toBe(201);

  const ord = await env.h.anon.call("POST", "/v1/public/stores/centavo-live/orders", { items: [{ sku: "TEST-01", qty: 1 }] });
  expect(ord.status).toBe(201);
  expect(ord.json.order.total_cents).toBe(1);
  const pay = await env.h.anon.call("POST", `/v1/orders/${ord.json.order.id}/pay`, { method: "QR" }, { "x-order-token": ord.json.order_token });
  expect(pay.status).toBe(201);
  expect(pay.json.payment.amount_cents).toBe(1);
  const qr = [...env.pey.qrs.values()][0]!;
  expect(qr.amountCents).toBe(1);
  expect(qr.bankAccountId).toBe(acct.json.pey_bank_account_id);
});

function expireFixture(env: ReturnType<typeof setup>, id: string) {
  env.h.db.query("UPDATE payment_requests SET expires_at = ? WHERE id = ?").run(new Date(Date.now() - 1000).toISOString(), id);
}

test("expired pending PN is reconciled before concurrent replacement and late payment is reviewed once", async () => {
  const env = setup();
  const s = await acceptedContract(env);
  const path = `/v1/contracts/${s.contractId}/payments`;
  const first = (await s.buyer.call("POST", path, { method: "PN", phone_number: "5512345678" })).json;
  const token = (await s.seller.call("POST", "/v1/tokens/agent", { provider_id: s.providerId })).json.token;
  const refresh = `/v1/payments/${first.id}/refresh`;
  expect((await env.h.client(token).call("POST", refresh, {})).json.status).toBe("AWAITING_BANK");
  expect((await s.buyer.call("POST", path, {})).json.id).toBe(first.id);
  expireFixture(env, first.id);
  env.pey.unavailable = true;
  expect((await s.buyer.call("POST", path, {})).status).toBe(503);
  expect(env.pey.qrs.size).toBe(0);
  env.pey.unavailable = false;
  const [a, b] = await Promise.all([s.buyer.call("POST", path, {}), s.buyer.call("POST", path, {})]);
  expect(a.json.id).toBeTruthy();
  expect(a.json.id).not.toBe(first.id);
  expect(b.json.id).toBe(a.json.id);
  expect(env.pey.qrs.size).toBe(1);
  const late = env.pey.payPn(first.pey_transaction_id, SECRET);
  expect((await post(env, late)).json.outcome).toBe("EXTRA");
  expect((await post(env, late)).json.duplicate).toBe(true);
  const old = (await s.buyer.call("POST", refresh, {})).json;
  expect(old.status).toBe("EXPIRED");
  expect(old.anomalies[0].kind).toBe("PAYMENT_AFTER_REPLACEMENT");
  expect((await post(env, env.pey.payQr(a.json.pey_qr_id, SECRET))).json.outcome).toBe("CONFIRMED");
  expect(env.h.db.query("SELECT COUNT(*) AS n FROM payment_transactions WHERE role = 'SETTLEMENT'").get()).toEqual({ n: 1 });
});

test("EXTRA-only expired QR frees its slot, but an unreported exact payment wins over a retry", async () => {
  const env = setup();
  const s = await acceptedContract(env);
  const path = `/v1/contracts/${s.contractId}/payments`;
  const first = (await s.buyer.call("POST", path, {})).json;
  expect((await post(env, env.pey.payQr(first.pey_qr_id, SECRET, { amountCents: 100 }))).json.outcome).toBe("EXTRA");
  expireFixture(env, first.id);
  const next = (await s.buyer.call("POST", path, {})).json;
  expect(next.id).not.toBe(first.id);
  expect((await s.buyer.call("GET", `/v1/payments/${first.id}`)).json.transactions[0].role).toBe("EXTRA");
  env.pey.payQr(next.pey_qr_id, SECRET);
  expireFixture(env, next.id);
  const checked = (await s.buyer.call("POST", path, {})).json;
  expect(checked.id).toBe(next.id);
  expect(checked.status).toBe("CONFIRMED");
  expect(env.pey.qrs.size).toBe(2);
});
