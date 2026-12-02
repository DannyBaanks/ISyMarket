import type { Principal } from "./auth";
import type { DB } from "./db";
import { canonical, conflict, invalid, nowIso, sha256Hex } from "./util";

/**
 * Same principal + key + operation + payload => the stored result is replayed; nothing runs twice.
 * The key is RESERVED in the database before the operation runs (status 0), so a concurrent
 * duplicate — in this process or another one sharing the database (HTTP and MCP stdio) — gets
 * 409 IDEMPOTENCY_IN_PROGRESS instead of executing. A failed run releases the reservation.
 */
export async function withIdempotency(
  db: DB,
  p: Principal,
  key: string,
  operation: string,
  payload: unknown,
  run: () => unknown,
): Promise<{ replayed: boolean; result: unknown }> {
  if (!/^[A-Za-z0-9_.:-]{8,128}$/.test(key)) throw invalid("idempotency key must be 8..128 chars of [A-Za-z0-9_.:-]");
  const reqHash = sha256Hex(operation + "\n" + canonical(payload));
  const reserved = db.transaction(() => {
    const prior = db.query("SELECT route, request_hash, status, response FROM idempotency WHERE user_id = ? AND key = ?").get(p.userId, key) as
      | { route: string; request_hash: string; status: number; response: string }
      | null;
    if (prior) {
      if (prior.request_hash !== reqHash) throw conflict("idempotency key was already used for a different request", "IDEMPOTENCY_KEY_REUSED");
      if (prior.status === 0) throw conflict("a request with this idempotency key is still running", "IDEMPOTENCY_IN_PROGRESS");
      return { replay: JSON.parse(prior.response) as unknown };
    }
    db.query("INSERT INTO idempotency (user_id, key, route, request_hash, status, response, created_at) VALUES (?,?,?,?,0,'null',?)").run(
      p.userId,
      key,
      operation,
      reqHash,
      nowIso(),
    );
    return null;
  }).immediate();
  if (reserved) return { replayed: true, result: reserved.replay };
  let result: unknown;
  try {
    result = await run();
  } catch (e) {
    db.query("DELETE FROM idempotency WHERE user_id = ? AND key = ? AND status = 0").run(p.userId, key);
    throw e;
  }
  db.query("UPDATE idempotency SET status = 201, response = ? WHERE user_id = ? AND key = ?").run(JSON.stringify(result ?? null), p.userId, key);
  return { replayed: false, result };
}
