import type { DB } from "./db";
import { forbidden, newId, nowIso, sha256Hex, unauthenticated } from "./util";

export const SCOPES = [
  "market:read",
  "task:write",
  "bid:write",
  "delivery:write",
  "worker:write",
  "award:write",
  "contract:sign",
  "acceptance:write",
  "payment:write",
  "provider:write",
  "token:write",
  "site:read",
  "site:write",
  "ai:generate",
  "site:publish",
  "giro:review",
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
  "site:publish",
  "giro:review",
]);

export type TokenKind = "human" | "agent" | "delegate";

/** Scopes a buyer may hand to an assistant (delegate token). Nothing that signs, awards, accepts or pays. */
export const DELEGATE_SCOPES: ReadonlySet<Scope> = new Set<Scope>(["market:read", "task:write"]);

/** Default lifetimes. Every token expires; a leaked agent token stops working on its own. */
export const TOKEN_TTL_S: Record<TokenKind, number> = { human: 30 * 86400, agent: 30 * 86400, delegate: 7 * 86400 };

export interface Principal {
  userId: string;
  tokenId: string;
  scopes: ReadonlySet<string>;
  /** Non-null when this token is an agent acting for exactly one provider. */
  agentProviderId: string | null;
  kind: TokenKind;
}

export function hashToken(raw: string): string {
  return sha256Hex("isymarket-token:" + raw);
}

export function mintToken(
  db: DB,
  userId: string,
  scopes: readonly Scope[],
  providerId: string | null,
  label: string,
  opts: { kind?: TokenKind; ttlS?: number } = {},
) {
  const kind: TokenKind = opts.kind ?? (providerId ? "agent" : "human");
  if (kind === "agent" && !providerId) throw forbidden("agent tokens must be bound to a provider");
  if (kind !== "agent" && providerId) throw forbidden("only agent tokens are bound to a provider");
  if (kind !== "human") {
    const bad = scopes.filter((s) => HUMAN_ONLY.has(s));
    if (bad.length) throw forbidden(`${kind} tokens cannot hold human-only scopes: ${bad.join(", ")}`);
  }
  if (kind === "delegate") {
    const bad = scopes.filter((s) => !DELEGATE_SCOPES.has(s));
    if (bad.length) throw forbidden(`delegate tokens may only hold ${[...DELEGATE_SCOPES].join(", ")}`);
  }
  const ttl = Math.min(opts.ttlS ?? TOKEN_TTL_S[kind], TOKEN_TTL_S[kind]);
  if (!(ttl > 0)) throw forbidden("token lifetime must be positive");
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  const raw = "ism_" + Buffer.from(bytes).toString("base64url");
  const id = newId("tok");
  const expiresAt = new Date(Date.now() + ttl * 1000).toISOString();
  db.query(
    "INSERT INTO api_tokens (id, token_hash, user_id, provider_id, scopes, label, created_at, kind, expires_at) VALUES (?,?,?,?,?,?,?,?,?)",
  ).run(id, hashToken(raw), userId, providerId, JSON.stringify(scopes), label, nowIso(), kind, expiresAt);
  return { id, token: raw, kind, expires_at: expiresAt };
}

export function authenticate(db: DB, authorization: string | null): Principal {
  const m = /^Bearer\s+(ism_[A-Za-z0-9_-]{20,})$/.exec(authorization ?? "");
  if (!m) throw unauthenticated();
  const row = db
    .query("SELECT id, user_id, provider_id, scopes, revoked_at, kind, expires_at FROM api_tokens WHERE token_hash = ?")
    .get(hashToken(m[1]!)) as
    | { id: string; user_id: string; provider_id: string | null; scopes: string; revoked_at: string | null; kind: TokenKind; expires_at: string | null }
    | null;
  if (!row || row.revoked_at) throw unauthenticated();
  // Fail closed: a token without an expiry is not accepted (the migration gives older rows one).
  if (!row.expires_at || !(Date.parse(row.expires_at) > Date.now())) throw unauthenticated("token expired");
  // A provider-bound row is an agent no matter what the kind column says (defence against a tampered row).
  const kind: TokenKind = row.provider_id ? "agent" : row.kind;
  return { userId: row.user_id, tokenId: row.id, scopes: new Set(JSON.parse(row.scopes)), agentProviderId: row.provider_id, kind };
}

/** Revalidate a captured principal after asynchronous work; never trust its old scopes. */
export function refreshPrincipal(db: DB, p: Principal): Principal {
  const row = db.query("SELECT user_id, provider_id, scopes, revoked_at, kind, expires_at FROM api_tokens WHERE id = ?").get(p.tokenId) as
    { user_id: string; provider_id: string | null; scopes: string; revoked_at: string | null; kind: TokenKind; expires_at: string | null } | null;
  if (!row || row.revoked_at || !row.expires_at || !(Date.parse(row.expires_at) > Date.now())) throw unauthenticated("token revoked or expired");
  if (row.user_id !== p.userId || row.provider_id !== p.agentProviderId || (row.provider_id ? "agent" : row.kind) !== p.kind) throw unauthenticated("token identity changed");
  return { ...p, scopes: new Set(JSON.parse(row.scopes)) };
}

export function requireScope(p: Principal, s: Scope) {
  // Site editors must be able to read back the drafts they modify. Keep that compatibility while
  // allowing read-only site tokens to be minted without granting write authority.
  const hasScope = p.scopes.has(s) || (s === "site:read" && p.scopes.has("site:write"));
  if (!hasScope) throw forbidden(`token lacks scope ${s}`);
  // Defence in depth: even if a row was tampered with, non-human tokens never exercise human-only scopes.
  if ((p.agentProviderId || p.kind !== "human") && HUMAN_ONLY.has(s)) throw forbidden(`scope ${s} requires a human (non-agent) token`);
  if (p.kind === "delegate" && !DELEGATE_SCOPES.has(s)) throw forbidden(`scope ${s} is not available to delegate tokens`);
}

/** Only a human session manages tokens. Revoking is allowed for any of the caller's own tokens. */
export function revokeToken(db: DB, p: Principal, tokenId: string) {
  requireScope(p, "token:write");
  const r = db.query("UPDATE api_tokens SET revoked_at = ? WHERE id = ? AND user_id = ? AND revoked_at IS NULL").run(nowIso(), tokenId, p.userId);
  if (r.changes !== 1) throw forbidden("token not found or not yours");
}

export function listTokens(db: DB, p: Principal) {
  requireScope(p, "token:write");
  return db
    .query("SELECT id, kind, provider_id, scopes, label, created_at, expires_at, revoked_at FROM api_tokens WHERE user_id = ? ORDER BY created_at")
    .all(p.userId)
    .map((r: any) => ({ ...r, scopes: JSON.parse(r.scopes) }));
}
