import { requireScope, type Principal } from "../core/auth";
import { appendEvent } from "../core/audit";
import type { DB } from "../core/db";
import { conflict, forbidden, int, invalid, newId, notFound, nowIso, oneOf, str, strList } from "../core/util";
import { actsForProvider, PROVIDER_KINDS } from "./catalog";
import { createContractFromAward } from "./contracts";
import { parseAcceptance } from "./validators";

// ---- Busco (sección nueva): foto, condición y forma de entrega por encargo ----

export const TASK_CONDITIONS = ["NEW", "LIKE_NEW", "USED", "ANY"] as const;
export const DELIVERY_OPTION_VALUES = ["INCLUDE_TRANSPORT", "PICKUP", "MEET_HALF"] as const;
/** Busco photo cap: 250 KiB of decoded JPEG binary. */
export const MAX_TASK_PHOTO_BYTES = 250 * 1024;
const PHOTO_DATA_URL_PREFIX = "data:image/jpeg;base64,";

/**
 * Optional Busco photo, carried inside the request as a JPEG data URL. Never a remote URL (the
 * server fetches nothing) and never HTML: the payload must decode to real JPEG bytes (SOI marker
 * at 0, EOI marker at the end, trailing NUL padding tolerated) within the 250 KiB cap, so a
 * renamed HTML/PNG/ZIP is rejected. Absent/empty -> null: callers that predate Busco are unchanged.
 */
function parsePhotoDataUrl(raw: unknown): string | null {
  if (raw === undefined || raw === null || raw === "") return null;
  if (typeof raw !== "string") throw invalid("photo_data_url must be a JPEG data URL string");
  if (raw.length > PHOTO_DATA_URL_PREFIX.length + Math.ceil(MAX_TASK_PHOTO_BYTES / 3) * 4) {
    throw invalid(`photo_data_url exceeds the 250 KiB JPEG limit (${MAX_TASK_PHOTO_BYTES} bytes)`);
  }
  if (!raw.startsWith(PHOTO_DATA_URL_PREFIX)) {
    throw invalid("photo_data_url must be an inline JPEG data URL (data:image/jpeg;base64,...): remote URLs and HTML are not accepted");
  }
  const b64 = raw.slice(PHOTO_DATA_URL_PREFIX.length);
  if (!/^[A-Za-z0-9+/]+={0,2}$/.test(b64) || b64.length % 4 !== 0) throw invalid("photo_data_url is not valid base64");
  const bytes = new Uint8Array(Buffer.from(b64, "base64"));
  if (bytes.byteLength === 0) throw invalid("photo_data_url is empty");
  if (bytes.byteLength > MAX_TASK_PHOTO_BYTES) throw invalid(`photo_data_url exceeds the 250 KiB JPEG limit (${MAX_TASK_PHOTO_BYTES} bytes)`);
  // Real JPEG structure: starts with SOI + JFIF/Exif-style marker, ends with EOI (NUL padding allowed).
  if (bytes[0] !== 0xff || bytes[1] !== 0xd8 || bytes[2] !== 0xff) throw invalid("photo_data_url is not a real JPEG file");
  let end = bytes.byteLength;
  while (end > 4 && bytes[end - 1] === 0x00) end--;
  if (bytes[end - 2] !== 0xff || bytes[end - 1] !== 0xd9) throw invalid("photo_data_url is not a real JPEG file");
  return raw;
}

/** Optional delivery preferences: at most 2 DISTINCT options out of DELIVERY_OPTION_VALUES. */
function parseDeliveryOptions(raw: unknown): string[] {
  if (raw === undefined || raw === null) return [];
  if (!Array.isArray(raw)) throw invalid("delivery_options must be an array of strings");
  if (raw.length > 2) throw invalid("delivery_options allows at most 2 options");
  const seen = new Set<string>();
  for (const v of raw) {
    if (typeof v !== "string" || !DELIVERY_OPTION_VALUES.includes(v as (typeof DELIVERY_OPTION_VALUES)[number])) {
      throw invalid(`delivery_options values must be one of ${DELIVERY_OPTION_VALUES.join(", ")}`);
    }
    if (seen.has(v)) throw invalid("delivery_options must be distinct (no duplicates)");
    seen.add(v);
  }
  return [...seen];
}

export function publishTask(db: DB, p: Principal, body: Record<string, unknown>) {
  requireScope(p, "task:write");
  if (p.agentProviderId) throw forbidden("an agent token bound to a provider cannot publish tasks as a buyer");
  const raw = str(body, "deadline", { max: 40 });
  // A bare date means the end of that day in Mexico City (UTC-6, no DST since 2022).
  const deadline = /^\d{4}-\d{2}-\d{2}$/.test(raw) ? `${raw}T23:59:59-06:00` : raw;
  const dl = Date.parse(deadline);
  if (Number.isNaN(dl)) throw invalid("deadline must be an ISO date");
  if (dl < Date.now()) throw invalid("deadline is in the past");
  const t = {
    title: str(body, "title", { max: 120 }),
    description: str(body, "description", { max: 8000 }),
    budget_cents: int(body, "budget_cents", { min: 1, max: 100_000_000 }),
    deadline: new Date(dl).toISOString(),
    provider_kind: body.provider_kind == null ? null : oneOf(body, "provider_kind", PROVIDER_KINDS),
    deliverables: strList(body, "deliverables", { maxItems: 16, maxLen: 300 }),
    acceptance: parseAcceptance(body.acceptance),
    constraints: str(body, "constraints", { max: 2000, optional: true }),
    photo_data_url: parsePhotoDataUrl(body.photo_data_url),
    condition: body.condition == null ? null : oneOf(body, "condition", TASK_CONDITIONS),
    delivery_options: parseDeliveryOptions(body.delivery_options),
  };
  if (!t.deliverables.length) throw invalid("deliverables must list at least one item");
  return db.transaction(() => {
    const id = newId("tsk");
    db.query(
      `INSERT INTO tasks (id, buyer_user_id, title, description, budget_cents, deadline, provider_kind, deliverables, acceptance, constraints, photo_data_url, condition, delivery_options, status, created_at)
       VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,'OPEN',?)`,
    ).run(id, p.userId, t.title, t.description, t.budget_cents, t.deadline, t.provider_kind, JSON.stringify(t.deliverables), JSON.stringify(t.acceptance), t.constraints, t.photo_data_url, t.condition, JSON.stringify(t.delivery_options), nowIso());
    // Audit metadata only. The photo itself never enters the event chain or any log.
    appendEvent(db, { actor: p.userId, type: "task.published", entity: "task", entityId: id, data: { budget_cents: t.budget_cents, provider_kind: t.provider_kind, condition: t.condition, delivery_options: t.delivery_options, has_photo: t.photo_data_url !== null } });
    return getTask(db, id);
  }).immediate();
}

function hydrateTask(r: Record<string, unknown>) {
  const h: Record<string, unknown> = {
    ...r,
    deliverables: JSON.parse(String(r.deliverables)),
    acceptance: JSON.parse(String(r.acceptance)),
    delivery_options: JSON.parse(String(r.delivery_options ?? "[]")),
  };
  // Listings expose a has_photo flag instead of the image bytes; the detail view exposes both.
  if ("has_photo" in r) h.has_photo = !!r.has_photo;
  return h;
}

export function getTask(db: DB, id: string) {
  const r = db
    .query("SELECT t.*, u.handle AS buyer_handle FROM tasks t JOIN users u ON u.id = t.buyer_user_id WHERE t.id = ?")
    .get(id) as Record<string, unknown> | null;
  if (!r) throw notFound("task not found");
  return hydrateTask(r);
}

/** Listing columns: every historical tasks column EXCEPT photo_data_url (listings stay lean), plus a has_photo flag. */
const TASK_LIST_FIELDS = `t.id, t.buyer_user_id, t.title, t.description, t.budget_cents, t.currency, t.deadline, t.provider_kind, t.deliverables, t.acceptance, t.constraints, t.condition, t.delivery_options, t.status, t.created_at, u.handle AS buyer_handle, (t.photo_data_url IS NOT NULL AND t.photo_data_url != '') AS has_photo`;

export function listTasks(db: DB, q: { status?: string | null; kind?: string | null; q?: string | null }) {
  const where = ["t.status = ?"];
  const args: string[] = [q.status || "OPEN"];
  if (q.kind) (where.push("(t.provider_kind = ? OR t.provider_kind IS NULL)"), args.push(q.kind));
  if (q.q) (where.push("(t.title LIKE ? OR t.description LIKE ?)"), args.push(`%${q.q}%`, `%${q.q}%`));
  return (db
    .query(`SELECT ${TASK_LIST_FIELDS} FROM tasks t JOIN users u ON u.id = t.buyer_user_id WHERE ${where.join(" AND ")} ORDER BY t.created_at DESC LIMIT 100`)
    .all(...args) as Record<string, unknown>[]).map(hydrateTask);
}

export function submitBid(db: DB, p: Principal, taskId: string, body: Record<string, unknown>) {
  requireScope(p, "bid:write");
  const providerId = str(body, "provider_id", { max: 64 });
  if (!actsForProvider(db, p, providerId)) throw forbidden("you do not act for that provider");
  const amount = int(body, "amount_cents", { min: 1, max: 100_000_000 });
  const eta = int(body, "eta_days", { min: 1, max: 365 });
  const message = str(body, "message", { max: 2000, optional: true });
  return db.transaction(() => {
    const task = db.query("SELECT buyer_user_id, status, provider_kind FROM tasks WHERE id = ?").get(taskId) as
      | { buyer_user_id: string; status: string; provider_kind: string | null }
      | null;
    if (!task) throw notFound("task not found");
    if (task.status !== "OPEN") throw conflict("task is not open for bids", "INVALID_STATE");
    const prov = db.query("SELECT operator_user_id, kind FROM providers WHERE id = ?").get(providerId) as { operator_user_id: string; kind: string };
    if (prov.operator_user_id === task.buyer_user_id) throw forbidden("a buyer cannot bid on their own task");
    if (task.provider_kind && task.provider_kind !== prov.kind) throw invalid(`task requires a ${task.provider_kind} provider`);
    if (db.query("SELECT 1 FROM bids WHERE task_id = ? AND provider_id = ?").get(taskId, providerId)) throw conflict("this provider already bid on the task", "DUPLICATE_BID");
    const id = newId("bid");
    db.query("INSERT INTO bids (id, task_id, provider_id, amount_cents, eta_days, message, status, created_at) VALUES (?,?,?,?,?,?,'SUBMITTED',?)").run(
      id,
      taskId,
      providerId,
      amount,
      eta,
      message,
      nowIso(),
    );
    appendEvent(db, { actor: p.userId, type: "bid.submitted", entity: "task", entityId: taskId, data: { bid_id: id, provider_id: providerId, amount_cents: amount, via_agent: !!p.agentProviderId } });
    return db.query("SELECT * FROM bids WHERE id = ?").get(id);
  }).immediate();
}

/** The buyer sees every bid; a provider sees only its own. */
export function listBids(db: DB, p: Principal, taskId: string) {
  requireScope(p, "market:read");
  const task = db.query("SELECT buyer_user_id FROM tasks WHERE id = ?").get(taskId) as { buyer_user_id: string } | null;
  if (!task) throw notFound("task not found");
  const sql = `SELECT b.*, pr.kind AS provider_kind, pr.display_name AS provider_name FROM bids b JOIN providers pr ON pr.id = b.provider_id WHERE b.task_id = ?`;
  if (task.buyer_user_id === p.userId && !p.agentProviderId) return db.query(sql + " ORDER BY b.created_at").all(taskId);
  if (p.agentProviderId) return db.query(sql + " AND b.provider_id = ?").all(taskId, p.agentProviderId);
  if (p.kind === "delegate") return [];
  return db.query(sql + " AND pr.operator_user_id = ?").all(taskId, p.userId);
}

/**
 * Buyer selects one bid. The OPEN -> AWARDED transition is a conditional UPDATE inside an
 * IMMEDIATE transaction, so two concurrent awards cannot both succeed.
 */
export function awardBid(db: DB, p: Principal, taskId: string, body: Record<string, unknown>) {
  requireScope(p, "award:write");
  const bidId = str(body, "bid_id", { max: 64 });
  return db.transaction(() => {
    const task = db.query("SELECT * FROM tasks WHERE id = ?").get(taskId) as Record<string, string> | null;
    if (!task) throw notFound("task not found");
    if (task.buyer_user_id !== p.userId) throw forbidden("only the buyer can award this task");
    const bid = db.query("SELECT * FROM bids WHERE id = ? AND task_id = ?").get(bidId, taskId) as Record<string, string | number> | null;
    if (!bid || bid.status !== "SUBMITTED") throw conflict("bid is not selectable", "INVALID_STATE");
    const won = db.query("UPDATE tasks SET status = 'AWARDED' WHERE id = ? AND status = 'OPEN'").run(taskId);
    if (won.changes !== 1) throw conflict("task was already awarded or closed", "INVALID_STATE");
    db.query("UPDATE bids SET status = CASE WHEN id = ? THEN 'SELECTED' ELSE 'REJECTED' END WHERE task_id = ? AND status = 'SUBMITTED'").run(bidId, taskId);
    appendEvent(db, { actor: p.userId, type: "task.awarded", entity: "task", entityId: taskId, data: { bid_id: bidId } });
    return createContractFromAward(db, p.userId, task, bid);
  }).immediate();
}
