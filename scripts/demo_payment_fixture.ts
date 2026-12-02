// Phase 2 end-to-end over a real HTTP socket, FIXTURE mode (no money moves):
// accepted contract -> QR via the pey client interface -> signed webhook POSTed to /v1/webhooks/pey
// -> server asks "pey" for the transaction -> CONFIRMED -> contract CLOSED -> receipt.
// Also replays the webhook and pays the QR twice, to show dedupe and the EXTRA_PAYMENT anomaly.
//   bun run scripts/demo_payment_fixture.ts
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { verifyChain } from "../src/core/audit";
import { openDb } from "../src/core/db";
import { canonical, sha256Hex } from "../src/core/util";
import { createApp } from "../src/api/server";
import { FixturePeyClient } from "../src/payments/fixture_pey";
import { pinPaymentsMode, type PaymentsConfig } from "../src/payments/payments";

const SECRET = "whsec_" + Buffer.from(crypto.getRandomValues(new Uint8Array(24))).toString("base64");
const pey = new FixturePeyClient();
const payments: PaymentsConfig = { mode: "fixture", client: pey, webhookSecret: SECRET, accountOwnerHandle: "ana_musica", platformAuthorized: false, qrExpirationS: 900 };
const db = openDb(":memory:");
pinPaymentsMode(db, "fixture");
const server = Bun.serve({ port: 0, hostname: "127.0.0.1", fetch: createApp(db, { devSignup: true, payments }) });
const base = `http://127.0.0.1:${server.port}`;
const log: Array<{ step: string; status: number; note?: string }> = [];

async function call(step: string, method: string, path: string, token?: string, body?: unknown, expect = method === "POST" ? 201 : 200) {
  const headers: Record<string, string> = { "content-type": "application/json" };
  if (token) headers.authorization = `Bearer ${token}`;
  const r = await fetch(base + path, { method, headers, body: body ? JSON.stringify(body) : undefined });
  const j: any = await r.json();
  log.push({ step, status: r.status });
  if (r.status !== expect) throw new Error(`${step}: expected ${expect}, got ${r.status} ${JSON.stringify(j)}`);
  return j;
}
async function webhook(step: string, hook: { body: string; headers: Headers }) {
  const r = await fetch(base + "/v1/webhooks/pey", { method: "POST", headers: hook.headers, body: hook.body });
  const j: any = await r.json();
  log.push({ step, status: r.status, note: JSON.stringify(j) });
  return { status: r.status, json: j };
}

try {
  const buyer = await call("buyer signs up", "POST", "/v1/users", undefined, { handle: "cafeteria_luna" });
  const ana = await call("provider (pey account holder) signs up", "POST", "/v1/users", undefined, { handle: "ana_musica" });
  const prov = await call("provider profile", "POST", "/v1/providers", ana.token, { kind: "HUMAN", display_name: "Ana Música" });
  const task = await call("task", "POST", "/v1/tasks", buyer.token, { title: "Jingle", description: "30 s", budget_cents: 50000, deadline: "2026-12-20", deliverables: ["letra"], acceptance: { mode: "HUMAN", criteria: ["menciona Luna"] } });
  const bid = await call("bid", "POST", `/v1/tasks/${task.id}/bids`, ana.token, { provider_id: prov.id, amount_cents: 45000, eta_days: 3 });
  const c = await call("award", "POST", `/v1/tasks/${task.id}/award`, buyer.token, { bid_id: bid.id });
  const th = c.versions[0].terms_hash;
  await call("buyer signs", "POST", `/v1/contracts/${c.id}/sign`, buyer.token, { version: 1, terms_hash: th });
  await call("provider signs", "POST", `/v1/contracts/${c.id}/sign`, ana.token, { version: 1, terms_hash: th });
  await call("payment before acceptance refused", "POST", `/v1/contracts/${c.id}/payments`, buyer.token, {}, 409);
  const d = await call("deliver", "POST", `/v1/contracts/${c.id}/deliveries`, ana.token, { content: "Luna, tu café…" });
  await call("accept", "POST", `/v1/deliveries/${d.delivery_id}/decision`, buyer.token, { decision: "ACCEPT", terms_hash: th });
  const pay = await call("buyer requests CoDi QR", "POST", `/v1/contracts/${c.id}/payments`, buyer.token, { method: "QR" });

  const forged = pey.webhook({ type: "codi.qr.payment_received", codiQrId: pay.pey_qr_id, transactionId: "01FAKE" }, "whsec_" + Buffer.from("x").toString("base64"));
  const f = await webhook("forged webhook", forged);
  if (f.status !== 401) throw new Error("forged webhook not refused");

  const hook = pey.payQr(pay.pey_qr_id, SECRET);
  const ok = await webhook("signed webhook from 'pey'", hook);
  if (ok.json.outcome !== "CONFIRMED") throw new Error("not confirmed");
  const dup = await webhook("same webhook replayed", hook);
  const extra = await webhook("QR paid a second time", pey.payQr(pay.pey_qr_id, SECRET));

  const final = await call("payment state", "GET", `/v1/payments/${pay.id}`, buyer.token);
  const contract = await call("contract state", "GET", `/v1/contracts/${c.id}`, ana.token);
  const receipt = await call("receipt", "GET", `/v1/payments/${pay.id}/receipt`, ana.token);
  if (sha256Hex(canonical(receipt.receipt)) !== receipt.receipt_sha256) throw new Error("receipt hash");
  const chain = verifyChain(db);

  const pass = final.status === "CONFIRMED" && contract.status === "CLOSED" && dup.json.duplicate === true && extra.json.outcome === "EXTRA" && chain.ok && final.live === false;
  const evidence = {
    run: "phase2_payment_fixture", at: new Date().toISOString(), bun: Bun.version, mode: "FIXTURE (no money moved)",
    result: pass ? "PASS" : "FAIL",
    payment: { status: final.status, method: final.method, amount_cents: final.amount_cents, payout_route: final.payout_route, live: final.live, anomalies: final.anomalies.map((a: any) => a.kind) },
    contract: { status: contract.status, work_status: contract.work_status },
    receipt_sha256: receipt.receipt_sha256, audit: chain, steps: log,
  };
  const dir = join(import.meta.dir, "../evidence/phase2_payment_fixture");
  mkdirSync(dir, { recursive: true });
  const file = join(dir, `${evidence.at.replace(/[:.]/g, "-")}.json`);
  writeFileSync(file, JSON.stringify(evidence, null, 2) + "\n");
  console.log(`${evidence.result} ${log.length} steps; payment=${final.status} contract=${contract.status} anomalies=${evidence.payment.anomalies} -> ${file}`);
  if (!pass) process.exitCode = 1;
} finally {
  server.stop(true);
}
