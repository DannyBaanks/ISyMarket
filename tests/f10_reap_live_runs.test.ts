// F10: startup/periodic reapers must not rewrite runs or sessions that a LIVE process still owns.
// Rows are inserted directly; "ins_other" stands for another API process on the same database file.
import { describe, expect, test } from "bun:test";
import { harness } from "./helpers";
import { reapOrphanRuns } from "../src/worker/runs";
import { reapOrphanSessions } from "../src/agents/workbench";
import { heartbeatInstance, INSTANCE_CONFIRM_MS, INSTANCE_ID, INSTANCE_STALE_MS, registerInstance } from "../src/core/instance";
import { recordRunOutcome } from "../src/worker/runs";
import { verifyChain } from "../src/core/audit";
import { nowIso } from "../src/core/util";

const T0 = 1_800_000_000_000;

function world() {
  const { db } = harness();
  db.exec("PRAGMA foreign_keys = OFF");
  const run = (id: string, owner: string | null) =>
    db.query("INSERT INTO worker_runs (id, grant_id, contract_id, provider_id, started_by, via_token_id, status, input_sha256, started_at, owner_instance) VALUES (?, 'g', 'c', 'p', 'u', 't', 'RUNNING', 'x', ?, ?)").run(id, nowIso(), owner);
  const session = (id: string, tok: string, owner: string | null) => {
    db.query("INSERT INTO api_tokens (id, token_hash, user_id, scopes, label, created_at, kind) VALUES (?, ?, 'u', '[]', 'x', ?, 'human')").run(tok, "h_" + tok, nowIso());
    db.query("INSERT INTO agent_sessions (id, site_id, user_id, backend, model, task, status, token_id, created_at, owner_instance) VALUES (?, 's', 'u', 'b', 'm', 't', 'RUNNING', ?, ?, ?)").run(id, tok, nowIso(), owner);
  };
  const runStatus = (id: string) => (db.query("SELECT status FROM worker_runs WHERE id = ?").get(id) as { status: string }).status;
  const sesStatus = (id: string) => (db.query("SELECT status FROM agent_sessions WHERE id = ?").get(id) as { status: string }).status;
  const revoked = (tok: string) => (db.query("SELECT revoked_at FROM api_tokens WHERE id = ?").get(tok) as { revoked_at: string | null }).revoked_at;
  return { db, run, session, runStatus, sesStatus, revoked };
}

describe("F10 reapers only close work whose owner process is gone", () => {
  test("a run owned by another LIVE instance is left RUNNING", () => {
    const w = world();
    registerInstance(w.db, "ins_other", T0);
    w.run("run_other", "ins_other");
    expect(reapOrphanRuns(w.db, { now: T0 + 1000 })).toBe(0);
    expect(w.runStatus("run_other")).toBe("RUNNING");
  });

  test("a session owned by another LIVE instance keeps its status and its token", () => {
    const w = world();
    registerInstance(w.db, "ins_other", T0);
    w.session("ses_other", "tok_other", "ins_other");
    expect(reapOrphanSessions(w.db, { now: T0 + 1000 })).toBe(0);
    expect(w.sesStatus("ses_other")).toBe("RUNNING");
    expect(w.revoked("tok_other")).toBeNull();
  });

  test("debounce: a silent owner is first only SUSPECT; its work is closed after the confirm window", () => {
    const w = world();
    registerInstance(w.db, "ins_dead", T0);
    w.run("run_dead", "ins_dead");
    w.session("ses_dead", "tok_dead", "ins_dead");
    const firstSighting = T0 + INSTANCE_STALE_MS + 1;
    expect(reapOrphanRuns(w.db, { now: firstSighting })).toBe(0); // phase 1: suspect only
    expect(reapOrphanSessions(w.db, { now: firstSighting })).toBe(0);
    expect(w.runStatus("run_dead")).toBe("RUNNING");
    expect(w.revoked("tok_dead")).toBeNull();
    const confirmed = { now: firstSighting + INSTANCE_CONFIRM_MS };
    expect(reapOrphanRuns(w.db, confirmed)).toBe(1); // phase 2: still silent => dead
    expect(reapOrphanSessions(w.db, confirmed)).toBe(1);
    expect(w.runStatus("run_dead")).toBe("FAILED");
    expect(w.sesStatus("ses_dead")).toBe("INTERRUPTED");
    expect(w.revoked("tok_dead")).not.toBeNull();
  });

  test("debounce: an owner that beats again while SUSPECT revives and keeps its work", () => {
    const w = world();
    registerInstance(w.db, "ins_paused", T0);
    w.run("run_paused", "ins_paused");
    const firstSighting = T0 + INSTANCE_STALE_MS + 1;
    reapOrphanRuns(w.db, { now: firstSighting }); // suspect
    heartbeatInstance(w.db, "ins_paused", firstSighting + 5_000); // it was only paused
    const s = w.db.query("SELECT suspect_since FROM server_instances WHERE id = 'ins_paused'").get() as { suspect_since: number | null };
    expect(s.suspect_since).toBeNull();
    expect(reapOrphanRuns(w.db, { now: firstSighting + INSTANCE_CONFIRM_MS })).toBe(0);
    expect(w.runStatus("run_paused")).toBe("RUNNING");
  });

  test("fencing: a process that revives after being reaped cannot overwrite the closed state", () => {
    const w = world();
    w.run("run_late", "ins_frozen"); // never registered => reaped at once by a sibling
    expect(reapOrphanRuns(w.db, { now: T0 })).toBe(1);
    expect(w.runStatus("run_late")).toBe("FAILED");
    const applied = recordRunOutcome(w.db, { runId: "run_late", contractId: "c", status: "SUCCEEDED", outputSha: "o", exitCode: 0, detail: "", ended: nowIso(), receiptSha: "r" }, "ins_frozen");
    expect(applied).toBe(false);
    expect(w.runStatus("run_late")).toBe("FAILED");
    const types = (w.db.query("SELECT type FROM events ORDER BY seq").all() as Array<{ type: string }>).map((e) => e.type);
    expect(types).toContain("worker.run_late_result");
    expect(types).not.toContain("worker.run_finished");
    expect(verifyChain(w.db).ok).toBe(true);
  });

  test("fencing: the owner applies its outcome normally when nothing reaped it", () => {
    const w = world();
    registerInstance(w.db, "ins_ok", T0);
    w.run("run_ok", "ins_ok");
    expect(recordRunOutcome(w.db, { runId: "run_ok", contractId: "c", status: "SUCCEEDED", outputSha: "o", exitCode: 0, detail: "", ended: nowIso(), receiptSha: "r" }, "ins_ok")).toBe(true);
    expect(w.runStatus("run_ok")).toBe("SUCCEEDED");
  });

  test("an owner that never registered (crashed before its first heartbeat) counts as dead", () => {
    const w = world();
    w.run("run_ghost", "ins_never");
    expect(reapOrphanRuns(w.db, { now: T0 })).toBe(1);
    expect(w.runStatus("run_ghost")).toBe("FAILED");
  });

  test("legacy rows without owner keep the previous behaviour (closed at startup)", () => {
    const w = world();
    w.run("run_legacy", null);
    w.session("ses_legacy", "tok_legacy", null);
    expect(reapOrphanRuns(w.db, { now: T0 })).toBe(1);
    expect(reapOrphanSessions(w.db, { now: T0 })).toBe(1);
    expect(w.revoked("tok_legacy")).not.toBeNull();
  });

  test("this process never reaps its own work, even if its heartbeat row is stale", () => {
    const w = world();
    registerInstance(w.db, INSTANCE_ID, T0);
    w.run("run_self", INSTANCE_ID);
    expect(reapOrphanRuns(w.db, { now: T0 + 10 * INSTANCE_STALE_MS })).toBe(0);
    expect(w.runStatus("run_self")).toBe("RUNNING");
  });
});

describe("F10 migration", () => {
  test("a database created before owner_instance gains the column on open; legacy rows stay NULL", async () => {
    const { mkdtempSync } = await import("node:fs");
    const { tmpdir } = await import("node:os");
    const { join } = await import("node:path");
    const { openDb } = await import("../src/core/db");
    const path = join(mkdtempSync(join(tmpdir(), "f10-mig-")), "old.sqlite");
    const old = openDb(path);
    old.exec("ALTER TABLE worker_runs DROP COLUMN owner_instance");
    old.exec("ALTER TABLE agent_sessions DROP COLUMN owner_instance");
    old.exec("DROP TABLE server_instances");
    old.close();
    const db = openDb(path);
    for (const t of ["worker_runs", "agent_sessions"]) {
      const cols = (db.query(`SELECT name FROM pragma_table_info('${t}')`).all() as Array<{ name: string }>).map((c) => c.name);
      expect(cols).toContain("owner_instance");
    }
    expect(db.query("SELECT name FROM sqlite_master WHERE name = 'server_instances'").get()).not.toBeNull();
    db.close();
  });
});
