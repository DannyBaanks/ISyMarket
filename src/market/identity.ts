import { DELEGATE_SCOPES, HUMAN_ONLY, mintToken, requireScope, SCOPES, type Principal, type Scope } from "../core/auth";
import { appendEvent } from "../core/audit";
import type { DB } from "../core/db";
import { conflict, forbidden, int, invalid, newId, nowIso, str } from "../core/util";
import { issueAiGenerationGrantInTx, parseAiGenerationGrantLimits } from "../commerce/ai_generation";

const HUMAN_SCOPES: Scope[] = SCOPES.filter((scope) => scope !== "giro:review");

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
  const requested = Array.isArray(body.scopes) ? (body.scopes as unknown[]) : ["market:read", "bid:write", "delivery:write", "worker:write"];
  const scopes: Scope[] = [];
  for (const s of requested) {
    if (typeof s !== "string" || !(SCOPES as readonly string[]).includes(s)) throw invalid(`unknown scope ${String(s)}`);
    scopes.push(s as Scope);
  }
  if (scopes.some((s) => HUMAN_ONLY.has(s))) throw forbidden("agent tokens cannot hold human-only scopes");
  const generationRequest = body.ai_generation;
  if (scopes.includes("ai:generate") && (generationRequest === null || typeof generationRequest !== "object" || Array.isArray(generationRequest))) {
    throw invalid("ai_generation is required when requesting ai:generate");
  }
  if (!scopes.includes("ai:generate") && generationRequest !== undefined) throw invalid("ai_generation requires the ai:generate scope");
  const generation = scopes.includes("ai:generate") ? (generationRequest as Record<string, unknown>) : null;
  const generationSiteId = generation ? str(generation, "site_id", { max: 64 }) : null;
  const generationLimits = generation ? parseAiGenerationGrantLimits(generation) : null;
  const ttlS = int(body, "ttl_s", { min: 60, max: 30 * 86400, optional: true }) || undefined;
  return db.transaction(() => {
    const tok = mintToken(db, p.userId, scopes, providerId, str(body, "label", { max: 60, optional: true }) || "agent", { kind: "agent", ttlS });
    const generationGrant = generationSiteId && generationLimits ? issueAiGenerationGrantInTx(db, p, generationSiteId, tok.id, generationLimits) : null;
    appendEvent(db, { actor: p.userId, type: "token.agent_minted", entity: "provider", entityId: providerId, data: { token_id: tok.id, scopes, expires_at: tok.expires_at } });
    return { token: tok.token, token_id: tok.id, provider_id: providerId, scopes, kind: tok.kind, expires_at: tok.expires_at, ...(generationGrant ? { ai_generation_grant: generationGrant } : {}) };
  }).immediate();
}

/**
 * A buyer mints a delegate token for an assistant that may read the market and publish tasks on the
 * buyer's behalf, and nothing else: no awarding, signing, accepting or paying (those stay HUMAN_ONLY).
 */
export function mintDelegateToken(db: DB, p: Principal, body: Record<string, unknown>) {
  requireScope(p, "token:write");
  const requested = Array.isArray(body.scopes) ? (body.scopes as unknown[]) : ["market:read", "task:write"];
  const scopes: Scope[] = [];
  for (const s of requested) {
    if (typeof s !== "string" || !(SCOPES as readonly string[]).includes(s)) throw invalid(`unknown scope ${String(s)}`);
    if (!DELEGATE_SCOPES.has(s as Scope)) throw forbidden(`delegate tokens may only hold ${[...DELEGATE_SCOPES].join(", ")}`);
    scopes.push(s as Scope);
  }
  const ttlS = int(body, "ttl_s", { min: 60, max: 7 * 86400, optional: true }) || undefined;
  return db.transaction(() => {
    const tok = mintToken(db, p.userId, scopes, null, str(body, "label", { max: 60, optional: true }) || "delegate", { kind: "delegate", ttlS });
    appendEvent(db, { actor: p.userId, type: "token.delegate_minted", entity: "user", entityId: p.userId, data: { token_id: tok.id, scopes, expires_at: tok.expires_at } });
    return { token: tok.token, token_id: tok.id, scopes, kind: tok.kind, expires_at: tok.expires_at };
  }).immediate();
}

export function whoami(db: DB, p: Principal) {
  const u = db.query("SELECT id, handle, display_name FROM users WHERE id = ?").get(p.userId);
  const providers = db.query("SELECT id, kind, display_name FROM providers WHERE operator_user_id = ?").all(p.userId);
  return { user: u, scopes: [...p.scopes], token_kind: p.kind, agent_provider_id: p.agentProviderId, providers };
}
