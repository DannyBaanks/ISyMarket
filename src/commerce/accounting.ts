import { requireScope, type Principal } from "../core/auth";
import { appendEvent } from "../core/audit";
import type { DB } from "../core/db";
import { conflict, forbidden, invalid, newId, notFound, nowIso } from "../core/util";
import { actsForProvider } from "../market/catalog";

/*
 AccountingEngine — deterministic local operational ledger (NOT certified tax accounting / NOT CFDI/SAT).

 Rules:
 - All monetary amounts are integer minor units (MXN centavos); strict overflow & currency checks.
 - Explicit rounding (half-away-from-zero) only when applying basis-point rates.
 - Append-only double-entry ledger: sum(debits) === sum(credits) === amount_cents on every entry.
   Corrections are compensating REVERSAL entries; history is never mutated or deleted (enforced by SQLite triggers).
 - Strictly distinguishes: ordered revenue, confirmed collected cash (real pey), simulated collected cash
   (fixture), pending receivables, discounts, refunds, expenses, and known COGS.
 - Never estimates gross profit if any sold item has unknown cost (cost_cents IS NULL).
 - LLMs/agents can NEVER mutate the ledger directly: human authority or deterministic service hooks only.
*/

export const MAX_LEDGER_CENTS = 9_999_999_999; // ~99.99M MXN per entry; well inside Number.MAX_SAFE_INTEGER
export const OPERATIONAL_DISCLAIMER =
  "Libro operativo local (ISyMarket). No constituye contabilidad fiscal certificada ni emite CFDI/SAT.";

export type LedgerKind =
  | "ORDER_BOOKED"
  | "PAYMENT_CONFIRMED"
  | "PAYMENT_SIMULATED"
  | "COGS"
  | "EXPENSE"
  | "DISCOUNT"
  | "REFUND"
  | "INVENTORY_ADJUSTMENT"
  | "REVERSAL";

export interface LedgerLineInput {
  account: string;
  debit_cents?: number;
  credit_cents?: number;
}

export function assertSafeCents(v: unknown, field = "amount_cents"): number {
  if (typeof v !== "number" || !Number.isSafeInteger(v) || v <= 0 || v > MAX_LEDGER_CENTS) {
    throw invalid(`${field} must be a safe positive integer <= ${MAX_LEDGER_CENTS}`);
  }
  return v;
}

export function assertMxn(currency: unknown): "MXN" {
  const c = currency === undefined ? "MXN" : String(currency).toUpperCase();
  if (c !== "MXN") throw invalid("only MXN currency is supported");
  return "MXN";
}

/** Deterministic integer basis-point calculation (half-away-from-zero). */
export function applyBps(amountCents: number, bps: number): number {
  assertSafeCents(amountCents, "amount_cents");
  if (!Number.isInteger(bps) || bps < 0 || bps > 10000) throw invalid("bps must be an integer 0..10000");
  const num = amountCents * bps;
  if (!Number.isSafeInteger(num)) throw invalid("monetary overflow in bps calculation");
  return Math.floor((num + 5000) / 10000);
}

function loadOwnedSite(db: DB, p: Principal, siteId: string) {
  const s = db.query("SELECT id, provider_id, slug FROM sites WHERE id = ?").get(siteId) as
    | { id: string; provider_id: string; slug: string }
    | null;
  if (!s || !actsForProvider(db, p, s.provider_id)) throw notFound("site not found");
  return s;
}

/** Core balanced, idempotent, append-only entry writer. Must be called inside a transaction or standalone. */
export function postEntryInTx(
  db: DB,
  input: {
    siteId: string;
    providerId: string;
    idempotencyKey: string;
    kind: LedgerKind;
    amountCents: number;
    currency?: string;
    simulated?: boolean;
    refType: string;
    refId: string;
    reversesEntryId?: string | null;
    memo?: string;
    actor: string;
    occurredAt?: string;
    lines: LedgerLineInput[];
  },
) {
  assertMxn(input.currency);
  const amount = assertSafeCents(input.amountCents, "amount_cents");
  if (!input.idempotencyKey || input.idempotencyKey.length > 160) throw invalid("idempotencyKey required");
  if (input.lines.length < 2) throw invalid("ledger entry requires at least 2 balanced lines");

  const existing = db.query("SELECT * FROM ledger_entries WHERE idempotency_key = ?").get(input.idempotencyKey) as Record<string, any> | null;
  if (existing) {
    if (existing.site_id !== input.siteId) throw conflict("idempotency_key belongs to another tenant", "IDEMPOTENCY_CONFLICT");
    const lines = db.query("SELECT * FROM ledger_lines WHERE entry_id = ?").all(existing.id);
    return { entry: formatEntry(existing, lines), replayed: true };
  }

  let debits = 0;
  let credits = 0;
  for (const [i, ln] of input.lines.entries()) {
    const d = ln.debit_cents ?? 0;
    const c = ln.credit_cents ?? 0;
    if (!Number.isSafeInteger(d) || !Number.isSafeInteger(c) || d < 0 || c < 0) throw invalid(`line[${i}] amounts must be safe non-negative integers`);
    if (!((d > 0 && c === 0) || (c > 0 && d === 0))) throw invalid(`line[${i}] must have strictly one of debit_cents or credit_cents > 0`);
    debits += d;
    credits += c;
    if (!Number.isSafeInteger(debits) || !Number.isSafeInteger(credits)) throw invalid("ledger sum overflow");
  }
  if (debits !== credits) throw invalid(`unbalanced ledger entry: debits=${debits} != credits=${credits}`);
  if (debits !== amount) throw invalid(`ledger lines sum (${debits}) must equal amount_cents (${amount})`);

  const id = newId("led");
  const now = nowIso();
  const occurred = input.occurredAt ?? now;
  db.query(
    `INSERT INTO ledger_entries (id, site_id, provider_id, idempotency_key, kind, currency, amount_cents, simulated, ref_type, ref_id, reverses_entry_id, memo, actor, occurred_at, created_at)
     VALUES (?,?,?,?,?,'MXN',?,?,?,?,?,?,?,?,?)`,
  ).run(
    id,
    input.siteId,
    input.providerId,
    input.idempotencyKey,
    input.kind,
    amount,
    input.simulated ? 1 : 0,
    input.refType,
    input.refId,
    input.reversesEntryId ?? null,
    (input.memo ?? "").slice(0, 240),
    input.actor,
    occurred,
    now,
  );
  for (const ln of input.lines) {
    db.query("INSERT INTO ledger_lines (id, entry_id, account, debit_cents, credit_cents) VALUES (?,?,?,?,?)").run(
      newId("lln"),
      id,
      ln.account,
      ln.debit_cents ?? 0,
      ln.credit_cents ?? 0,
    );
  }
  appendEvent(db, {
    actor: input.actor,
    type: `ledger.${input.kind.toLowerCase()}`,
    entity: "ledger_entry",
    entityId: id,
    data: { site_id: input.siteId, amount_cents: amount, simulated: Boolean(input.simulated), ref_type: input.refType, ref_id: input.refId },
  });
  const saved = db.query("SELECT * FROM ledger_entries WHERE id = ?").get(id) as Record<string, any>;
  const lines = db.query("SELECT * FROM ledger_lines WHERE entry_id = ?").all(id);
  return { entry: formatEntry(saved, lines), replayed: false };
}

function formatEntry(e: Record<string, any>, lines: unknown[]): Record<string, any> {
  return { ...e, simulated: e.simulated === 1, lines };
}

/** Automatic hook: book an order's receivable & revenue when created. */
export function recordOrderBookedInTx(
  db: DB,
  siteId: string,
  providerId: string,
  orderId: string,
  totalCents: number,
  discountCents: number,
  actor: string,
) {
  postEntryInTx(db, {
    siteId,
    providerId,
    idempotencyKey: `order_booked:${orderId}`,
    kind: "ORDER_BOOKED",
    amountCents: totalCents,
    refType: "order",
    refId: orderId,
    memo: `Pedido ${orderId}`,
    actor,
    lines: [
      { account: "AR_CUSTOMER", debit_cents: totalCents },
      { account: "REVENUE_SALES", credit_cents: totalCents },
    ],
  });
  if (discountCents > 0) {
    postEntryInTx(db, {
      siteId,
      providerId,
      idempotencyKey: `order_discount:${orderId}`,
      kind: "DISCOUNT",
      amountCents: discountCents,
      refType: "order",
      refId: orderId,
      memo: `Descuento pedido ${orderId}`,
      actor,
      lines: [
        { account: "DISCOUNT_CONTRA", debit_cents: discountCents },
        { account: "REVENUE_SALES", credit_cents: discountCents },
      ],
    });
  }
}

/** Automatic hook: record COGS only for items with known unit cost. Never invents unknown costs. */
export function recordOrderCogsInTx(
  db: DB,
  siteId: string,
  providerId: string,
  orderId: string,
  itemsWithCost: Array<{ sku: string; qty: number; cost_cents: number | null }>,
  actor: string,
) {
  let knownCogs = 0;
  for (const it of itemsWithCost) {
    if (it.cost_cents !== null && it.cost_cents > 0) {
      knownCogs += it.cost_cents * it.qty;
    }
  }
  if (knownCogs <= 0) return null;
  return postEntryInTx(db, {
    siteId,
    providerId,
    idempotencyKey: `order_cogs:${orderId}`,
    kind: "COGS",
    amountCents: knownCogs,
    refType: "order",
    refId: orderId,
    memo: `Costo de ventas conocido ${orderId}`,
    actor,
    lines: [
      { account: "COGS_EXPENSE", debit_cents: knownCogs },
      { account: "INVENTORY_ASSET", credit_cents: knownCogs },
    ],
  });
}

/** Automatic hook: record payment settlement — strictly separates confirmed real cash vs simulated fixture cash. */
export function recordOrderPaymentInTx(
  db: DB,
  siteId: string,
  providerId: string,
  orderId: string,
  transactionId: string,
  amountCents: number,
  live: boolean,
  actor: string,
) {
  const kind: LedgerKind = live ? "PAYMENT_CONFIRMED" : "PAYMENT_SIMULATED";
  const cashAccount = live ? "CASH_CONFIRMED" : "CASH_SIMULATED";
  return postEntryInTx(db, {
    siteId,
    providerId,
    idempotencyKey: `order_payment:${transactionId}`,
    kind,
    amountCents,
    simulated: !live,
    refType: "order_payment",
    refId: orderId,
    memo: live ? `Cobro confirmado ${orderId}` : `Cobro simulado (fixture) ${orderId}`,
    actor,
    lines: [
      { account: cashAccount, debit_cents: amountCents },
      { account: "AR_CUSTOMER", credit_cents: amountCents },
    ],
  });
}

/** Compensating reversal when an OPEN order is cancelled. */
export function reverseOrderEntriesInTx(db: DB, siteId: string, providerId: string, orderId: string, actor: string) {
  const entries = db
    .query("SELECT * FROM ledger_entries WHERE site_id = ? AND ref_type = 'order' AND ref_id = ? AND kind IN ('ORDER_BOOKED','COGS','DISCOUNT')")
    .all(siteId, orderId) as Array<Record<string, any>>;
  for (const e of entries) {
    if (db.query("SELECT 1 FROM ledger_entries WHERE reverses_entry_id = ?").get(e.id)) continue;
    const origLines = db.query("SELECT account, debit_cents, credit_cents FROM ledger_lines WHERE entry_id = ?").all(e.id) as Array<{
      account: string;
      debit_cents: number;
      credit_cents: number;
    }>;
    postEntryInTx(db, {
      siteId,
      providerId,
      idempotencyKey: `reverse:${e.id}`,
      kind: "REVERSAL",
      amountCents: e.amount_cents,
      simulated: e.simulated === 1,
      refType: "order_cancel",
      refId: orderId,
      reversesEntryId: e.id,
      memo: `Reversa por cancelación ${orderId}`,
      actor,
      lines: origLines.map((l) => ({
        account: l.account,
        debit_cents: l.credit_cents,
        credit_cents: l.debit_cents,
      })),
    });
  }
}

/** Human-authorized operational expense entry (agents/LLMs cannot mutate ledger). */
export function recordExpense(
  db: DB,
  p: Principal,
  siteId: string,
  body: { amount_cents: number; memo: string; idempotency_key: string; occurred_at?: string; currency?: string },
) {
  if (p.kind !== "human") throw forbidden("only a human operator may record accounting entries");
  requireScope(p, "payment:write");
  assertMxn(body.currency);
  const amount = assertSafeCents(body.amount_cents, "amount_cents");
  const memo = typeof body.memo === "string" ? body.memo.trim().slice(0, 240) : "";
  if (!memo) throw invalid("memo is required");
  return db.transaction(() => {
    const site = loadOwnedSite(db, p, siteId);
    return postEntryInTx(db, {
      siteId,
      providerId: site.provider_id,
      idempotencyKey: body.idempotency_key,
      kind: "EXPENSE",
      amountCents: amount,
      refType: "expense",
      refId: body.idempotency_key,
      memo,
      actor: p.userId,
      occurredAt: body.occurred_at,
      lines: [
        { account: "OPERATING_EXPENSE", debit_cents: amount },
        { account: "CASH_OUTFLOW", credit_cents: amount },
      ],
    });
  }).immediate();
}

/** Human-authorized refund entry (does not move bank money; records operational refund & optional simulated flag). */
export function recordRefund(
  db: DB,
  p: Principal,
  siteId: string,
  body: { order_id: string; amount_cents: number; memo: string; idempotency_key: string; simulated?: boolean },
) {
  if (p.kind !== "human") throw forbidden("only a human operator may record refunds");
  requireScope(p, "payment:write");
  const amount = assertSafeCents(body.amount_cents, "amount_cents");
  return db.transaction(() => {
    const site = loadOwnedSite(db, p, siteId);
    const ord = db.query("SELECT id, total_cents, status FROM orders WHERE id = ? AND site_id = ?").get(body.order_id, siteId) as
      | { id: string; total_cents: number; status: string }
      | null;
    if (!ord) throw notFound("order not found");
    if (amount > ord.total_cents) throw invalid("refund exceeds order total");
    const cashAcct = body.simulated ? "CASH_SIMULATED" : "CASH_CONFIRMED";
    return postEntryInTx(db, {
      siteId,
      providerId: site.provider_id,
      idempotencyKey: body.idempotency_key,
      kind: "REFUND",
      amountCents: amount,
      simulated: Boolean(body.simulated),
      refType: "order_refund",
      refId: ord.id,
      memo: (body.memo || `Devolución ${ord.id}`).slice(0, 240),
      actor: p.userId,
      lines: [
        { account: "REFUND_CONTRA", debit_cents: amount },
        { account: cashAcct, credit_cents: amount },
      ],
    });
  }).immediate();
}

/** Human-authorized compensating reversal for any ledger entry (never mutates/deletes history). */
export function reverseEntry(db: DB, p: Principal, siteId: string, entryId: string, body: { reason: string; idempotency_key: string }) {
  if (p.kind !== "human") throw forbidden("only a human operator may reverse ledger entries");
  requireScope(p, "payment:write");
  return db.transaction(() => {
    const site = loadOwnedSite(db, p, siteId);
    const orig = db.query("SELECT * FROM ledger_entries WHERE id = ? AND site_id = ?").get(entryId, siteId) as Record<string, any> | null;
    if (!orig) throw notFound("ledger entry not found");
    if (db.query("SELECT 1 FROM ledger_entries WHERE reverses_entry_id = ?").get(orig.id)) {
      throw conflict("entry was already reversed", "ALREADY_REVERSED");
    }
    const origLines = db.query("SELECT account, debit_cents, credit_cents FROM ledger_lines WHERE entry_id = ?").all(orig.id) as Array<{
      account: string;
      debit_cents: number;
      credit_cents: number;
    }>;
    return postEntryInTx(db, {
      siteId,
      providerId: site.provider_id,
      idempotencyKey: body.idempotency_key,
      kind: "REVERSAL",
      amountCents: orig.amount_cents,
      simulated: orig.simulated === 1,
      refType: "reversal",
      refId: orig.id,
      reversesEntryId: orig.id,
      memo: (body.reason || `Reversa ${orig.id}`).slice(0, 240),
      actor: p.userId,
      lines: origLines.map((l) => ({
        account: l.account,
        debit_cents: l.credit_cents,
        credit_cents: l.debit_cents,
      })),
    });
  }).immediate();
}

export function listLedgerEntries(
  db: DB,
  p: Principal,
  siteId: string,
  opts: { from?: string; to?: string; kind?: string; limit?: number; offset?: number } = {},
) {
  loadOwnedSite(db, p, siteId);
  const limit = Math.min(Math.max(1, opts.limit ?? 50), 200);
  const offset = Math.max(0, opts.offset ?? 0);
  const conds = ["site_id = ?"];
  const params: unknown[] = [siteId];
  if (opts.from) {
    conds.push("occurred_at >= ?");
    params.push(opts.from);
  }
  if (opts.to) {
    conds.push("occurred_at <= ?");
    params.push(opts.to);
  }
  if (opts.kind) {
    conds.push("kind = ?");
    params.push(opts.kind);
  }
  const where = conds.join(" AND ");
  const rows = db
    .query(`SELECT * FROM ledger_entries WHERE ${where} ORDER BY occurred_at DESC, id DESC LIMIT ? OFFSET ?`)
    .all(...(params as any[]), limit, offset) as Array<Record<string, any>>;
  const total = (db.query(`SELECT COUNT(*) AS n FROM ledger_entries WHERE ${where}`).get(...(params as any[])) as { n: number }).n;
  const entries = rows.map((e) => {
    const lines = db.query("SELECT id, account, debit_cents, credit_cents FROM ledger_lines WHERE entry_id = ?").all(e.id);
    return formatEntry(e, lines);
  });
  return { site_id: siteId, currency: "MXN", total, limit, offset, disclaimer: OPERATIONAL_DISCLAIMER, entries };
}

/** Operational summary report: strictly separates ordered, confirmed cash, simulated cash, receivables, expenses & known COGS. */
export function accountingSummary(db: DB, p: Principal, siteId: string, opts: { from?: string; to?: string } = {}) {
  loadOwnedSite(db, p, siteId);
  const conds = ["e.site_id = ?"];
  const params: unknown[] = [siteId];
  if (opts.from) {
    conds.push("e.occurred_at >= ?");
    params.push(opts.from);
  }
  if (opts.to) {
    conds.push("e.occurred_at <= ?");
    params.push(opts.to);
  }
  const where = conds.join(" AND ");
  const sums = db
    .query(
      `SELECT l.account, SUM(l.debit_cents) AS dr, SUM(l.credit_cents) AS cr
       FROM ledger_lines l JOIN ledger_entries e ON e.id = l.entry_id
       WHERE ${where} GROUP BY l.account`,
    )
    .all(...(params as any[])) as Array<{ account: string; dr: number; cr: number }>;
  const byAcct = new Map(sums.map((s) => [s.account, { dr: s.dr ?? 0, cr: s.cr ?? 0 }]));
  const netCredit = (a: string) => (byAcct.get(a)?.cr ?? 0) - (byAcct.get(a)?.dr ?? 0);
  const netDebit = (a: string) => (byAcct.get(a)?.dr ?? 0) - (byAcct.get(a)?.cr ?? 0);

  const orderedCents = netCredit("REVENUE_SALES");
  const collectedConfirmedCents = netDebit("CASH_CONFIRMED");
  const collectedSimulatedCents = netDebit("CASH_SIMULATED");
  const receivableCents = netDebit("AR_CUSTOMER");
  const discountsCents = netDebit("DISCOUNT_CONTRA");
  const refundsCents = netDebit("REFUND_CONTRA");
  const expensesCents = netDebit("OPERATING_EXPENSE");
  const knownCogsCents = netDebit("COGS_EXPENSE");

  // Determine whether all non-cancelled orders in range have complete cost coverage
  const orderConds = ["site_id = ?", "status != 'CANCELLED'"];
  const orderParams: unknown[] = [siteId];
  if (opts.from) {
    orderConds.push("created_at >= ?");
    orderParams.push(opts.from);
  }
  if (opts.to) {
    orderConds.push("created_at <= ?");
    orderParams.push(opts.to);
  }
  const orders = db.query(`SELECT id, items FROM orders WHERE ${orderConds.join(" AND ")}`).all(...(orderParams as any[])) as Array<{ id: string; items: string }>;
  const knownCostSkus = new Set(
    (db.query("SELECT sku FROM merchant_offers WHERE site_id = ? AND cost_cents IS NOT NULL").all(siteId) as Array<{ sku: string }>).map((r) => r.sku),
  );
  let ordersWithUnknownCost = 0;
  let ordersWithKnownCost = 0;
  for (const o of orders) {
    const items = JSON.parse(o.items) as Array<{ sku: string }>;
    const allKnown = items.length > 0 && items.every((it) => knownCostSkus.has(it.sku));
    if (allKnown) ordersWithKnownCost++;
    else ordersWithUnknownCost++;
  }
  const costCoverage =
    orders.length === 0 ? "NONE" : ordersWithUnknownCost === 0 ? "COMPLETE" : ordersWithKnownCost === 0 ? "UNKNOWN" : "PARTIAL";
  // NEVER invent/estimate gross profit if any sold item has unknown cost!
  const grossProfitCents = costCoverage === "COMPLETE" ? orderedCents - discountsCents - refundsCents - knownCogsCents : null;

  return {
    site_id: siteId,
    currency: "MXN",
    range: { from: opts.from ?? null, to: opts.to ?? null },
    metrics: {
      ordered_cents: orderedCents,
      collected_confirmed_cents: collectedConfirmedCents,
      collected_simulated_cents: collectedSimulatedCents,
      receivable_cents: receivableCents,
      discounts_cents: discountsCents,
      refunds_cents: refundsCents,
      expenses_cents: expensesCents,
      known_cogs_cents: knownCogsCents,
      gross_profit_cents: grossProfitCents,
    },
    cost_coverage: costCoverage,
    orders_with_unknown_cost: ordersWithUnknownCost,
    disclaimer: OPERATIONAL_DISCLAIMER,
  };
}

/** Reconcile orders & settlements against the operational ledger. */
export function reconcileSiteLedger(db: DB, p: Principal, siteId: string) {
  loadOwnedSite(db, p, siteId);
  const orders = db.query("SELECT id, total_cents, status FROM orders WHERE site_id = ?").all(siteId) as Array<{
    id: string;
    total_cents: number;
    status: string;
  }>;
  const unbookedOrders: string[] = [];
  const unsettledPaidOrders: string[] = [];
  let expectedAr = 0;
  for (const o of orders) {
    const hasBook = db.query("SELECT 1 FROM ledger_entries WHERE site_id = ? AND ref_type = 'order' AND ref_id = ? AND kind = 'ORDER_BOOKED'").get(siteId, o.id);
    if (!hasBook) unbookedOrders.push(o.id);
    if (o.status === "OPEN") expectedAr += o.total_cents;
    if (o.status === "PAID") {
      const hasPay = db
        .query("SELECT 1 FROM ledger_entries WHERE site_id = ? AND ref_type = 'order_payment' AND ref_id = ? AND kind IN ('PAYMENT_CONFIRMED','PAYMENT_SIMULATED')")
        .get(siteId, o.id);
      if (!hasPay) unsettledPaidOrders.push(o.id);
    }
  }
  const arRow = db
    .query(
      `SELECT COALESCE(SUM(l.debit_cents),0) - COALESCE(SUM(l.credit_cents),0) AS ar
       FROM ledger_lines l JOIN ledger_entries e ON e.id = l.entry_id
       WHERE e.site_id = ? AND l.account = 'AR_CUSTOMER'`,
    )
    .get(siteId) as { ar: number };
  const ledgerAr = arRow?.ar ?? 0;
  const arMismatchCents = ledgerAr - expectedAr;

  const unbalanced = db
    .query(
      `SELECT e.id FROM ledger_entries e
       JOIN ledger_lines l ON l.entry_id = e.id
       WHERE e.site_id = ?
       GROUP BY e.id HAVING SUM(l.debit_cents) != SUM(l.credit_cents)`,
    )
    .all(siteId) as Array<{ id: string }>;

  return {
    site_id: siteId,
    currency: "MXN",
    ok: unbookedOrders.length === 0 && unsettledPaidOrders.length === 0 && arMismatchCents === 0 && unbalanced.length === 0,
    unbooked_orders: unbookedOrders,
    unsettled_paid_orders: unsettledPaidOrders,
    expected_ar_cents: expectedAr,
    ledger_ar_cents: ledgerAr,
    ar_mismatch_cents: arMismatchCents,
    unbalanced_entries: unbalanced.map((u) => u.id),
    disclaimer: OPERATIONAL_DISCLAIMER,
  };
}

/** Escape CSV cell and neutralize spreadsheet formula injection (=, +, -, @, tab, CR). */
function csvCell(v: unknown): string {
  let s = v === null || v === undefined ? "" : String(v);
  if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;
  if (/[",\n\r]/.test(s)) s = `"${s.replaceAll('"', '""')}"`;
  return s;
}

/** Export tenant-scoped ledger entries as CSV. */
export function exportLedgerCsv(db: DB, p: Principal, siteId: string, opts: { from?: string; to?: string } = {}): string {
  const { entries } = listLedgerEntries(db, p, siteId, { ...opts, limit: 200, offset: 0 });
  const header = ["entry_id", "occurred_at", "kind", "simulated", "currency", "amount_cents", "ref_type", "ref_id", "actor", "memo", "account", "debit_cents", "credit_cents"];
  const lines = [header.join(",")];
  for (const e of entries) {
    for (const l of e.lines as Array<Record<string, any>>) {
      lines.push(
        [e.id, e.occurred_at, e.kind, e.simulated ? "SIMULATED" : "CONFIRMED", e.currency, e.amount_cents, e.ref_type, e.ref_id, e.actor, e.memo, l.account, l.debit_cents, l.credit_cents]
          .map(csvCell)
          .join(","),
      );
    }
  }
  return lines.join("\n") + "\n";
}
