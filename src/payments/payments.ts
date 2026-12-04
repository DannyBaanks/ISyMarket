import { requireScope, type Principal } from "../core/auth";
import { appendEvent } from "../core/audit";
import type { DB } from "../core/db";
import { canonical, conflict, forbidden, invalid, MarketError, newId, notFound, nowIso, oneOf, sha256Hex, str } from "../core/util";
import { actsForProvider } from "../market/catalog";
import { partyRole, type Terms } from "../market/contracts";
import { assertValidClabe } from "./clabe";
import { mxnToCents, PeyError, type PeyClient, type PeyTransaction } from "./pey_client";
import { verifyStandardWebhook, WebhookVerificationError } from "./standard_webhooks";
import { handleCommerceEvent } from "../commerce/orders";

/*
 Real-payment flow (docs/PAYMENTS.md, ADR-0002). Nobody's word confirms a payment: only a webhook
 with a valid Standard Webhooks signature, followed by pey's own GET /transaction answering PAID
 with the right amount, bound to our QR through GET /transaction/codi/qr/{IDC}.

 Payment request states:
   CREATING --pey 2xx--> REQUESTED --webhook, tx PENDING--> AWAITING_BANK --tx PAID--> CONFIRMED
   CREATING --pey 4xx/5xx-before-send--> FAILED          (a new request may be made)
   CREATING --timeout / 5xx on create--> UNKNOWN         (blocks a new QR until it expires)
   REQUESTED|UNKNOWN --expires_at passed, nothing paid--> EXPIRED
 CONFIRMED closes the contract when its work is ACCEPTED.

 Payout routes allowed by pey's API terms (terminos-api §3.3, §5.2(d), §5.4):
   OWN_ACCOUNT   the beneficiary IS the holder of the pey account behind the API key.
   PLATFORM_5_4  only with pey's written authorisation (flag) AND the provider's own validated,
                 ACTIVE account. Anything else is refused: no concentrator account, no custody.
*/

export type PaymentsMode = "off" | "fixture" | "live";

export interface PaymentsConfig {
  mode: PaymentsMode;
  client: PeyClient | null;
  webhookSecret: string;
  /** ISyMarket handle of the person who owns the pey account behind PEY_API_KEY. */
  accountOwnerHandle: string | null;
  /** Set only after pey/Koshi authorises the platform model in writing (terms §5.4). */
  platformAuthorized: boolean;
  qrExpirationS: number;
}

export const PAYMENTS_OFF: PaymentsConfig = { mode: "off", client: null, webhookSecret: "", accountOwnerHandle: null, platformAuthorized: false, qrExpirationS: 900 };

/** Real and fixture payment records never share a database: the first mode used is pinned. */
export function pinPaymentsMode(db: DB, mode: PaymentsMode) {
  if (mode === "off") return;
  const row = db.query("SELECT value FROM settings WHERE key = 'payments_mode'").get() as { value: string } | null;
  if (!row) db.query("INSERT INTO settings (key, value) VALUES ('payments_mode', ?)").run(mode);
  else if (row.value !== mode) {
    throw new Error(`this database holds ${row.value} payment records; refusing to run in ${mode} mode (use a separate database)`);
  }
}

function requireEnabled(cfg: PaymentsConfig): PeyClient {
  if (cfg.mode === "off" || !cfg.client) throw new MarketError(503, "PAYMENTS_DISABLED", "payments are not configured on this server");
  if ((cfg.mode === "live") !== cfg.client.live) throw new Error("payments mode and client disagree");
  return cfg.client;
}

function loadContractForPayment(db: DB, contractId: string) {
  const c = db.query("SELECT * FROM contracts WHERE id = ?").get(contractId) as Record<string, unknown> | null;
  if (!c) throw notFound("contract not found");
  return c;
}

function payoutRoute(db: DB, cfg: PaymentsConfig, terms: Terms): { route: "OWN_ACCOUNT" | "PLATFORM_5_4"; bankAccountId?: string } {
  const owner = cfg.accountOwnerHandle
    ? (db.query("SELECT id FROM users WHERE handle = ?").get(cfg.accountOwnerHandle.toLowerCase()) as { id: string } | null)
    : null;
  if (owner && owner.id === terms.beneficiary.user_id) return { route: "OWN_ACCOUNT" };
  if (cfg.platformAuthorized) {
    const acct = db.query("SELECT pey_bank_account_id, codi_status, owner_verified FROM payout_accounts WHERE provider_id = ?").get(terms.parties.provider.provider_id) as
      | { pey_bank_account_id: string; codi_status: string; owner_verified: number }
      | null;
    if (acct && acct.codi_status === "ACTIVE" && acct.owner_verified === 1) return { route: "PLATFORM_5_4", bankAccountId: acct.pey_bank_account_id };
    throw conflict("the provider has no ACTIVE, owner-verified pey account of their own", "PAYOUT_NOT_ELIGIBLE");
  }
  throw conflict(
    "pey's API terms (§3.3) forbid charging in favour of third-party accounts without written authorisation; only the pey account holder can receive CoDi payments on this server",
    "PAYOUT_NOT_ELIGIBLE",
  );
}

function expireStale(db: DB, contractId: string) {
  const now = nowIso();
  const stale = db
    .query(
      `SELECT id FROM payment_requests WHERE contract_id = ? AND status IN ('REQUESTED','UNKNOWN','CREATING') AND expires_at < ?
       AND NOT EXISTS (SELECT 1 FROM payment_transactions t WHERE t.payment_request_id = payment_requests.id)`,
    )
    .all(contractId, now) as Array<{ id: string }>;
  for (const s of stale) {
    db.query("UPDATE payment_requests SET status = 'EXPIRED', updated_at = ? WHERE id = ?").run(now, s.id);
    appendEvent(db, { actor: "system", type: "payment.expired", entity: "contract", entityId: contractId, data: { payment_request_id: s.id } });
  }
}

/** Buyer asks to pay an ACCEPTED contract. Returns the existing open request instead of making a second QR. */
export async function requestPayment(db: DB, cfg: PaymentsConfig, p: Principal, contractId: string, body: Record<string, unknown>) {
  requireScope(p, "payment:write");
  const client = requireEnabled(cfg);
  const method = oneOf(body, "method", ["QR", "PN"] as const, "QR");
  const phone = method === "PN" ? str(body, "phone_number", { min: 10, max: 10 }) : "";
  if (method === "PN" && !/^[0-9]{10}$/.test(phone)) throw invalid("phone_number must be 10 digits");

  const created = db.transaction(() => {
    const c = loadContractForPayment(db, contractId);
    const role = partyRole(db, p, c);
    if (!role) throw notFound("contract not found");
    if (role !== "BUYER") throw forbidden("only the buyer pays");
    if (c.status !== "ACTIVE") throw conflict(`contract is ${c.status}`, "INVALID_STATE");
    if (c.work_status !== "ACCEPTED") throw conflict("payment opens only after the deliverable is accepted", "INVALID_STATE");
    expireStale(db, contractId);
    const open = db
      .query("SELECT id, status FROM payment_requests WHERE contract_id = ? AND status IN ('CREATING','REQUESTED','AWAITING_BANK','UNKNOWN','CONFIRMED')")
      .get(contractId) as { id: string; status: string } | null;
    if (open?.status === "CONFIRMED") throw conflict("this contract is already paid", "ALREADY_PAID");
    if (open) return { existing: open.id };
    const v = db.query("SELECT terms, terms_hash FROM contract_versions WHERE contract_id = ? AND version = ?").get(contractId, c.active_version as number) as {
      terms: string;
      terms_hash: string;
    };
    const terms = JSON.parse(v.terms) as Terms;
    const route = payoutRoute(db, cfg, terms);
    const id = newId("pay");
    const n = (db.query("SELECT COUNT(*) AS n FROM payment_requests").get() as { n: number }).n + 1;
    const numRef = String(n % 10_000_000);
    const now = nowIso();
    const expires = new Date(Date.now() + cfg.qrExpirationS * 1000).toISOString();
    db.query(
      `INSERT INTO payment_requests (id, contract_id, contract_version, terms_hash, amount_cents, method, payout_route, bank_account_id, num_ref, expires_at, status, live, requested_by, created_at, updated_at)
       VALUES (?,?,?,?,?,?,?,?,?,?,'CREATING',?,?,?,?)`,
    ).run(id, contractId, c.active_version as number, v.terms_hash, terms.amount.value_cents, method, route.route, route.bankAccountId ?? null, numRef, expires, client.live ? 1 : 0, p.userId, now, now);
    appendEvent(db, { actor: p.userId, type: "payment.requested", entity: "contract", entityId: contractId, data: { payment_request_id: id, amount_cents: terms.amount.value_cents, method, payout_route: route.route, live: client.live } });
    return { id, numRef, amount: terms.amount.value_cents, bankAccountId: route.bankAccountId, termsHash: v.terms_hash, version: c.active_version as number };
  }).immediate();

  if ("existing" in created) return getPayment(db, p, created.existing!);

  const metadata = { payment_request_id: created.id, contract_id: contractId, contract_version: String(created.version), terms_hash: created.termsHash };
  const concept = `ISyMarket ${contractId.slice(-10)}`.slice(0, 40);
  try {
    if (method === "QR") {
      const r = await client.createQr({ amountCents: created.amount, concept, expirationS: cfg.qrExpirationS, numRef: created.numRef, bankAccountId: created.bankAccountId, metadata });
      db.query("UPDATE payment_requests SET status = 'REQUESTED', pey_qr_id = ?, qr_string = ?, qr_image = ?, updated_at = ? WHERE id = ? AND status = 'CREATING'").run(
        r.id,
        r.qrString,
        r.qrImage,
        nowIso(),
        created.id,
      );
    } else {
      const r = await client.createPushNotification({ amountCents: created.amount, concept, expirationS: Math.max(360, cfg.qrExpirationS), numRef: created.numRef, bankAccountId: created.bankAccountId, metadata, phoneNumber: phone });
      db.query("UPDATE payment_requests SET status = 'REQUESTED', pey_transaction_id = ?, updated_at = ? WHERE id = ? AND status = 'CREATING'").run(r.transactionId, nowIso(), created.id);
    }
  } catch (e) {
    const pe = e instanceof PeyError ? e : new PeyError("UNKNOWN_OUTCOME", null, null, String(e));
    const st = pe.kind === "UNKNOWN_OUTCOME" ? "UNKNOWN" : "FAILED";
    db.transaction(() => {
      db.query("UPDATE payment_requests SET status = ?, failure = ?, updated_at = ? WHERE id = ? AND status = 'CREATING'").run(st, `${pe.kind} ${pe.httpStatus ?? ""} ${pe.peyType ?? ""}`.trim(), nowIso(), created.id);
      appendEvent(db, { actor: "system", type: `payment.${st.toLowerCase()}`, entity: "contract", entityId: contractId, data: { payment_request_id: created.id, kind: pe.kind, http: pe.httpStatus, pey_type: pe.peyType } });
    }).immediate();
    if (st === "FAILED") throw new MarketError(502, "PEY_REJECTED", `pey refused the charge: ${pe.message}`);
  }
  return getPayment(db, p, created.id);
}

export function getPayment(db: DB, p: Principal, id: string) {
  const r = db.query("SELECT * FROM payment_requests WHERE id = ?").get(id) as Record<string, unknown> | null;
  if (!r) throw notFound("payment not found");
  const c = loadContractForPayment(db, String(r.contract_id));
  if (!partyRole(db, p, c)) throw notFound("payment not found");
  const txs = db.query("SELECT transaction_id, role, amount_cents, date_paid, verified_at FROM payment_transactions WHERE payment_request_id = ?").all(id);
  const anomalies = db.query("SELECT kind, detail, created_at FROM payment_anomalies WHERE payment_request_id = ?").all(id);
  return { ...r, live: r.live === 1, transactions: txs, anomalies };
}

export function listContractPayments(db: DB, p: Principal, contractId: string) {
  const c = loadContractForPayment(db, contractId);
  if (!partyRole(db, p, c)) throw notFound("contract not found");
  return db.query("SELECT id, status, method, amount_cents, live, expires_at, created_at FROM payment_requests WHERE contract_id = ? ORDER BY created_at").all(contractId);
}

function anomaly(db: DB, paymentRequestId: string | null, kind: string, detail: string) {
  db.query("INSERT INTO payment_anomalies (id, payment_request_id, kind, detail, created_at) VALUES (?,?,?,?,?)").run(newId("anm"), paymentRequestId, kind, detail, nowIso());
  appendEvent(db, { actor: "system", type: "payment.anomaly", entity: "payment", entityId: paymentRequestId ?? "unmatched", data: { kind, detail } });
}

type Outcome = "CONFIRMED" | "EXTRA" | "PENDING" | "REJECTED" | "ALREADY";

/**
 * Ask pey itself about one transaction and apply the result. This is the only code path that can
 * mark a payment CONFIRMED.
 */
async function verifyAndApply(db: DB, client: PeyClient, paymentRequestId: string, transactionId: string): Promise<Outcome> {
  const req = db.query("SELECT * FROM payment_requests WHERE id = ?").get(paymentRequestId) as Record<string, any>;
  const tx: PeyTransaction | null = await client.getTransaction(transactionId);
  let boundToOurQr = true;
  if (tx && req.method === "QR") {
    const list = await client.listQrTransactions(req.pey_qr_id);
    boundToOurQr = list.some((t) => t.id === transactionId);
  }
  return db.transaction((): Outcome => {
    const cur = db.query("SELECT * FROM payment_requests WHERE id = ?").get(paymentRequestId) as Record<string, any>;
    if (db.query("SELECT 1 FROM payment_transactions WHERE transaction_id = ?").get(transactionId)) return "ALREADY";
    if (!tx) {
      anomaly(db, paymentRequestId, "TRANSACTION_NOT_FOUND", `pey has no transaction ${transactionId} for this API key`);
      return "REJECTED";
    }
    if (tx.status !== "PAID") {
      if (["REQUESTED", "UNKNOWN"].includes(cur.status)) {
        db.query("UPDATE payment_requests SET status = 'AWAITING_BANK', updated_at = ? WHERE id = ?").run(nowIso(), paymentRequestId);
        appendEvent(db, { actor: "pey", type: "payment.awaiting_bank", entity: "contract", entityId: cur.contract_id, data: { payment_request_id: paymentRequestId, transaction_id: transactionId } });
      }
      return "PENDING";
    }
    const expectedType = cur.method === "QR" ? "API_CODI_QR" : "API_CODI_PN";
    const paidCents = mxnToCents(tx.amountBreakdown?.base ?? tx.amount);
    const problems: string[] = [];
    if (tx.paymentMethod && tx.paymentMethod !== "CODI") problems.push(`paymentMethod ${tx.paymentMethod}`);
    if (tx.payableType && tx.payableType !== expectedType) problems.push(`payableType ${tx.payableType}`);
    if (tx.currency && tx.currency !== "MXN") problems.push(`currency ${tx.currency}`);
    if (!boundToOurQr) problems.push("transaction is not listed under our QR");
    if (cur.method === "PN" && cur.pey_transaction_id !== transactionId) problems.push("transaction is not our push notification");
    if (problems.length) {
      anomaly(db, paymentRequestId, "TRANSACTION_MISMATCH", problems.join("; "));
      return "REJECTED";
    }
    const now = nowIso();
    const hasSettlement = db.query("SELECT 1 FROM payment_transactions WHERE payment_request_id = ? AND role = 'SETTLEMENT'").get(paymentRequestId);
    if (hasSettlement || paidCents !== cur.amount_cents) {
      // Extra payment on a multi-pay QR, or a wrong amount: recorded, visible, never treated as a balance.
      db.query("INSERT INTO payment_transactions (transaction_id, payment_request_id, role, amount_cents, date_paid, verified_at) VALUES (?,?,'EXTRA',?,?,?)").run(
        transactionId,
        paymentRequestId,
        paidCents,
        tx.datePaid ?? null,
        now,
      );
      anomaly(db, paymentRequestId, hasSettlement ? "EXTRA_PAYMENT" : "AMOUNT_MISMATCH", `transaction ${transactionId} paid ${paidCents} centavos; contract amount ${cur.amount_cents}`);
      return "EXTRA";
    }
    db.query("INSERT INTO payment_transactions (transaction_id, payment_request_id, role, amount_cents, date_paid, verified_at) VALUES (?,?,'SETTLEMENT',?,?,?)").run(
      transactionId,
      paymentRequestId,
      paidCents,
      tx.datePaid ?? null,
      now,
    );
    db.query("UPDATE payment_requests SET status = 'CONFIRMED', updated_at = ? WHERE id = ?").run(now, paymentRequestId);
    appendEvent(db, { actor: "pey", type: "payment.confirmed", entity: "contract", entityId: cur.contract_id, data: { payment_request_id: paymentRequestId, transaction_id: transactionId, amount_cents: paidCents, live: cur.live === 1 } });
    const closed = db.query("UPDATE contracts SET status = 'CLOSED', updated_at = ? WHERE id = ? AND status = 'ACTIVE' AND work_status = 'ACCEPTED'").run(now, cur.contract_id);
    if (closed.changes === 1) appendEvent(db, { actor: "system", type: "contract.closed", entity: "contract", entityId: cur.contract_id, data: { payment_request_id: paymentRequestId } });
    return "CONFIRMED";
  }).immediate();
}

function findRequestForEvent(db: DB, ev: Record<string, any>): string | null {
  const byQr = ev.type === "codi.qr.payment_received" && typeof ev.codiQrId === "string"
    ? (db.query("SELECT id FROM payment_requests WHERE pey_qr_id = ?").get(ev.codiQrId) as { id: string } | null)
    : null;
  if (byQr) return byQr.id;
  const byPn = ev.type === "codi.pn.payment_received" && typeof ev.transactionId === "string"
    ? (db.query("SELECT id FROM payment_requests WHERE pey_transaction_id = ?").get(ev.transactionId) as { id: string } | null)
    : null;
  if (byPn) return byPn.id;
  // A request whose create call timed out (UNKNOWN) can be adopted through our own metadata.
  const meta = ev.metadata?.externalMetadata ?? ev.metadata ?? {};
  const rid = typeof meta.payment_request_id === "string" ? meta.payment_request_id : null;
  if (!rid) return null;
  const r = db.query("SELECT id, status FROM payment_requests WHERE id = ?").get(rid) as { id: string; status: string } | null;
  if (r && r.status === "UNKNOWN") {
    if (ev.type === "codi.qr.payment_received") db.query("UPDATE payment_requests SET pey_qr_id = ? WHERE id = ? AND pey_qr_id IS NULL").run(ev.codiQrId, r.id);
    if (ev.type === "codi.pn.payment_received") db.query("UPDATE payment_requests SET pey_transaction_id = ? WHERE id = ? AND pey_transaction_id IS NULL").run(ev.transactionId, r.id);
    return r.id;
  }
  return null;
}

/** POST /v1/webhooks/pey. Raw body in, {status, body} out. */
export async function handlePeyWebhook(db: DB, cfg: PaymentsConfig, rawBody: string, headers: Headers): Promise<{ status: number; body: unknown }> {
  if (cfg.mode === "off" || !cfg.client || !cfg.webhookSecret) return { status: 503, body: { error: "payments disabled" } };
  let id: string;
  try {
    id = verifyStandardWebhook(cfg.webhookSecret, rawBody, {
      id: headers.get("webhook-id"),
      timestamp: headers.get("webhook-timestamp"),
      signature: headers.get("webhook-signature"),
    }).id;
  } catch (e) {
    if (e instanceof WebhookVerificationError) return { status: 401, body: { error: "invalid signature" } };
    throw e;
  }
  let ev: Record<string, any>;
  try {
    ev = JSON.parse(rawBody);
  } catch {
    return { status: 400, body: { error: "invalid JSON" } };
  }
  const type = typeof ev.type === "string" ? ev.type.slice(0, 80) : "unknown";
  const now = nowIso();
  const prior = db.query("SELECT status FROM webhook_receipts WHERE webhook_id = ?").get(id) as { status: string } | null;
  if (prior && (prior.status === "PROCESSED" || prior.status === "IGNORED")) return { status: 200, body: { ok: true, duplicate: true } };
  if (!prior) db.query("INSERT INTO webhook_receipts (webhook_id, type, body_sha256, status, received_at, updated_at) VALUES (?,?,?,'RECEIVED',?,?)").run(id, type, sha256Hex(rawBody), now, now);
  const mark = (status: string, detail: string) => db.query("UPDATE webhook_receipts SET status = ?, detail = ?, updated_at = ? WHERE webhook_id = ?").run(status, detail.slice(0, 500), nowIso(), id);

  if (type === "bank.account.updated") {
    const r = db.query("UPDATE payout_accounts SET codi_status = ?, updated_at = ? WHERE pey_bank_account_id = ?").run(String(ev.codiStatus ?? "ACTIVE"), now, String(ev.bankAccountId ?? ""));
    mark(r.changes ? "PROCESSED" : "IGNORED", r.changes ? "payout account updated" : "unknown bank account");
    return { status: 200, body: { ok: true } };
  }
  if (type !== "codi.qr.payment_received" && type !== "codi.pn.payment_received" && type !== "payment_link.status_updated") {
    mark("IGNORED", "event type not handled");
    return { status: 200, body: { ok: true, ignored: true } };
  }
  // Contracts never use payment links; QR / push events may belong to a contract or to a store order.
  const reqId = type === "payment_link.status_updated" ? null : db.transaction(() => findRequestForEvent(db, ev)).immediate();
  if (!reqId) {
    try {
      const shop = await handleCommerceEvent(db, cfg.client, ev);
      if (shop) {
        mark("PROCESSED", "order " + shop.outcomes.join(","));
        return { status: 200, body: { ok: true, outcome: shop.outcomes.length === 1 ? shop.outcomes[0] : shop.outcomes } };
      }
    } catch (e) {
      mark("FAILED", e instanceof Error ? e.message : String(e));
      return { status: 500, body: { error: "verification pending" } };
    }
    db.transaction(() => anomaly(db, null, "UNMATCHED_PAYMENT", `${type} ${String(ev.transactionId ?? ev.paymentLinkId ?? "")} matches no payment request`)).immediate();
    mark("PROCESSED", "unmatched");
    return { status: 200, body: { ok: true, matched: false } };
  }
  try {
    const outcome = await verifyAndApply(db, cfg.client, reqId, String(ev.transactionId ?? ""));
    mark("PROCESSED", outcome);
    return { status: 200, body: { ok: true, outcome } };
  } catch (e) {
    // pey could not be asked: leave the receipt retryable so a redelivery processes it.
    mark("FAILED", e instanceof Error ? e.message : String(e));
    return { status: 500, body: { error: "verification pending" } };
  }
}

/** Either party may ask the server to re-check pey (e.g. a lost webhook). Never trusts the caller. */
export async function refreshPayment(db: DB, cfg: PaymentsConfig, p: Principal, id: string) {
  const client = requireEnabled(cfg);
  const pay = getPayment(db, p, id) as Record<string, any>;
  if (pay.method === "PN" && pay.pey_transaction_id) await verifyAndApply(db, client, id, pay.pey_transaction_id);
  if (pay.method === "QR" && pay.pey_qr_id) {
    for (const t of await client.listQrTransactions(pay.pey_qr_id)) {
      if (t.status === "PAID") await verifyAndApply(db, client, id, t.id);
    }
  }
  db.transaction(() => expireStale(db, pay.contract_id)).immediate();
  return getPayment(db, p, id);
}

/** Deterministic receipt for a CONFIRMED payment; its hash can be recomputed by anyone holding it. */
export function paymentReceipt(db: DB, p: Principal, id: string) {
  const pay = getPayment(db, p, id) as Record<string, any>;
  if (pay.status !== "CONFIRMED") throw conflict("receipts exist only for confirmed payments", "INVALID_STATE");
  const t = db.query("SELECT * FROM payment_transactions WHERE payment_request_id = ? AND role = 'SETTLEMENT'").get(id) as Record<string, any>;
  const receipt = {
    schema: "isymarket.receipt/v1",
    live: pay.live,
    payment_request_id: id,
    contract_id: pay.contract_id,
    contract_version: pay.contract_version,
    terms_hash: pay.terms_hash,
    amount_cents: t.amount_cents,
    currency: "MXN",
    method: pay.method,
    payout_route: pay.payout_route,
    pey: { transaction_id: t.transaction_id, codi_qr_id: pay.pey_qr_id ?? null, date_paid: t.date_paid },
    verified_at: t.verified_at,
  };
  return { receipt, receipt_sha256: sha256Hex(canonical(receipt)) };
}

export function getProviderPayoutAccount(db: DB, p: Principal, providerId: string) {
  if (!actsForProvider(db, p, providerId)) throw notFound("provider not found");
  const row = db
    .query("SELECT provider_id, pey_bank_account_id, holder_name, clabe_last4, codi_status, owner_verified, updated_at FROM payout_accounts WHERE provider_id = ?")
    .get(providerId) as {
    provider_id: string;
    pey_bank_account_id: string;
    holder_name: string;
    clabe_last4: string;
    codi_status: string;
    owner_verified: number;
    updated_at: string;
  } | null;
  if (!row) {
    return {
      configured: false,
      provider_id: providerId,
      pey_bank_account_id: null,
      holder_name: null,
      clabe_last4: null,
      codi_status: null,
      owner_verified: false,
      updated_at: null,
    };
  }
  return {
    configured: true,
    provider_id: row.provider_id,
    pey_bank_account_id: row.pey_bank_account_id,
    holder_name: row.holder_name,
    clabe_last4: row.clabe_last4,
    codi_status: row.codi_status,
    owner_verified: row.owner_verified === 1,
    updated_at: row.updated_at,
  };
}

export async function upsertProviderPayoutAccount(
  db: DB,
  cfg: PaymentsConfig,
  p: Principal,
  providerId: string,
  body: Record<string, unknown>,
) {
  requireScope(p, "site:write");
  if (p.kind !== "human" || p.agentProviderId) {
    throw forbidden("only the human merchant operator can configure a payout account");
  }
  if (!actsForProvider(db, p, providerId)) throw notFound("provider not found");

  const rawClabe = typeof body.clabe === "string" ? body.clabe.trim() : "";
  const rawPeyId = typeof body.pey_bank_account_id === "string" ? body.pey_bank_account_id.trim() : "";
  if (!rawClabe && !rawPeyId) {
    throw invalid("Proporciona una CLABE de 18 dígitos o un ID de cuenta Pey.");
  }

  const clabeDigits = rawClabe ? assertValidClabe(rawClabe) : "";
  if (rawPeyId && !/^[A-Za-z0-9_-]{4,64}$/.test(rawPeyId)) {
    throw invalid("El ID de cuenta Pey debe tener entre 4 y 64 caracteres alfanuméricos, guiones o guion bajo.");
  }

  const prov = db.query("SELECT display_name FROM providers WHERE id = ?").get(providerId) as { display_name: string } | null;
  const rawHolder = typeof body.holder_name === "string" ? body.holder_name.replace(/[\u0000-\u001f\u007f]/g, "").trim().slice(0, 120) : "";
  const holderName = rawHolder || prov?.display_name || "Comercio";
  const entity = body.entity === "BUSINESS" ? "BUSINESS" : "PERSON";

  const existing = db
    .query("SELECT clabe_last4 FROM payout_accounts WHERE provider_id = ?")
    .get(providerId) as { clabe_last4: string } | null;
  const clabeLast4 = clabeDigits ? clabeDigits.slice(-4) : existing?.clabe_last4 || "••••";

  let peyBankAccountId = rawPeyId;
  let codiStatus: "PENDING" | "PROCESSING" | "ACTIVE" | "ERROR" = cfg.mode === "fixture" ? "ACTIVE" : "PENDING";
  let ownerVerified = cfg.mode === "fixture" ? 1 : 0;

  if (!peyBankAccountId) {
    if (cfg.mode === "live" && cfg.client) {
      try {
        const reg = await cfg.client.registerBankAccount({
          alias: holderName.slice(0, 80),
          name: holderName,
          clabe: clabeDigits,
          entity,
        });
        peyBankAccountId = reg.id;
        codiStatus = reg.codiStatus;
        ownerVerified = 0;
      } catch (e) {
        if (e instanceof PeyError) {
          throw new MarketError(e.kind === "REJECTED" ? 400 : 502, e.peyType || "PEY_REJECTED", e.message);
        }
        throw e;
      }
    } else if (cfg.mode === "fixture" && cfg.client) {
      const reg = await cfg.client.registerBankAccount({
        alias: holderName.slice(0, 80),
        name: holderName,
        clabe: clabeDigits,
        entity,
      });
      peyBankAccountId = reg.id;
      codiStatus = "ACTIVE";
      ownerVerified = 1;
    } else {
      peyBankAccountId = `off_${newId("ba")}`;
      codiStatus = "PENDING";
      ownerVerified = 0;
    }
  }

  const now = nowIso();
  db.transaction(() => {
    db.query(
      `INSERT INTO payout_accounts (provider_id, pey_bank_account_id, holder_name, clabe_last4, codi_status, owner_verified, updated_at)
       VALUES (?,?,?,?,?,?,?)
       ON CONFLICT(provider_id) DO UPDATE SET
         pey_bank_account_id = excluded.pey_bank_account_id,
         holder_name = excluded.holder_name,
         clabe_last4 = excluded.clabe_last4,
         codi_status = excluded.codi_status,
         owner_verified = excluded.owner_verified,
         updated_at = excluded.updated_at`,
    ).run(providerId, peyBankAccountId, holderName, clabeLast4, codiStatus, ownerVerified, now);
    appendEvent(db, {
      actor: p.userId,
      type: "provider.payout_account_updated",
      entity: "provider",
      entityId: providerId,
      data: { clabe_last4: clabeLast4, codi_status: codiStatus, live: cfg.mode === "live" },
    });
  }).immediate();

  return { ...getProviderPayoutAccount(db, p, providerId), live: cfg.mode === "live" };
}

export async function refreshProviderPayoutAccount(
  db: DB,
  cfg: PaymentsConfig,
  p: Principal,
  providerId: string,
) {
  requireScope(p, "site:write");
  if (!actsForProvider(db, p, providerId)) throw notFound("provider not found");
  const cur = db
    .query("SELECT pey_bank_account_id, codi_status, owner_verified FROM payout_accounts WHERE provider_id = ?")
    .get(providerId) as { pey_bank_account_id: string; codi_status: string; owner_verified: number } | null;
  if (!cur) throw notFound("payout account not configured");

  if (cfg.client && !cur.pey_bank_account_id.startsWith("off_")) {
    try {
      const remote = await cfg.client.getBankAccount(cur.pey_bank_account_id);
      if (remote) {
        const nextVerified = remote.codiStatus === "ACTIVE" ? 1 : cur.owner_verified;
        db.transaction(() => {
          db.query("UPDATE payout_accounts SET codi_status = ?, owner_verified = ?, updated_at = ? WHERE provider_id = ?").run(
            remote.codiStatus,
            nextVerified,
            nowIso(),
            providerId,
          );
          appendEvent(db, {
            actor: p.userId,
            type: "provider.payout_account_refreshed",
            entity: "provider",
            entityId: providerId,
            data: { codi_status: remote.codiStatus, owner_verified: nextVerified === 1 },
          });
        }).immediate();
      }
    } catch (e) {
      if (e instanceof PeyError) {
        throw new MarketError(e.kind === "UNAVAILABLE" ? 503 : 502, e.peyType || "PEY_LOOKUP_FAILED", e.message);
      }
      throw e;
    }
  }
  return { ...getProviderPayoutAccount(db, p, providerId), live: cfg.mode === "live" };
}
