// F10: which API process owns a RUNNING run or agent session.
// Several processes may share one database file. Each registers an instance and refreshes heartbeat_at.
//
// Reaping is debounced in two phases so a process that is only paused (GC, SIGSTOP, laptop suspend, a slow disk)
// is not declared dead on the first missed beat:
//   1. SUSPECT: a reaper tick sees the owner without a heartbeat for INSTANCE_STALE_MS and records suspect_since.
//   2. CONFIRM: only if it is still silent INSTANCE_CONFIRM_MS after that first sighting is its work closed.
// Any heartbeat in between clears suspect_since: the owner revived and keeps its work.
// An owner that never registered cannot revive, and legacy rows (owner NULL) keep the old startup behaviour.
//
// Debouncing lowers false positives; it cannot make them impossible. A process frozen longer than both windows
// will be reaped. The second half of the contract is fencing: when it wakes up it must not overwrite the closed
// state (see the conditioned final writes in worker/runs.ts and agents/workbench.ts, and abortReaped*).
import type { DB } from "./db";

export const INSTANCE_ID = "ins_" + crypto.randomUUID().replaceAll("-", "");
export const INSTANCE_HEARTBEAT_MS = 10_000;
export const INSTANCE_STALE_MS = 60_000;
export const INSTANCE_CONFIRM_MS = 30_000;

export function registerInstance(db: DB, id = INSTANCE_ID, now = Date.now()) {
  db.query(
    "INSERT INTO server_instances (id, pid, started_at, heartbeat_at, suspect_since) VALUES (?,?,?,?,NULL) ON CONFLICT(id) DO UPDATE SET heartbeat_at = excluded.heartbeat_at, suspect_since = NULL",
  ).run(id, process.pid, now, now);
}

/** A heartbeat also revives: it clears any suspicion recorded by another process. */
export function heartbeatInstance(db: DB, id = INSTANCE_ID, now = Date.now()) {
  db.query("UPDATE server_instances SET heartbeat_at = ?, suspect_since = NULL WHERE id = ?").run(now, id);
}

export interface ReapOptions {
  /** This process. Its own rows are never reaped and it is never marked suspect. */
  self?: string;
  now?: number;
  staleMs?: number;
  confirmMs?: number;
}

/** Phase 1: record the first sighting of a silent instance. Idempotent; returns how many became suspect now. */
export function markSuspects(db: DB, o: ReapOptions = {}): number {
  const now = o.now ?? Date.now();
  const r = db
    .query("UPDATE server_instances SET suspect_since = ? WHERE id != ? AND suspect_since IS NULL AND heartbeat_at < ?")
    .run(now, o.self ?? INSTANCE_ID, now - (o.staleMs ?? INSTANCE_STALE_MS));
  return r.changes;
}

/**
 * SQL predicate (for a table with owner_instance) selecting rows whose owner is confirmed dead.
 * Bind with deadOwnerArgs(): self, stale cutoff, confirm cutoff.
 */
export const DEAD_OWNER_SQL = `(owner_instance IS NULL OR (owner_instance != ? AND (
  owner_instance NOT IN (SELECT id FROM server_instances)
  OR owner_instance IN (SELECT id FROM server_instances WHERE heartbeat_at < ? AND suspect_since IS NOT NULL AND suspect_since <= ?))))`;

export function deadOwnerArgs(o: ReapOptions = {}): [string, number, number] {
  const now = o.now ?? Date.now();
  return [o.self ?? INSTANCE_ID, now - (o.staleMs ?? INSTANCE_STALE_MS), now - (o.confirmMs ?? INSTANCE_CONFIRM_MS)];
}
