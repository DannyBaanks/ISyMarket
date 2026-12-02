import { requireScope, type Principal } from "../core/auth";
import { appendEvent } from "../core/audit";
import type { DB } from "../core/db";
import { forbidden, int, newId, notFound, nowIso, oneOf, str, strList } from "../core/util";

export const PROVIDER_KINDS = ["HUMAN", "COMPUTE", "AGENT"] as const;
export const VALIDATION_MODES = ["DETERMINISTIC", "HUMAN", "HYBRID"] as const;

/** Only a human creates a provider; that human is its responsible operator, whatever its kind. */
export function createProvider(db: DB, p: Principal, body: Record<string, unknown>) {
  requireScope(p, "provider:write");
  const kind = oneOf(body, "kind", PROVIDER_KINDS);
  const name = str(body, "display_name", { max: 80 });
  const bio = str(body, "bio", { max: 1000, optional: true });
  const caps = strList(body, "capabilities", { maxItems: 32, maxLen: 64 }).map((c) => c.toLowerCase());
  return db.transaction(() => {
    const id = newId("prv");
    db.query("INSERT INTO providers (id, operator_user_id, kind, display_name, bio, capabilities, created_at) VALUES (?,?,?,?,?,?,?)").run(
      id,
      p.userId,
      kind,
      name,
      bio,
      JSON.stringify(caps),
      nowIso(),
    );
    appendEvent(db, { actor: p.userId, type: "provider.created", entity: "provider", entityId: id, data: { kind, capabilities: caps } });
    return getProvider(db, id);
  }).immediate();
}

export function getProvider(db: DB, id: string) {
  const r = db
    .query(
      `SELECT p.id, p.kind, p.display_name, p.bio, p.capabilities, p.created_at, u.handle AS operator_handle
       FROM providers p JOIN users u ON u.id = p.operator_user_id WHERE p.id = ?`,
    )
    .get(id) as Record<string, string> | null;
  if (!r) throw notFound("provider not found");
  return { ...r, capabilities: JSON.parse(r.capabilities!) as string[] };
}

/** True when the principal may act for this provider: its human operator, or an agent token bound to it. */
export function actsForProvider(db: DB, p: Principal, providerId: string): boolean {
  if (p.agentProviderId) return p.agentProviderId === providerId;
  const r = db.query("SELECT operator_user_id FROM providers WHERE id = ?").get(providerId) as { operator_user_id: string } | null;
  return !!r && r.operator_user_id === p.userId;
}

export function createService(db: DB, p: Principal, body: Record<string, unknown>) {
  requireScope(p, "provider:write");
  const providerId = str(body, "provider_id", { max: 64 });
  if (!actsForProvider(db, p, providerId)) throw forbidden("you do not operate that provider");
  const s = {
    title: str(body, "title", { max: 120 }),
    description: str(body, "description", { max: 4000 }),
    price_cents: int(body, "price_cents", { min: 1, max: 100_000_000 }),
    delivery_days: int(body, "delivery_days", { min: 1, max: 365 }),
    validation_mode: oneOf(body, "validation_mode", VALIDATION_MODES, "HUMAN"),
    requirements: str(body, "requirements", { max: 2000, optional: true }),
  };
  return db.transaction(() => {
    const id = newId("svc");
    db.query(
      `INSERT INTO services (id, provider_id, title, description, price_cents, delivery_days, validation_mode, requirements, created_at)
       VALUES (?,?,?,?,?,?,?,?,?)`,
    ).run(id, providerId, s.title, s.description, s.price_cents, s.delivery_days, s.validation_mode, s.requirements, nowIso());
    appendEvent(db, { actor: p.userId, type: "service.published", entity: "service", entityId: id, data: { provider_id: providerId, price_cents: s.price_cents } });
    return { id, provider_id: providerId, ...s, currency: "MXN", status: "ACTIVE" };
  }).immediate();
}

export function listServices(db: DB, q: { kind?: string | null; q?: string | null; provider_id?: string | null }) {
  const where = ["s.status = 'ACTIVE'"];
  const args: string[] = [];
  if (q.kind) (where.push("p.kind = ?"), args.push(q.kind));
  if (q.provider_id) (where.push("s.provider_id = ?"), args.push(q.provider_id));
  if (q.q) (where.push("(s.title LIKE ? OR s.description LIKE ?)"), args.push(`%${q.q}%`, `%${q.q}%`));
  return db
    .query(
      `SELECT s.*, p.kind AS provider_kind, p.display_name AS provider_name FROM services s
       JOIN providers p ON p.id = s.provider_id WHERE ${where.join(" AND ")} ORDER BY s.created_at DESC LIMIT 100`,
    )
    .all(...args);
}
