import type { DB } from "./db";
import { forbidden, newId, nowIso, sha256Hex, unauthenticated } from "./util";

export const SCOPES = [
  "market:read",
  "task:write",
  "bid:write",
  "delivery:write",
  "award:write",
  "contract:sign",
  "acceptance:write",
  "payment:write",
  "provider:write",
  "token:write",
] as const;
export type Scope = (typeof SCOPES)[number];

/**
 * Scopes that carry contractual or administrative authority. They are never granted to a token
 * bound to an agent: an agent can find work, bid and deliver, but a human signs, accepts and awards.
 * Enforced here, outside any model.
 */
export const HUMAN_ONLY: ReadonlySet<Scope> = new Set<Scope>([
  "award:write",
  "contract:sign",
  "acceptance:write",
  "payment:write",
  "provider:write",
  "token:write",
]);

export interface Principal {
  userId: string;
  tokenId: string;
  scopes: ReadonlySet<string>;
  /** Non-null when this token is an agent acting for exactly one provider. */
  agentProviderId: string | null;
}

export function hashToken(raw: string): string {
  return sha256Hex("isymarket-token:" + raw);
}

export function mintToken(db: DB, userId: string, scopes: readonly Scope[], providerId: string | null, label: string) {
  if (providerId) {
    const bad = scopes.filter((s) => HUMAN_ONLY.has(s));
    if (bad.length) throw forbidden(`agent tokens cannot hold human-only scopes: ${bad.join(", ")}`);
  }
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  const raw = "ism_" + Buffer.from(bytes).toString("base64url");
  const id = newId("tok");
  db.query("INSERT INTO api_tokens (id, token_hash, user_id, provider_id, scopes, label, created_at) VALUES (?,?,?,?,?,?,?)").run(
    id,
    hashToken(raw),
    userId,
    providerId,
    JSON.stringify(scopes),
    label,
    nowIso(),
  );
  return { id, token: raw };
}

export function authenticate(db: DB, authorization: string | null): Principal {
  const m = /^Bearer\s+(ism_[A-Za-z0-9_-]{20,})$/.exec(authorization ?? "");
  if (!m) throw unauthenticated();
  const row = db
    .query("SELECT id, user_id, provider_id, scopes, revoked_at FROM api_tokens WHERE token_hash = ?")
    .get(hashToken(m[1]!)) as { id: string; user_id: string; provider_id: string | null; scopes: string; revoked_at: string | null } | null;
  if (!row || row.revoked_at) throw unauthenticated();
  return { userId: row.user_id, tokenId: row.id, scopes: new Set(JSON.parse(row.scopes)), agentProviderId: row.provider_id };
}

export function requireScope(p: Principal, s: Scope) {
  if (!p.scopes.has(s)) throw forbidden(`token lacks scope ${s}`);
  // Defence in depth: even if a row was tampered with, agent tokens never exercise human-only scopes.
  if (p.agentProviderId && HUMAN_ONLY.has(s)) throw forbidden(`scope ${s} requires a human (non-agent) token`);
}

export function revokeToken(db: DB, p: Principal, tokenId: string) {
  const r = db.query("UPDATE api_tokens SET revoked_at = ? WHERE id = ? AND user_id = ? AND revoked_at IS NULL").run(nowIso(), tokenId, p.userId);
  if (r.changes !== 1) throw forbidden("token not found or not yours");
}
