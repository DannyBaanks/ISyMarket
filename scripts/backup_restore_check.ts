// S14: backup / "ransomware" / restore drill on a throwaway database. Never touches a real DB.
//   bun run scripts/backup_restore_check.ts
// 1) build a world, 2) online backup with VACUUM INTO (consistent snapshot while open),
// 3) more writes after the backup, 4) "encrypt" the live file (overwrite with random bytes),
// 5) the server refuses to open it, 6) restore from the backup, 7) chain verifies, counts match the
// snapshot, and the post-backup writes are reported as LOST (the honest RPO of this procedure).
import { copyFileSync, mkdtempSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { openDb } from "../src/core/db";
import { verifyChain } from "../src/core/audit";
import { createApp } from "../src/api/server";
import { sha256Hex } from "../src/core/util";

const dir = mkdtempSync(join(tmpdir(), "ism-s14-"));
const live = join(dir, "live.sqlite");
const backup = join(dir, "backup.sqlite");
const out: Record<string, unknown> = {};
try {
  let db = openDb(live);
  const app = createApp(db, { devSignup: true });
  const api = async (m: string, p: string, t?: string, b?: unknown) =>
    (await (await app(new Request("http://t" + p, { method: m, headers: { "content-type": "application/json", ...(t ? { authorization: "Bearer " + t } : {}) }, body: b ? JSON.stringify(b) : undefined }))).json()) as any;
  const u = await api("POST", "/v1/users", undefined, { handle: "respaldo" });
  for (let i = 0; i < 5; i++) await api("POST", "/v1/tasks", u.token, { title: "t" + i, description: "d", budget_cents: 100, deadline: new Date(Date.now() + 86400_000).toISOString(), deliverables: ["x"], acceptance: { mode: "HUMAN", criteria: ["x"] } });
  db.query("VACUUM INTO ?").run(backup);
  const snap = { tasks: (db.query("SELECT COUNT(*) n FROM tasks").get() as any).n, chain: verifyChain(db) };
  out.backup = { sha256: sha256Hex(await Bun.file(backup).bytes()), bytes: statSync(backup).size, tasks: snap.tasks, events: snap.chain.count, head: snap.chain.head };
  await api("POST", "/v1/tasks", u.token, { title: "after-backup", description: "d", budget_cents: 100, deadline: new Date(Date.now() + 86400_000).toISOString(), deliverables: ["x"], acceptance: { mode: "HUMAN", criteria: ["x"] } });
  const beforeAttack = (db.query("SELECT COUNT(*) n FROM tasks").get() as any).n;
  db.close();
  // "ransomware": the live file and its WAL are replaced by random bytes
  for (const f of [live, live + "-wal", live + "-shm"]) {
    try {
      const size = Math.max(4096, statSync(f).size);
      writeFileSync(f, crypto.getRandomValues(new Uint8Array(Math.min(size, 65536))));
    } catch {}
  }
  let openedEncrypted = false;
  try {
    const x = openDb(live);
    x.query("SELECT COUNT(*) FROM tasks").get();
    openedEncrypted = true;
    x.close();
  } catch (e) {
    out.encrypted_open_error = String(e).slice(0, 120);
  }
  out.encrypted_db_refused = !openedEncrypted;
  // restore
  for (const f of [live + "-wal", live + "-shm"]) rmSync(f, { force: true });
  copyFileSync(backup, live);
  db = openDb(live);
  const restored = { tasks: (db.query("SELECT COUNT(*) n FROM tasks").get() as any).n, chain: verifyChain(db) };
  out.restored = { tasks: restored.tasks, events: restored.chain.count, chain_ok: restored.chain.ok, head_matches_backup: restored.chain.head === snap.chain.head };
  out.lost_writes_since_backup = { tasks: beforeAttack - restored.tasks };
  const tokenStillValid = (await (await createApp(db, { devSignup: false })(new Request("http://t/v1/me", { headers: { authorization: "Bearer " + u.token } }))).json()) as any;
  out.restored_token_works = !!tokenStillValid.user;
  db.close();
  out.verdict = out.encrypted_db_refused && restored.chain.ok && restored.tasks === snap.tasks && restored.chain.head === snap.chain.head ? "PASS" : "FAIL";
} finally {
  rmSync(dir, { recursive: true, force: true });
}
out.notes = [
  "RPO = time since the last VACUUM INTO; writes after it are lost (reported above). No automatic schedule exists yet.",
  "A restored database keeps tokens valid: rotate tokens after a compromise (POST /v1/tokens/:id/revoke).",
  "Backups must live outside the host that runs the server to survive a host-level ransomware; not demonstrated.",
];
console.log(JSON.stringify(out, null, 2));
process.exit(out.verdict === "PASS" ? 0 : 1);
