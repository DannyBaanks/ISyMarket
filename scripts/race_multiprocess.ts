// S08 across processes: N OS processes hit the SAME SQLite file at the same instant.
// Parent: builds the world, spawns workers, checks the invariants. Worker: one operation, prints JSON.
//   bun run scripts/race_multiprocess.ts [N]
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { openDb } from "../src/core/db";
import { authenticate } from "../src/core/auth";
import { withIdempotency } from "../src/core/idempotency";
import { decideDelivery } from "../src/market/delivery";
import { awardBid } from "../src/market/tasks";
import { reportProgress } from "../src/market/work";
import { createApp } from "../src/api/server";

const role = process.argv[2];
if (role === "worker") {
  const [, , , dbPath, op, token, a, b, c] = process.argv;
  const db = openDb(dbPath!);
  const p = authenticate(db, "Bearer " + token);
  const startAt = Number(process.env.START_AT);
  while (Date.now() < startAt) {} // spin until the common instant
  const out = (r: unknown) => console.log(JSON.stringify(r));
  try {
    if (op === "award") out({ ok: true, r: (awardBid(db, p, a!, { bid_id: b! }) as any).id });
    else if (op === "accept") out({ ok: true, r: (decideDelivery(db, p, a!, { decision: "ACCEPT", terms_hash: b! }) as any).work_status });
    else if (op === "idem") out({ ok: true, r: await withIdempotency(db, p, c!, "race:progress", { contract: a }, () => reportProgress(db, p, a!, { percent: 33 })) });
  } catch (e: any) {
    out({ ok: false, code: e.code ?? String(e) });
  }
  process.exit(0);
}

const N = Number(process.argv[2] ?? 12);
const dir = mkdtempSync(join(tmpdir(), "ism-race-"));
const dbPath = join(dir, "race.sqlite");
const db = openDb(dbPath);
const app = createApp(db, { devSignup: true });
const call = async (m: string, path: string, tok?: string, body?: unknown) => {
  const r = await app(new Request("http://t" + path, { method: m, headers: { "content-type": "application/json", ...(tok ? { authorization: "Bearer " + tok } : {}) }, body: body ? JSON.stringify(body) : undefined }));
  return (await r.json()) as any;
};
const buyer = await call("POST", "/v1/users", undefined, { handle: "rbuyer" });
const sellers = [] as any[];
for (let i = 0; i < 3; i++) sellers.push(await call("POST", "/v1/users", undefined, { handle: "rseller" + i }));
const task = await call("POST", "/v1/tasks", buyer.token, { title: "carrera", description: "x", budget_cents: 1000, deadline: new Date(Date.now() + 86400_000).toISOString(), deliverables: ["x"], acceptance: { mode: "HUMAN", criteria: ["x"] } });
const bids = [] as string[];
const provs = [] as string[];
for (const s of sellers) {
  const pv = await call("POST", "/v1/providers", s.token, { kind: "HUMAN", display_name: "p", capabilities: ["x"] });
  provs.push(pv.id);
  bids.push((await call("POST", `/v1/tasks/${task.id}/bids`, s.token, { provider_id: pv.id, amount_cents: 900, eta_days: 1 })).id);
}

async function race(args: (i: number) => string[]) {
  const startAt = Date.now() + 1500;
  const procs = Array.from({ length: N }, (_, i) =>
    Bun.spawn([process.execPath, "run", import.meta.path, "worker", dbPath, ...args(i)], { env: { ...process.env, START_AT: String(startAt) }, stdout: "pipe", stderr: "pipe" }),
  );
  return Promise.all(procs.map(async (p) => JSON.parse((await new Response(p.stdout).text()).trim() || '{"ok":false,"code":"NO_OUTPUT"}')));
}

const result: Record<string, unknown> = { n_processes: N };
// 1) N processes award different bids of the same task at once
const awards = await race((i) => ["award", buyer.token, task.id, bids[i % bids.length]!]);
const contracts = (db.query("SELECT COUNT(*) n FROM contracts WHERE task_id = ?").get(task.id) as any).n;
result.award = { ok: awards.filter((r) => r.ok).length, refused: awards.filter((r) => !r.ok).map((r) => r.code), contracts_in_db: contracts };

// sign + deliver so a decision can race
const ctr = (db.query("SELECT id, provider_id FROM contracts WHERE task_id = ?").get(task.id) as any);
const full = await call("GET", `/v1/contracts/${ctr.id}`, buyer.token);
const h = full.versions[0].terms_hash;
const winner = sellers[provs.indexOf(ctr.provider_id)];
await call("POST", `/v1/contracts/${ctr.id}/sign`, buyer.token, { version: 1, terms_hash: h });
await call("POST", `/v1/contracts/${ctr.id}/sign`, winner.token, { version: 1, terms_hash: h });
const dl = await call("POST", `/v1/contracts/${ctr.id}/deliveries`, winner.token, { content: "hecho" });

// 2) N processes accept the same delivery at once
const accepts = await race(() => ["accept", buyer.token, dl.delivery_id, h]);
const decisions = (db.query("SELECT COUNT(*) n FROM acceptance_decisions WHERE delivery_id = ?").get(dl.delivery_id) as any).n;
result.accept = { ok: accepts.filter((r) => r.ok).length, refused: accepts.filter((r) => !r.ok).map((r) => r.code), decisions_in_db: decisions };

// 3) N processes, same idempotency key, same payload, at once (another contract still ACTIVE)
const t2 = await call("POST", "/v1/tasks", buyer.token, { title: "carrera2", description: "x", budget_cents: 1000, deadline: new Date(Date.now() + 86400_000).toISOString(), deliverables: ["x"], acceptance: { mode: "HUMAN", criteria: ["x"] } });
const b2 = await call("POST", `/v1/tasks/${t2.id}/bids`, sellers[0].token, { provider_id: provs[0], amount_cents: 900, eta_days: 1 });
const c2 = await call("POST", `/v1/tasks/${t2.id}/award`, buyer.token, { bid_id: b2.id });
await call("POST", `/v1/contracts/${c2.id}/sign`, buyer.token, { version: 1, terms_hash: c2.versions[0].terms_hash });
await call("POST", `/v1/contracts/${c2.id}/sign`, sellers[0].token, { version: 1, terms_hash: c2.versions[0].terms_hash });
const idem = await race(() => ["idem", sellers[0].token, c2.id, "x", "race-idem-key-01"]);
const progress = (db.query("SELECT COUNT(*) n FROM events WHERE entity_id = ? AND type = 'work.progress'").get(c2.id) as any).n;
result.idempotency = {
  executed: idem.filter((r) => r.ok && r.r && r.r.replayed === false).length,
  replayed: idem.filter((r) => r.ok && r.r?.replayed === true).length,
  in_progress: idem.filter((r) => !r.ok && r.code === "IDEMPOTENCY_IN_PROGRESS").length,
  other: idem.filter((r) => !r.ok && r.code !== "IDEMPOTENCY_IN_PROGRESS").map((r) => r.code),
  progress_events_in_db: progress,
};
const pass = contracts === 1 && (result.award as any).ok === 1 && decisions === 1 && (result.accept as any).ok === 1 && progress === 1 && (result.idempotency as any).executed === 1 && (result.idempotency as any).other.length === 0;
result.verdict = pass ? "PASS" : "FAIL";
console.log(JSON.stringify(result, null, 2));
db.close();
rmSync(dir, { recursive: true, force: true });
process.exit(pass ? 0 : 1);
