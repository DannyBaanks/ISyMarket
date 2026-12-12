// End-to-end vertical slice over a real HTTP socket against a fresh database.
// Writes evidence/phase1_slice/<timestamp>.json with every request/response status and hashes.
//   bun run scripts/demo_slice.ts
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { verifyChain } from "../src/core/audit";
import { openDb } from "../src/core/db";
import { canonical, sha256Hex } from "../src/core/util";
import { createApp } from "../src/api/server";

const db = openDb(":memory:");
const server = Bun.serve({ port: 0, hostname: "127.0.0.1", fetch: createApp(db, { devSignup: true, webDir: join(import.meta.dir, "../src/web") }) });
const base = `http://127.0.0.1:${server.port}`;
const log: Array<{ step: string; method: string; path: string; status: number }> = [];

async function call(step: string, method: string, path: string, token?: string, body?: unknown, expect = method === "POST" ? 201 : 200) {
  const headers: Record<string, string> = { "content-type": "application/json" };
  if (token) headers.authorization = `Bearer ${token}`;
  const r = await fetch(base + path, { method, headers, body: body ? JSON.stringify(body) : undefined });
  const j: any = await r.json();
  log.push({ step, method, path: path.replace(/[a-z]{3}_[0-9a-z]{26}/g, ":id"), status: r.status });
  if (r.status !== expect) throw new Error(`${step}: expected ${expect}, got ${r.status} ${JSON.stringify(j)}`);
  return j;
}

try {
  const page = await fetch(base + "/");
  if (page.status !== 200 || !(await page.text()).includes("ISyMarket")) throw new Error("web UI not served");
  const buyer = await call("buyer signs up", "POST", "/v1/users", undefined, { handle: "cafeteria_luna" });
  const ana = await call("provider signs up", "POST", "/v1/users", undefined, { handle: "ana_musica" });
  const prov = await call("provider profile", "POST", "/v1/providers", ana.token, { kind: "HUMAN", display_name: "Ana Música", capabilities: ["jingle"] });
  await call("service published", "POST", "/v1/services", ana.token, { provider_id: prov.id, title: "Jingle 30 s", description: "Letra y melodía", price_cents: 45000, delivery_days: 3, validation_mode: "HUMAN" });
  const task = await call("task published", "POST", "/v1/tasks", buyer.token, {
    title: "Jingle para Cafetería Luna", description: "30 segundos, tono cálido.", budget_cents: 50000,
    deadline: new Date(Date.now() + 7 * 864e5).toISOString(), provider_kind: "HUMAN", deliverables: ["letra", "mp3"],
    acceptance: { mode: "HUMAN", criteria: ["Menciona 'Luna'", "Duración 25-35 s"] },
  });
  const bid = await call("bid submitted", "POST", `/v1/tasks/${task.id}/bids`, ana.token, { provider_id: prov.id, amount_cents: 45000, eta_days: 3, message: "Va" });
  const c = await call("bid awarded -> contract v1", "POST", `/v1/tasks/${task.id}/award`, buyer.token, { bid_id: bid.id });
  const v1 = c.versions[0];
  if (sha256Hex(canonical(v1.terms)) !== v1.terms_hash) throw new Error("terms hash not reproducible");
  await call("delivery before signatures refused", "POST", `/v1/contracts/${c.id}/deliveries`, ana.token, { content: "x" }, 409);
  await call("buyer signs v1", "POST", `/v1/contracts/${c.id}/sign`, buyer.token, { version: 1, terms_hash: v1.terms_hash });
  const active = await call("provider signs v1", "POST", `/v1/contracts/${c.id}/sign`, ana.token, { version: 1, terms_hash: v1.terms_hash });
  if (active.status !== "ACTIVE") throw new Error("contract not active");
  const d = await call("deliverable submitted", "POST", `/v1/contracts/${c.id}/deliveries`, ana.token, { content: "Luna, tu café de la mañana…", filename: "letra.txt" });
  const final = await call("buyer accepts", "POST", `/v1/deliveries/${d.delivery_id}/decision`, buyer.token, { decision: "ACCEPT", terms_hash: v1.terms_hash });
  const chain = await call("audit chain verified", "GET", "/v1/audit/verify", buyer.token);
  if (!chain.ok || !verifyChain(db).ok) throw new Error("audit chain broken");

  const evidence = {
    run: "phase1_vertical_slice", at: new Date().toISOString(), bun: Bun.version,
    result: final.work_status === "ACCEPTED" && final.status === "ACTIVE" ? "PASS" : "FAIL",
    contract: { status: final.status, work_status: final.work_status, active_version: final.active_version, terms_hash: v1.terms_hash },
    delivery_sha256: d.content_sha256, audit: chain, steps: log,
    note: "Accepted work is not payment. No money moved: payments start in phase 2.",
  };
  const dir = join(import.meta.dir, "../evidence/phase1_slice");
  mkdirSync(dir, { recursive: true });
  const file = join(dir, `${evidence.at.replace(/[:.]/g, "-")}.json`);
  writeFileSync(file, JSON.stringify(evidence, null, 2) + "\n");
  console.log(`${evidence.result} ${log.length} steps, audit events=${chain.count} head=${chain.head.slice(0, 16)}… -> ${file}`);
  if (evidence.result !== "PASS") process.exitCode = 1;
} finally {
  server.stop(true);
}
