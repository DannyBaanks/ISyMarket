// Security Evidence Lab (S01, S06, S08, S12, S13, S15 gaps). Isolated: in-memory DB, fixture pey,
// no network. Other S-items live in security/payments/webhooks/worker/mcp/auth_tokens tests.
import { describe, expect, test } from "bun:test";
import { verifyChain } from "../src/core/audit";
import { FixturePeyClient } from "../src/payments/fixture_pey";
import { handlePeyWebhook, type PaymentsConfig } from "../src/payments/payments";
import { activeContract, harness } from "./helpers";

const SECRET = "whsec_" + Buffer.from("isymarket-lab-secret-0123456789ab").toString("base64");
function env() {
  const pey = new FixturePeyClient();
  const cfg: PaymentsConfig = { mode: "fixture", client: pey, webhookSecret: SECRET, accountOwnerHandle: null, platformAuthorized: false, qrExpirationS: 900 };
  return { h: harness(cfg), pey, cfg };
}

/** A fully paid world for one buyer/provider pair: contract, delivery, payment, receipt, grant, run. */
async function paidWorld(e: ReturnType<typeof env>) {
  const s = await activeContract(e.h);
  const agentTok = await s.seller.call("POST", "/v1/tokens/agent", { provider_id: s.providerId });
  const agent = e.h.client(agentTok.json.token);
  const grant = await s.seller.call("POST", `/v1/providers/${s.providerId}/grants`, { contract_id: s.contractId });
  const run = await agent.call("POST", `/v1/contracts/${s.contractId}/worker-runs`, { grant_id: grant.json.id, operation: "sha256", input: "x" });
  const d = await agent.call("POST", `/v1/contracts/${s.contractId}/deliveries`, { content: "secreto de " + s.seller.id });
  const ar = await agent.call("POST", `/v1/deliveries/${d.json.delivery_id}/acceptance-request`, {});
  await s.buyer.call("POST", `/v1/deliveries/${d.json.delivery_id}/decision`, { decision: "ACCEPT", terms_hash: s.termsHash });
  e.cfg.accountOwnerHandle = (e.h.db.query("SELECT handle FROM users WHERE id = ?").get(s.seller.id) as { handle: string }).handle;
  const p = await s.buyer.call("POST", `/v1/contracts/${s.contractId}/payments`, { method: "QR" });
  const hook = e.pey.payQr(p.json.pey_qr_id, SECRET);
  await handlePeyWebhook(e.h.db, e.cfg, hook.body, hook.headers);
  return { ...s, agent, grantId: grant.json.id, runId: run.json.run_id, deliveryId: d.json.delivery_id, requestId: ar.json.request_id, paymentId: p.json.id };
}

describe("S01 IDOR: every private object of world A is invisible to every principal of world B", () => {
  test("cross matrix (buyer, seller, agent of B) x (contract, delivery, payment, receipt, events, run, grant, quote, status)", async () => {
    const e = env();
    const A = await paidWorld(e);
    e.cfg.accountOwnerHandle = null;
    const B = await paidWorld(e);
    const probes: Array<[string, string, unknown?]> = [
      ["GET", `/v1/contracts/${A.contractId}`],
      ["GET", `/v1/contracts/${A.contractId}/inspect`],
      ["GET", `/v1/contracts/${A.contractId}/status`],
      ["GET", `/v1/contracts/${A.contractId}/feedback`],
      ["GET", `/v1/contracts/${A.contractId}/quote`],
      ["GET", `/v1/contracts/${A.contractId}/payments`],
      ["GET", `/v1/deliveries/${A.deliveryId}`],
      ["GET", `/v1/payments/${A.paymentId}`],
      ["GET", `/v1/payments/${A.paymentId}/receipt`],
      ["POST", `/v1/payments/${A.paymentId}/refresh`, {}],
      ["GET", `/v1/worker-runs/${A.runId}`],
      ["POST", `/v1/worker-runs/${A.runId}/cancel`, {}],
      ["POST", `/v1/grants/${A.grantId}/revoke`, {}],
      ["POST", `/v1/contracts/${A.contractId}/worker-runs`, { grant_id: A.grantId, operation: "sha256", input: "x" }],
      ["POST", `/v1/contracts/${A.contractId}/progress`, { percent: 1 }],
      ["POST", `/v1/contracts/${A.contractId}/deliveries`, { content: "x" }],
      ["POST", `/v1/deliveries/${A.deliveryId}/acceptance-request`, {}],
      ["POST", `/v1/deliveries/${A.deliveryId}/decision`, { decision: "REJECT", reason: "x", terms_hash: A.termsHash }],
      ["POST", `/v1/contracts/${A.contractId}/payments`, { method: "QR" }],
      ["POST", `/v1/contracts/${A.contractId}/cancel`, {}],
      ["GET", `/v1/tasks/${A.taskId}/bids`],
    ];
    const rows: string[] = [];
    for (const [who, c] of [["B.buyer", B.buyer], ["B.seller", B.seller], ["B.agent", B.agent]] as const) {
      for (const [m, path, body] of probes) {
        const r = await (c as any).call(m, path, body);
        rows.push(`${who} ${m} ${path.replace(/[a-z]{3}_[0-9a-z]{26}/g, (x) => x.slice(0, 4) + "A")} -> ${r.status}`);
        // 403 is acceptable only when it comes from a scope check (agent/human-only), never with data
        expect([403, 404, 200]).toContain(r.status);
        if (r.status === 200) {
          // the only 200 allowed is an empty, filtered list (bids of a task you did not bid on)
          expect(path.endsWith("/bids")).toBe(true);
          expect(r.json).toEqual([]);
        }
        expect(JSON.stringify(r.json)).not.toContain("secreto de " + A.seller.id);
      }
      const evs = (await (c as any).call("GET", "/v1/events?limit=500")).json.events as any[];
      expect(evs.some((x) => x.entity_id === A.contractId)).toBe(false);
    }
    // A's state is untouched by all of the above
    const a = (await A.buyer.call("GET", `/v1/contracts/${A.contractId}`)).json;
    expect(a.status).toBe("CLOSED");
    expect(a.work_status).toBe("ACCEPTED");
    expect((await A.buyer.call("GET", `/v1/payments/${A.paymentId}`)).json.status).toBe("CONFIRMED");
    // public reads still work for everyone
    expect((await B.agent.call("GET", `/v1/tasks/${A.taskId}`)).status).toBe(200);
    expect((await e.h.anon.call("GET", `/v1/providers/${A.providerId}`)).status).toBe(200);
    expect(verifyChain(e.h.db).ok).toBe(true);
    if (process.env.ISYM_EVIDENCE_DIR) await Bun.write(`${process.env.ISYM_EVIDENCE_DIR}/S01_idor_matrix.txt`, rows.join("\n") + "\n");
  });
});

describe("S06 amount/beneficiary are server-side", () => {
  test("client-supplied amount/beneficiary are ignored; terms are frozen once work is accepted", async () => {
    const e = env();
    const s = await activeContract(e.h);
    const d = await s.seller.call("POST", `/v1/contracts/${s.contractId}/deliveries`, { content: "ok" });
    await s.buyer.call("POST", `/v1/deliveries/${d.json.delivery_id}/decision`, { decision: "ACCEPT", terms_hash: s.termsHash });
    e.cfg.accountOwnerHandle = (e.h.db.query("SELECT handle FROM users WHERE id = ?").get(s.seller.id) as { handle: string }).handle;
    const p = await s.buyer.call("POST", `/v1/contracts/${s.contractId}/payments`, { method: "QR", amount_cents: 1, beneficiary_user_id: s.buyer.id, amount: "0.01" });
    expect(p.status).toBe(201);
    expect(p.json.amount_cents).toBe(45000);
    expect(e.pey.qrs.get(p.json.pey_qr_id)!.amountCents).toBe(45000);
    for (const changes of [{ amount_cents: 1 }, { deadline: new Date(Date.now() + 86400_000 * 30).toISOString() }]) {
      const r = await s.buyer.call("POST", `/v1/contracts/${s.contractId}/amend`, { changes });
      expect(r.status).toBe(409);
    }
    expect((await s.buyer.call("POST", `/v1/contracts/${s.contractId}/amend`, { changes: { beneficiary: s.buyer.id } })).status).toBe(403);
    expect(Number.isSafeInteger(p.json.amount_cents)).toBe(true);
  });
});

describe("S08 races (coupon-style double spend)", () => {
  test("10 concurrent accepts, payment requests and same-key requests: one transition, one QR, one execution", async () => {
    const e = env();
    const s = await activeContract(e.h);
    const d = await s.seller.call("POST", `/v1/contracts/${s.contractId}/deliveries`, { content: "ok" });
    const accepts = await Promise.all(Array.from({ length: 10 }, () => s.buyer.call("POST", `/v1/deliveries/${d.json.delivery_id}/decision`, { decision: "ACCEPT", terms_hash: s.termsHash })));
    expect(accepts.filter((r) => r.status === 201).length).toBe(1);
    expect(accepts.filter((r) => r.status === 409).length).toBe(9);
    e.cfg.accountOwnerHandle = (e.h.db.query("SELECT handle FROM users WHERE id = ?").get(s.seller.id) as { handle: string }).handle;
    const pays = await Promise.all(Array.from({ length: 10 }, () => s.buyer.call("POST", `/v1/contracts/${s.contractId}/payments`, { method: "QR" })));
    expect(new Set(pays.filter((r) => r.status === 201).map((r) => r.json.id)).size).toBe(1);
    expect(e.pey.qrs.size).toBe(1);
    const n = (e.h.db.query("SELECT COUNT(*) AS n FROM payment_requests WHERE contract_id = ?").get(s.contractId) as { n: number }).n;
    expect(n).toBe(1);
    // same idempotency key fired concurrently on an async route: never two executions
    const s2 = await activeContract(e.h);
    const same = await Promise.all(
      Array.from({ length: 6 }, () => s2.seller.call("POST", `/v1/contracts/${s2.contractId}/progress`, { percent: 10 }, { "idempotency-key": "race-key-0001" })),
    );
    const progressEvents = (e.h.db.query("SELECT COUNT(*) AS n FROM events WHERE entity_id = ? AND type = 'work.progress'").get(s2.contractId) as { n: number }).n;
    expect(progressEvents).toBe(1);
    expect(same.every((r) => r.status === 201 || (r.status === 409 && r.json.error.code === "IDEMPOTENCY_IN_PROGRESS"))).toBe(true);
    // double webhook delivered concurrently confirms once
    const p = pays.find((r) => r.status === 201)!.json;
    const hook = e.pey.payQr(p.pey_qr_id, SECRET);
    await Promise.all(Array.from({ length: 5 }, () => handlePeyWebhook(e.h.db, e.cfg, hook.body, hook.headers)));
    const tx = (e.h.db.query("SELECT COUNT(*) AS n FROM payment_transactions WHERE payment_request_id = ?").get(p.id) as { n: number }).n;
    expect(tx).toBe(1);
  });
});

describe("S12 web shell: no upload or execution surface", () => {
  test("multipart, path traversal and odd static names are refused; deliveries stay inert text", async () => {
    const e = env();
    const app = (await import("../src/api/server")).createApp(e.h.db, { devSignup: true, webDir: `${import.meta.dir}/../src/web` });
    const s = await activeContract(e.h);
    const fd = new FormData();
    fd.append("file", new Blob(["<?php system($_GET['c']); ?>"], { type: "application/x-php" }), "shell.php");
    const up = await app(new Request(`http://t/v1/contracts/${s.contractId}/deliveries`, { method: "POST", headers: { authorization: "Bearer " + s.seller.token }, body: fd }));
    expect(up.status).toBe(400);
    for (const path of ["/../package.json", "/%2e%2e/package.json", "/..%2fsrc%2fcore%2fdb.ts", "/shell.php", "/.env", "/src/core/db.ts"]) {
      const r = await app(new Request("http://t" + path));
      expect(r.status).toBe(404);
    }
    const bad = await s.seller.call("POST", `/v1/contracts/${s.contractId}/deliveries`, { content: "<?php ?>", filename: "../../web/shell.php" });
    expect(bad.status).toBe(400);
    const ok = await s.seller.call("POST", `/v1/contracts/${s.contractId}/deliveries`, { content: "<?php system($_GET['c']); ?>", filename: "shell.php" });
    expect(ok.status).toBe(201);
    expect((await app(new Request("http://t/shell.php"))).status).toBe(404);
  });
});

describe("S13 SQL injection", () => {
  test("hostile strings in every query parameter and text field are data; schema and counts unchanged", async () => {
    const e = env();
    const s = await activeContract(e.h);
    const hostile = ["' OR '1'='1", "'; DROP TABLE tasks; --", '" OR 1=1 --', "%' UNION SELECT token_hash,1,1 FROM api_tokens --", "\\'; DELETE FROM events; --"];
    const tables = () => (e.h.db.query("SELECT name FROM sqlite_master WHERE type='table' ORDER BY name").all() as any[]).map((r) => r.name).join(",");
    const before = { tables: tables(), tasks: (e.h.db.query("SELECT COUNT(*) n FROM tasks").get() as any).n, tokens: (e.h.db.query("SELECT COUNT(*) n FROM api_tokens").get() as any).n };
    for (const x of hostile) {
      for (const path of [`/v1/tasks?q=${encodeURIComponent(x)}`, `/v1/tasks?status=${encodeURIComponent(x)}`, `/v1/services?q=${encodeURIComponent(x)}&kind=${encodeURIComponent(x)}`, `/v1/events?after=${encodeURIComponent(x)}`]) {
        const r = await s.buyer.call("GET", path);
        expect(r.status).not.toBe(500);
        expect(JSON.stringify(r.json)).not.toMatch(/[0-9a-f]{64}"?,1,1|token_hash/);
      }
      const t = await s.buyer.call("POST", "/v1/tasks", { title: x, description: x, budget_cents: 100, deadline: new Date(Date.now() + 86400_000).toISOString(), deliverables: [x], acceptance: { mode: "HUMAN", criteria: [x] } });
      expect(t.status).toBe(201);
      expect(t.json.title).toBe(x.trim());
      expect((await e.h.anon.call("POST", "/v1/users", { handle: x })).status).toBe(400);
    }
    expect(tables()).toBe(before.tables);
    expect((e.h.db.query("SELECT COUNT(*) n FROM tasks").get() as any).n).toBe(before.tasks + hostile.length);
    expect((e.h.db.query("SELECT COUNT(*) n FROM api_tokens").get() as any).n).toBe(before.tokens);
    expect(verifyChain(e.h.db).ok).toBe(true);
  });
});

describe("S15 logs", () => {
  test("denied attempts are recorded with a correlation id, no raw IP and no token value", async () => {
    const e = env();
    const s = await activeContract(e.h);
    const x = await e.h.user("intrusa");
    const r1 = await x.call("GET", `/v1/contracts/${s.contractId}`); // 404 (not logged: does not reveal existence)
    const r2 = await x.call("POST", `/v1/tasks/${s.taskId}/award`, { bid_id: s.bidId }); // 403
    const r3 = await e.h.client("ism_" + "y".repeat(43)).call("GET", "/v1/me"); // 401
    expect(r1.status).toBe(404);
    expect([r2.status, r3.status]).toEqual([403, 401]);
    const rows = e.h.db.query("SELECT * FROM denied_attempts ORDER BY id").all() as any[];
    expect(rows.map((r) => [r.status, r.code])).toEqual([[403, "FORBIDDEN"], [401, "UNAUTHENTICATED"]]);
    expect(rows[0].request_id).toBe(r2.headers.get("x-request-id"));
    expect(rows[0].token_id).toMatch(/^tok_/);
    expect(rows[1].token_id).toBe("unknown");
    expect(JSON.stringify(rows)).not.toContain("y".repeat(43));
    expect(JSON.stringify(rows)).not.toContain("local");
  });

  test("tampering in the middle is detected; tail truncation is NOT detectable by the chain alone (F07 anchors: f07_audit_anchor.test.ts)", async () => {
    const e = env();
    await activeContract(e.h);
    const db = e.h.db;
    const reader = await e.h.user("auditreader");
    const head = (await reader.call("GET", "/v1/audit/verify")).json;
    expect(head.ok).toBe(true);
    db.exec("DROP TRIGGER events_no_delete");
    const last = (db.query("SELECT MAX(seq) AS m FROM events").get() as any).m;
    db.query("DELETE FROM events WHERE seq = ?").run(last);
    const after = (await reader.call("GET", "/v1/audit/verify")).json;
    // The chain still verifies: only a head anchored elsewhere (count + hash) reveals the truncation.
    expect(after.ok).toBe(true);
    expect(after.count).toBe(head.count - 1);
    expect(after.head).not.toBe(head.head);
    db.query("DELETE FROM events WHERE seq = ?").run(2);
    expect((await reader.call("GET", "/v1/audit/verify")).json.ok).toBe(false);
  });
});
