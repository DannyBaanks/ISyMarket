import { requireScope, type Principal } from "../core/auth";
import { appendEvent, eventsFor } from "../core/audit";
import type { DB } from "../core/db";
import { canonical, conflict, forbidden, int, invalid, newId, notFound, nowIso, sha256Hex, str, strList } from "../core/util";
import { parseAcceptance } from "./validators";

/*
 Contract state machine (commercial):   PROPOSED --both sign v--> ACTIVE --(phase 2: paid)--> CLOSED
                                        PROPOSED|ACTIVE --cancel (no delivery yet)--> CANCELLED
                                        ACTIVE --dispute (phase 4)--> DISPUTED
 Work state machine:                    NOT_STARTED --deliver--> DELIVERED --accept--> ACCEPTED
                                                                 DELIVERED --reject--> REJECTED --deliver--> DELIVERED
 Payment state lives in its own table (phase 2). Delivery, acceptance and settlement are three
 different facts and are never inferred from one another.

 Terms are immutable once written (DB trigger). An amendment writes version N+1; it only becomes
 the active version once BOTH parties sign N+1 by its exact hash.
*/

export const TERMS_SCHEMA = "isymarket.contract/v1";

export interface Terms {
  schema: string;
  contract_id: string;
  version: number;
  previous_terms_hash: string | null;
  task_id: string;
  bid_id: string;
  parties: { buyer: { user_id: string }; provider: { provider_id: string; kind: string; operator_user_id: string } };
  beneficiary: { user_id: string; payout: string };
  amount: { value_cents: number; currency: "MXN" };
  scope: { title: string; description: string; constraints: string };
  deliverables: string[];
  deadline: string;
  acceptance: ReturnType<typeof parseAcceptance>;
  cancellation_policy: string;
  dispute_procedure: string;
  payment: { modality: string; escrow: string };
  permissions: { operational: string[]; note: string };
}

const CANCELLATION =
  "Either party may cancel while no deliverable has been submitted. After a delivery, cancellation goes through the dispute procedure.";
const DISPUTES =
  "Either party may open a dispute. An authorised human intermediary with no stake in the contract reviews these terms, the deliverables, validation reports and the audit log, and records a reasoned decision.";

export function hashTerms(t: Terms): string {
  return sha256Hex(canonical(t));
}

export function createContractFromAward(db: DB, actor: string, task: Record<string, string>, bid: Record<string, string | number>) {
  const prov = db.query("SELECT id, kind, operator_user_id FROM providers WHERE id = ?").get(bid.provider_id as string) as Record<string, string>;
  const id = newId("ctr");
  const terms: Terms = {
    schema: TERMS_SCHEMA,
    contract_id: id,
    version: 1,
    previous_terms_hash: null,
    task_id: task.id!,
    bid_id: String(bid.id),
    parties: { buyer: { user_id: task.buyer_user_id! }, provider: { provider_id: prov.id!, kind: prov.kind!, operator_user_id: prov.operator_user_id! } },
    beneficiary: { user_id: prov.operator_user_id!, payout: "PROVIDER_REGISTERED_ACCOUNT" },
    amount: { value_cents: Number(bid.amount_cents), currency: "MXN" },
    scope: { title: task.title!, description: task.description!, constraints: task.constraints ?? "" },
    deliverables: JSON.parse(task.deliverables!),
    deadline: task.deadline!,
    acceptance: JSON.parse(task.acceptance!),
    cancellation_policy: CANCELLATION,
    dispute_procedure: DISPUTES,
    payment: { modality: "DIRECT_CODI_TO_BENEFICIARY_AFTER_ACCEPTANCE", escrow: "NONE" },
    permissions: {
      operational: [],
      note: "Commercial acceptance grants no access to any machine. Execution authorisation is a separate, revocable grant by the provider's operator.",
    },
  };
  const now = nowIso();
  db.query(
    `INSERT INTO contracts (id, task_id, bid_id, buyer_user_id, provider_id, status, work_status, active_version, latest_version, created_at, updated_at)
     VALUES (?,?,?,?,?,'PROPOSED','NOT_STARTED',NULL,1,?,?)`,
  ).run(id, task.id!, String(bid.id), task.buyer_user_id!, prov.id!, now, now);
  insertVersion(db, terms, actor);
  appendEvent(db, { actor, type: "contract.proposed", entity: "contract", entityId: id, data: { version: 1, terms_hash: hashTerms(terms) } });
  return getContractUnchecked(db, id);
}

function insertVersion(db: DB, terms: Terms, actor: string) {
  db.query("INSERT INTO contract_versions (contract_id, version, terms, terms_hash, proposed_by, created_at) VALUES (?,?,?,?,?,?)").run(
    terms.contract_id,
    terms.version,
    canonical(terms),
    hashTerms(terms),
    actor,
    nowIso(),
  );
}

type Role = "BUYER" | "PROVIDER";

/** Which party is this principal? Agents act for the provider but never sign (enforced by scope). */
export function partyRole(db: DB, p: Principal, c: Record<string, unknown>): Role | null {
  if (!p.agentProviderId && c.buyer_user_id === p.userId) return "BUYER";
  if (p.agentProviderId) return p.agentProviderId === c.provider_id ? "PROVIDER" : null;
  const op = db.query("SELECT operator_user_id FROM providers WHERE id = ?").get(c.provider_id as string) as { operator_user_id: string };
  return op.operator_user_id === p.userId ? "PROVIDER" : null;
}

function getContractUnchecked(db: DB, id: string) {
  const c = db.query("SELECT * FROM contracts WHERE id = ?").get(id) as Record<string, unknown> | null;
  if (!c) throw notFound("contract not found");
  const versions = (db.query("SELECT version, terms, terms_hash, proposed_by, created_at FROM contract_versions WHERE contract_id = ? ORDER BY version").all(id) as Array<
    Record<string, unknown>
  >).map((v) => ({ ...v, terms: JSON.parse(String(v.terms)) }));
  const signatures = db.query("SELECT version, role, user_id, terms_hash, signed_at FROM contract_signatures WHERE contract_id = ? ORDER BY version, role").all(id);
  const deliveries = db
    .query("SELECT id, contract_version, terms_hash, filename, content_sha256, size_bytes, note, validation_report, status, created_at FROM deliveries WHERE contract_id = ? ORDER BY created_at")
    .all(id)
    .map((d) => {
      const r = d as Record<string, unknown>;
      return { ...r, validation_report: r.validation_report ? JSON.parse(String(r.validation_report)) : null };
    });
  return { ...c, versions, signatures, deliveries };
}

/** Contracts are visible only to their two parties. */
export function getContract(db: DB, p: Principal, id: string) {
  const c = db.query("SELECT * FROM contracts WHERE id = ?").get(id) as Record<string, unknown> | null;
  if (!c || !partyRole(db, p, c)) throw notFound("contract not found"); // 404, not 403: do not leak existence
  return { ...getContractUnchecked(db, id), your_role: partyRole(db, p, c), events: eventsFor(db, "contract", id) };
}

export function listMyContracts(db: DB, p: Principal) {
  if (p.agentProviderId) return db.query("SELECT * FROM contracts WHERE provider_id = ? ORDER BY updated_at DESC").all(p.agentProviderId);
  return db
    .query(
      `SELECT c.* FROM contracts c JOIN providers pr ON pr.id = c.provider_id
       WHERE c.buyer_user_id = ? OR pr.operator_user_id = ? ORDER BY c.updated_at DESC`,
    )
    .all(p.userId, p.userId);
}

/** Sign one exact version by its hash. The version becomes active when both roles have signed it. */
export function signContract(db: DB, p: Principal, id: string, body: Record<string, unknown>) {
  requireScope(p, "contract:sign");
  const version = int(body, "version", { min: 1 });
  const termsHash = str(body, "terms_hash", { min: 64, max: 64 });
  return db.transaction(() => {
    const c = db.query("SELECT * FROM contracts WHERE id = ?").get(id) as Record<string, unknown> | null;
    const role = c && partyRole(db, p, c);
    if (!c || !role) throw notFound("contract not found");
    if (c.status === "CANCELLED" || c.status === "CLOSED") throw conflict(`contract is ${c.status}`, "INVALID_STATE");
    if (version !== c.latest_version) throw conflict(`only the latest version (${c.latest_version}) can be signed`, "STALE_VERSION");
    const v = db.query("SELECT terms_hash FROM contract_versions WHERE contract_id = ? AND version = ?").get(id, version) as { terms_hash: string };
    if (v.terms_hash !== termsHash) throw conflict("terms_hash does not match the stored terms of that version", "TERMS_MISMATCH");
    if (db.query("SELECT 1 FROM contract_signatures WHERE contract_id = ? AND version = ? AND role = ?").get(id, version, role)) {
      throw conflict(`${role} already signed version ${version}`, "ALREADY_SIGNED");
    }
    db.query("INSERT INTO contract_signatures (contract_id, version, role, user_id, terms_hash, signed_at) VALUES (?,?,?,?,?,?)").run(
      id,
      version,
      role,
      p.userId,
      termsHash,
      nowIso(),
    );
    appendEvent(db, { actor: p.userId, type: "contract.signed", entity: "contract", entityId: id, data: { version, role, terms_hash: termsHash } });
    const n = db.query("SELECT COUNT(*) AS n FROM contract_signatures WHERE contract_id = ? AND version = ?").get(id, version) as { n: number };
    if (n.n === 2) {
      db.query("UPDATE contracts SET active_version = ?, status = CASE WHEN status = 'PROPOSED' THEN 'ACTIVE' ELSE status END, updated_at = ? WHERE id = ?").run(
        version,
        nowIso(),
        id,
      );
      appendEvent(db, { actor: "system", type: "contract.version_activated", entity: "contract", entityId: id, data: { version, terms_hash: termsHash } });
    }
    return getContract(db, p, id);
  }).immediate();
}

const AMENDABLE = ["amount_cents", "deadline", "deliverables", "acceptance", "description"] as const;

/** Propose version N+1. Nothing changes for the parties until both sign it. */
export function amendContract(db: DB, p: Principal, id: string, body: Record<string, unknown>) {
  requireScope(p, "contract:sign");
  const changes = (body.changes ?? {}) as Record<string, unknown>;
  const keys = Object.keys(changes);
  if (!keys.length) throw invalid("changes is empty");
  const bad = keys.filter((k) => !(AMENDABLE as readonly string[]).includes(k));
  if (bad.length) throw forbidden(`these terms cannot be amended: ${bad.join(", ")} (parties and beneficiary are fixed)`);
  return db.transaction(() => {
    const c = db.query("SELECT * FROM contracts WHERE id = ?").get(id) as Record<string, unknown> | null;
    if (!c || !partyRole(db, p, c)) throw notFound("contract not found");
    if (!["PROPOSED", "ACTIVE"].includes(String(c.status))) throw conflict(`contract is ${c.status}`, "INVALID_STATE");
    if (c.work_status === "ACCEPTED") throw conflict("work already accepted; amendments are closed", "INVALID_STATE");
    const latest = db.query("SELECT terms, terms_hash FROM contract_versions WHERE contract_id = ? AND version = ?").get(id, c.latest_version as number) as {
      terms: string;
      terms_hash: string;
    };
    const t = JSON.parse(latest.terms) as Terms;
    if ("amount_cents" in changes) t.amount.value_cents = int(changes, "amount_cents", { min: 1, max: 100_000_000 });
    if ("deadline" in changes) {
      const d = Date.parse(str(changes, "deadline", { max: 40 }));
      if (Number.isNaN(d)) throw invalid("deadline must be an ISO date");
      t.deadline = new Date(d).toISOString();
    }
    if ("deliverables" in changes) t.deliverables = strList(changes, "deliverables", { maxItems: 16, maxLen: 300 });
    if ("acceptance" in changes) t.acceptance = parseAcceptance(changes.acceptance);
    if ("description" in changes) t.scope.description = str(changes, "description", { max: 8000 });
    t.version = (c.latest_version as number) + 1;
    t.previous_terms_hash = latest.terms_hash;
    insertVersion(db, t, p.userId);
    db.query("UPDATE contracts SET latest_version = ?, updated_at = ? WHERE id = ?").run(t.version, nowIso(), id);
    appendEvent(db, { actor: p.userId, type: "contract.amendment_proposed", entity: "contract", entityId: id, data: { version: t.version, changed: keys, terms_hash: hashTerms(t) } });
    return getContract(db, p, id);
  }).immediate();
}

export function cancelContract(db: DB, p: Principal, id: string, body: Record<string, unknown>) {
  requireScope(p, "contract:sign");
  const reason = str(body, "reason", { max: 1000, optional: true });
  return db.transaction(() => {
    const c = db.query("SELECT * FROM contracts WHERE id = ?").get(id) as Record<string, unknown> | null;
    if (!c || !partyRole(db, p, c)) throw notFound("contract not found");
    if (!["PROPOSED", "ACTIVE"].includes(String(c.status))) throw conflict(`contract is ${c.status}`, "INVALID_STATE");
    if (c.work_status !== "NOT_STARTED") throw conflict("a deliverable exists: use the dispute procedure", "INVALID_STATE");
    db.query("UPDATE contracts SET status = 'CANCELLED', updated_at = ? WHERE id = ?").run(nowIso(), id);
    appendEvent(db, { actor: p.userId, type: "contract.cancelled", entity: "contract", entityId: id, data: { reason } });
    return getContract(db, p, id);
  }).immediate();
}
