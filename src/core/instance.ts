// F10: which API process owns a RUNNING run or agent session.
// Several processes may share one database file. Each registers an instance and refreshes heartbeat_at; a startup
// or periodic reaper may only close work whose owner is gone (no heartbeat within INSTANCE_STALE_MS) or unknown
// (legacy rows with owner_instance NULL). Work owned by a live instance, including this one, is never touched.
import type { DB } from "./db";

export const INSTANCE_ID = "ins_" + crypto.randomUUID().replaceAll("-", "");
export const INSTANCE_HEARTBEAT_MS = 10_000;
export const INSTANCE_STALE_MS = 60_000;

export function registerInstance(db: DB, id = INSTANCE_ID, now = Date.now()) {
  db.query("INSERT INTO server_instances (id, pid, started_at, heartbeat_at) VALUES (?,?,?,?) ON CONFLICT(id) DO UPDATE SET heartbeat_at = excluded.heartbeat_at").run(id, process.pid, now, now);
}

export function heartbeatInstance(db: DB, id = INSTANCE_ID, now = Date.now()) {
  db.query("UPDATE server_instances SET heartbeat_at = ? WHERE id = ?").run(now, id);
}

export interface ReapOptions {
  /** This process. Its own rows are never reaped. */
  self?: string;
  now?: number;
  staleMs?: number;
}

/**
 * SQL predicate (for a table with owner_instance) selecting rows whose owner is not alive.
 * Bind order: self, now - staleMs.
 */
export const DEAD_OWNER_SQL =
  "(owner_instance IS NULL OR (owner_instance != ? AND owner_instance NOT IN (SELECT id FROM server_instances WHERE heartbeat_at >= ?)))";

export function deadOwnerArgs(o: ReapOptions = {}): [string, number] {
  return [o.self ?? INSTANCE_ID, (o.now ?? Date.now()) - (o.staleMs ?? INSTANCE_STALE_MS)];
}
