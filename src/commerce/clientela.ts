import { requireScope, type Principal } from "../core/auth";
import { appendEvent } from "../core/audit";
import type { DB } from "../core/db";
import { invalid, newId, notFound, nowIso } from "../core/util";
import { actsForProvider } from "../market/catalog";

/*
  Mi clientela — la libreta del fiado de CADA comercio (compose mi-clientela-fiado-fidelizacion-v01, FASE 1).

  Una clienta existe dentro de UNA tienda; el comerciante es dueño de la relación y del dato, y el
  saldo SIEMPRE se deriva de los pedidos de esa tienda: un pedido OPEN con dueña es un fiado en su
  libreta. No es cuenta de plataforma, no es cartera, no es crédito ni interés: el fiado es un
  pedido con clienta y (opcional) palabra de fecha; los abonos cabalgan la maquinaria de cobros ya
  existente. Nunca se escribe un saldo: se lee.
*/

const LIMITS = { name: 80, contact: 60, note: 200 } as const;

/** Merchant-entered text is never trusted: strip control chars, collapse whitespace, cap length. */
function cleanField(value: unknown, max: number): string {
  if (value === undefined || value === null) return "";
  if (typeof value !== "string") throw invalid("expected text");
  const clean = value.replace(/[\x00-\x1f\x7f]/g, " ").replace(/\s+/g, " ").trim();
  if (clean.length > max) throw invalid(`máximo ${max} caracteres`);
  return clean;
}

/** Same tenant rule as orders: the caller must operate the provider that owns the store. */
function loadOwnedStore(db: DB, p: Principal, siteId: string) {
  const s = db.query("SELECT id, provider_id FROM sites WHERE id = ?").get(siteId) as { id: string; provider_id: string } | null;
  if (!s || !actsForProvider(db, p, s.provider_id)) throw notFound("site not found");
  return s;
}

/** The tab is derived, never stored: open orders of this customer in this store. */
function tabOf(db: DB, customerId: string) {
  const t = db
    .query("SELECT COUNT(*) n, COALESCE(SUM(total_cents - COALESCE(paid_cents,0)),0) out_cents, MIN(due_at) next_due FROM orders WHERE customer_id = ? AND status = 'OPEN'")
    .get(customerId) as { n: number; out_cents: number; next_due: string | null };
  return { open_orders: t.n, outstanding_cents: t.out_cents, next_due_at: t.next_due ?? null };
}

function customerRow(db: DB, id: string): Record<string, any> {
  const c = db.query("SELECT id, site_id, display_name, contact, note, created_at, updated_at FROM customer_accounts WHERE id = ?").get(id) as
    | Record<string, any>
    | null;
  if (!c) throw notFound("customer not found");
  return { ...c, ...tabOf(db, id) };
}

export function createCustomer(db: DB, p: Principal, siteId: string, body: Record<string, unknown>) {
  requireScope(p, "site:write");
  const displayName = cleanField(body.display_name, LIMITS.name);
  if (!displayName) throw invalid("display_name es obligatorio (nombre o apodo de la clienta)");
  const contact = cleanField(body.contact, LIMITS.contact);
  const note = cleanField(body.note, LIMITS.note);
  const id = newId("cus");
  const now = nowIso();
  return db
    .transaction(() => {
      loadOwnedStore(db, p, siteId);
      db.query(
        "INSERT INTO customer_accounts (id, site_id, display_name, contact, note, created_by, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?)",
      ).run(id, siteId, displayName, contact, note, p.userId, now, now);
      appendEvent(db, { actor: p.userId, type: "customer.created", entity: "customer_account", entityId: id, data: { site_id: siteId } });
      return customerRow(db, id);
    })
    .immediate();
}

export function listCustomers(db: DB, p: Principal, siteId: string) {
  loadOwnedStore(db, p, siteId);
  const customers = db
    .query("SELECT id FROM customer_accounts WHERE site_id = ? ORDER BY created_at DESC LIMIT 500")
    .all(siteId) as Array<{ id: string }>;
  return customers
    .map((c) => customerRow(db, c.id))
    .sort((a, b) => b.outstanding_cents - a.outstanding_cents || String(a.display_name).localeCompare(String(b.display_name)));
}

export function getCustomer(db: DB, p: Principal, siteId: string, customerId: string) {
  loadOwnedStore(db, p, siteId);
  // Cross-store ids answer the same 404 as nonexistent ones: existence is not leaked.
  const c = db.query("SELECT * FROM customer_accounts WHERE id = ? AND site_id = ?").get(customerId, siteId) as Record<string, any> | null;
  if (!c) throw notFound("customer not found");
  const orders = db
    .query("SELECT id, channel, concept, total_cents, paid_cents, status, due_at, created_at FROM orders WHERE customer_id = ? ORDER BY created_at DESC LIMIT 50")
    .all(customerId);
  return { ...customerRow(db, customerId), orders };
}
