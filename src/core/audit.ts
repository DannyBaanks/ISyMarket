import type { DB } from "./db";
import { canonical, nowIso, sha256Hex } from "./util";

export const GENESIS = "0".repeat(64);

export interface EventInput {
  actor: string;
  type: string;
  entity: string;
  entityId: string;
  data?: Record<string, unknown>;
}

/** Append one event to the hash chain. Must run inside the caller's transaction. */
export function appendEvent(db: DB, e: EventInput): { seq: number; hash: string } {
  const last = db.query("SELECT hash FROM events ORDER BY seq DESC LIMIT 1").get() as { hash: string } | null;
  const prev = last?.hash ?? GENESIS;
  const at = nowIso();
  const data = canonical(e.data ?? {});
  const hash = sha256Hex(prev + canonical({ at, actor: e.actor, type: e.type, entity: e.entity, entity_id: e.entityId, data }));
  const r = db
    .query("INSERT INTO events (at, actor, type, entity, entity_id, data, prev_hash, hash) VALUES (?,?,?,?,?,?,?,?)")
    .run(at, e.actor, e.type, e.entity, e.entityId, data, prev, hash);
  return { seq: Number(r.lastInsertRowid), hash };
}

/** Recompute the whole chain. Returns the first broken seq, or null when intact. */
export function verifyChain(db: DB): { ok: boolean; count: number; brokenAt: number | null; head: string } {
  const rows = db.query("SELECT * FROM events ORDER BY seq").all() as Array<Record<string, string | number>>;
  let prev = GENESIS;
  for (const r of rows) {
    const h = sha256Hex(
      prev + canonical({ at: r.at, actor: r.actor, type: r.type, entity: r.entity, entity_id: r.entity_id, data: r.data }),
    );
    if (r.prev_hash !== prev || r.hash !== h) return { ok: false, count: rows.length, brokenAt: Number(r.seq), head: prev };
    prev = h;
  }
  return { ok: true, count: rows.length, brokenAt: null, head: prev };
}

export function eventsFor(db: DB, entity: string, entityId: string) {
  return (db.query("SELECT * FROM events WHERE entity = ? AND entity_id = ? ORDER BY seq").all(entity, entityId) as Array<
    Record<string, unknown>
  >).map((r) => ({ ...r, data: JSON.parse(String(r.data)) }));
}
