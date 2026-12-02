import { requireScope, type Principal } from "../core/auth";
import { appendEvent } from "../core/audit";
import type { DB } from "../core/db";
import { conflict, forbidden, invalid, newId, notFound, nowIso, oneOf, sha256Hex, str } from "../core/util";
import { getContract, partyRole, type Terms } from "./contracts";
import { runValidators } from "./validators";

export const MAX_DELIVERY_BYTES = 256 * 1024;

/**
 * Provider submits a deliverable against the ACTIVE version. The deliverable is stored as inert
 * text and bound to that version's terms hash. Validators run in-process on bytes only.
 *   DETERMINISTIC: the server's validator verdict is final (ACCEPT/REJECT by system:validator).
 *   HYBRID:        failed validators reject; passing ones leave it for the buyer's decision.
 *   HUMAN:         the buyer decides.
 */
export function submitDelivery(db: DB, p: Principal, contractId: string, body: Record<string, unknown>) {
  requireScope(p, "delivery:write");
  const content = typeof body.content === "string" ? body.content : null;
  if (content === null) throw invalid("content must be a string");
  const size = Buffer.byteLength(content, "utf8");
  if (size === 0 || size > MAX_DELIVERY_BYTES) throw invalid(`content must be 1..${MAX_DELIVERY_BYTES} bytes`);
  const filename = str(body, "filename", { max: 120, optional: true }) || "deliverable.txt";
  if (/[\/\\\0]/.test(filename)) throw invalid("filename must not contain path separators");
  const note = str(body, "note", { max: 2000, optional: true });

  return db.transaction(() => {
    const c = db.query("SELECT * FROM contracts WHERE id = ?").get(contractId) as Record<string, unknown> | null;
    const role = c && partyRole(db, p, c);
    if (!c || !role) throw notFound("contract not found");
    if (role !== "PROVIDER") throw forbidden("only the provider delivers");
    if (c.status !== "ACTIVE" || c.active_version == null) throw conflict("contract is not active (both parties must sign first)", "INVALID_STATE");
    if (!["NOT_STARTED", "REJECTED"].includes(String(c.work_status))) throw conflict(`work is ${c.work_status}`, "INVALID_STATE");
    const v = db.query("SELECT terms, terms_hash FROM contract_versions WHERE contract_id = ? AND version = ?").get(contractId, c.active_version as number) as {
      terms: string;
      terms_hash: string;
    };
    const terms = JSON.parse(v.terms) as Terms;
    const report = terms.acceptance.mode === "HUMAN" ? null : runValidators(content, terms.acceptance.validators);
    const id = newId("dlv");
    const now = nowIso();
    const hash = sha256Hex(content);
    db.query(
      `INSERT INTO deliveries (id, contract_id, contract_version, terms_hash, submitted_by, via_token_id, filename, content, content_sha256, size_bytes, note, validation_report, status, created_at)
       VALUES (?,?,?,?,?,?,?,?,?,?,?,?,'PENDING_REVIEW',?)`,
    ).run(id, contractId, c.active_version as number, v.terms_hash, p.userId, p.tokenId, filename, content, hash, size, note, report ? JSON.stringify(report) : null, now);
    db.query("UPDATE contracts SET work_status = 'DELIVERED', updated_at = ? WHERE id = ?").run(now, contractId);
    appendEvent(db, {
      actor: p.userId,
      type: "delivery.submitted",
      entity: "contract",
      entityId: contractId,
      data: { delivery_id: id, version: c.active_version, terms_hash: v.terms_hash, content_sha256: hash, size_bytes: size, via_agent: !!p.agentProviderId, validators_passed: report?.passed ?? null },
    });
    if (report && (terms.acceptance.mode === "DETERMINISTIC" || !report.passed)) {
      recordDecision(db, "system:validator", contractId, id, v.terms_hash, report.passed ? "ACCEPT" : "REJECT", report.passed ? "all contract validators passed" : "contract validators failed");
    }
    return { delivery_id: id, content_sha256: hash, validation_report: report, contract: getContract(db, p, contractId) };
  }).immediate();
}

function recordDecision(db: DB, actor: string, contractId: string, deliveryId: string, termsHash: string, decision: "ACCEPT" | "REJECT", reason: string) {
  const now = nowIso();
  db.query("INSERT INTO acceptance_decisions (id, delivery_id, decided_by, decision, reason, terms_hash, created_at) VALUES (?,?,?,?,?,?,?)").run(
    newId("acd"),
    deliveryId,
    actor,
    decision,
    reason,
    termsHash,
    now,
  );
  const st = decision === "ACCEPT" ? "ACCEPTED" : "REJECTED";
  db.query("UPDATE deliveries SET status = ? WHERE id = ?").run(st, deliveryId);
  db.query("UPDATE contracts SET work_status = ?, updated_at = ? WHERE id = ?").run(st, now, contractId);
  appendEvent(db, { actor, type: `delivery.${st.toLowerCase()}`, entity: "contract", entityId: contractId, data: { delivery_id: deliveryId, terms_hash: termsHash, reason } });
}

/** Buyer's human decision on a pending deliverable, bound to the exact terms hash they reviewed. */
export function decideDelivery(db: DB, p: Principal, deliveryId: string, body: Record<string, unknown>) {
  requireScope(p, "acceptance:write");
  const decision = oneOf(body, "decision", ["ACCEPT", "REJECT"] as const);
  const reason = str(body, "reason", { max: 2000, optional: true });
  const termsHash = str(body, "terms_hash", { min: 64, max: 64 });
  return db.transaction(() => {
    const d = db.query("SELECT * FROM deliveries WHERE id = ?").get(deliveryId) as Record<string, unknown> | null;
    if (!d) throw notFound("delivery not found");
    const c = db.query("SELECT * FROM contracts WHERE id = ?").get(d.contract_id as string) as Record<string, unknown>;
    const role = partyRole(db, p, c);
    if (!role) throw notFound("delivery not found");
    if (role !== "BUYER") throw forbidden("only the buyer decides on a deliverable");
    if (d.status !== "PENDING_REVIEW") throw conflict(`delivery is ${d.status}`, "INVALID_STATE");
    if (termsHash !== d.terms_hash) throw conflict("terms_hash does not match the version this delivery was made under", "TERMS_MISMATCH");
    if (decision === "REJECT" && !reason) throw invalid("a rejection needs a reason");
    recordDecision(db, p.userId, String(c.id), deliveryId, termsHash, decision, reason);
    return getContract(db, p, String(c.id));
  }).immediate();
}

/** Parties can read the deliverable content; it is returned as data, flagged untrusted. */
export function getDeliveryContent(db: DB, p: Principal, deliveryId: string) {
  const d = db.query("SELECT * FROM deliveries WHERE id = ?").get(deliveryId) as Record<string, unknown> | null;
  if (!d) throw notFound("delivery not found");
  const c = db.query("SELECT * FROM contracts WHERE id = ?").get(d.contract_id as string) as Record<string, unknown>;
  if (!partyRole(db, p, c)) throw notFound("delivery not found");
  return { id: d.id, filename: d.filename, content_sha256: d.content_sha256, untrusted: true, content: d.content };
}
