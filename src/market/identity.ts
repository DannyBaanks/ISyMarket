import { HUMAN_ONLY, mintToken, requireScope, SCOPES, type Principal, type Scope } from "../core/auth";
import { appendEvent } from "../core/audit";
import type { DB } from "../core/db";
import { conflict, forbidden, invalid, newId, nowIso, str } from "../core/util";

const HUMAN_SCOPES: Scope[] = [...SCOPES];

/**
 * MVP identity: a handle plus a bearer token. Real identity verification (KYC, the Pey account
 * owner) is out of scope for phase 1 and is listed as a risk in THREAT_MODEL.md.
 */
export function registerUser(db: DB, body: Record<string, unknown>) {
  const handle = str(body, "handle", { min: 3, max: 32 }).toLowerCase();
  if (!/^[a-z0-9_.-]+$/.test(handle)) throw invalid("handle may contain a-z 0-9 _ . - only");
  const displayName = str(body, "display_name", { max: 80, optional: true }) || handle;
  return db.transaction(() => {
    if (db.query("SELECT 1 FROM users WHERE handle = ?").get(handle)) throw conflict("handle already taken");
    const id = newId("usr");
    db.query("INSERT INTO users (id, handle, display_name, created_at) VALUES (?,?,?,?)").run(id, handle, displayName, nowIso());
    const tok = mintToken(db, id, HUMAN_SCOPES, null, "human-session");
    appendEvent(db, { actor: id, type: "user.registered", entity: "user", entityId: id, data: { handle } });
    return { user: { id, handle, display_name: displayName }, token: tok.token, token_id: tok.id };
  }).immediate();
}

/** A human mints a restricted token for one of the providers they operate (e.g. an MCP agent). */
export function mintAgentToken(db: DB, p: Principal, body: Record<string, unknown>) {
  requireScope(p, "token:write");
  const providerId = str(body, "provider_id", { max: 64 });
  const prov = db.query("SELECT operator_user_id FROM providers WHERE id = ?").get(providerId) as { operator_user_id: string } | null;
  if (!prov || prov.operator_user_id !== p.userId) throw forbidden("you do not operate that provider");
  const requested = Array.isArray(body.scopes) ? (body.scopes as unknown[]) : ["market:read", "bid:write", "delivery:write"];
  const scopes: Scope[] = [];
  for (const s of requested) {
    if (typeof s !== "string" || !(SCOPES as readonly string[]).includes(s)) throw invalid(`unknown scope ${String(s)}`);
    scopes.push(s as Scope);
  }
  if (scopes.some((s) => HUMAN_ONLY.has(s))) throw forbidden("agent tokens cannot hold human-only scopes");
  return db.transaction(() => {
    const tok = mintToken(db, p.userId, scopes, providerId, str(body, "label", { max: 60, optional: true }) || "agent");
    appendEvent(db, { actor: p.userId, type: "token.agent_minted", entity: "provider", entityId: providerId, data: { token_id: tok.id, scopes } });
    return { token: tok.token, token_id: tok.id, provider_id: providerId, scopes };
  }).immediate();
}

export function whoami(db: DB, p: Principal) {
  const u = db.query("SELECT id, handle, display_name FROM users WHERE id = ?").get(p.userId);
  const providers = db.query("SELECT id, kind, display_name FROM providers WHERE operator_user_id = ?").all(p.userId);
  return { user: u, scopes: [...p.scopes], agent_provider_id: p.agentProviderId, providers };
}
