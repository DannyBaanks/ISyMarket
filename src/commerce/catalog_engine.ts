import { requireScope, type Principal } from "../core/auth";
import { appendEvent } from "../core/audit";
import type { DB } from "../core/db";
import { canonical, conflict, invalid, MarketError, newId, notFound, nowIso } from "../core/util";
import { actsForProvider } from "../market/catalog";
import { safeImageUrl, siteText } from "./sitegen";

/*
 CatalogEngine — deterministic authority for global product identities vs per-merchant offers/SKUs,
 transactional inventory movements (anti-oversell), and idempotent CSV import with preview & exceptions.

 Rules:
 - SKU is scoped to (site_id, sku), never global.
 - GTIN is optional (artisanal products have no GTIN); when present, leading zeros are preserved and
   length (8/12/13/14) + GS1 mod-10 checksum are strictly validated. GTIN never identifies a merchant offer alone.
 - Tenant ownership is always validated on the server via actsForProvider(db, p, site.provider_id).
 - External/import sources never invent missing prices or silently overwrite existing merchant prices/stock
   unless explicitly requested by the merchant with an idempotent commit.
*/

const VALID_GTIN_LENGTHS = new Set([8, 12, 13, 14]);
export const MAX_OFFER_PRICE_CENTS = 10_000_000;
export const MAX_STOCK_QTY = 1_000_000;
export const MAX_CSV_ROWS = 1_000;

/** Validate a GS1 GTIN-8/12/13/14 preserving leading zeros. Returns null for empty/artisanal items. */
export function validateGtin(raw: unknown, field = "gtin"): string | null {
  if (raw === undefined || raw === null) return null;
  if (typeof raw !== "string") throw invalid(`${field} must be a string (to preserve leading zeros)`);
  const s = raw.trim().replace(/[\s-]+/g, "");
  if (!s) return null;
  if (!/^[0-9]+$/.test(s)) throw invalid(`${field} must contain digits only`);
  if (!VALID_GTIN_LENGTHS.has(s.length)) throw invalid(`${field} must be 8, 12, 13 or 14 digits`);
  // GS1 standard check digit: from right to left (excluding check digit), odd positions *3, even *1
  let sum = 0;
  const digits = s.slice(0, -1);
  for (let i = 0; i < digits.length; i++) {
    const d = digits.charCodeAt(digits.length - 1 - i) - 48;
    sum += d * (i % 2 === 0 ? 3 : 1);
  }
  const expected = (10 - (sum % 10)) % 10;
  const actual = s.charCodeAt(s.length - 1) - 48;
  if (expected !== actual) throw invalid(`${field} checksum is invalid`);
  return s;
}

function loadOwnedSite(db: DB, p: Principal, siteId: string) {
  requireScope(p, "site:read");
  const s = db.query("SELECT id, provider_id, slug, status FROM sites WHERE id = ?").get(siteId) as
    | { id: string; provider_id: string; slug: string; status: string }
    | null;
  if (!s || !actsForProvider(db, p, s.provider_id)) throw notFound("site not found");
  return s;
}

function cleanShort(v: unknown, field: string, max: number, min = 0): string {
  return siteText(v ?? "", field, max, min);
}

/** Upsert a global product identity (by GTIN when present, or creates a new artisanal/unbarcoded identity). */
export function upsertGlobalProduct(db: DB, p: Principal, body: Record<string, unknown>) {
  requireScope(p, "site:write");
  const gtin = validateGtin(body.gtin, "gtin");
  const name = cleanShort(body.name, "name", 120, 1);
  const brand = cleanShort(body.brand, "brand", 80, 0);
  const variant = cleanShort(body.variant, "variant", 80, 0);
  const contentUnit = cleanShort(body.content_unit, "content_unit", 20, 0);
  const packaging = cleanShort(body.packaging, "packaging", 40, 0);
  const region = cleanShort(body.region ?? "MX", "region", 10, 2).toUpperCase();
  const lang = cleanShort(body.lang ?? "es", "lang", 10, 2).toLowerCase();
  const category = cleanShort(body.category, "category", 60, 0);
  const status = body.status === "ARCHIVED" ? "ARCHIVED" : "ACTIVE";
  let contentValue: number | null = null;
  if (body.content_value !== undefined && body.content_value !== null && body.content_value !== "") {
    const n = Number(body.content_value);
    if (!Number.isFinite(n) || n <= 0 || n > 1_000_000) throw invalid("content_value must be a positive number");
    contentValue = n;
  }
  const aliases = Array.isArray(body.aliases)
    ? body.aliases.slice(0, 20).map((a, i) => cleanShort(a, `aliases[${i}]`, 80, 1))
    : [];

  return db.transaction(() => {
    const now = nowIso();
    if (gtin) {
      const existing = db.query("SELECT id FROM catalog_products WHERE gtin = ?").get(gtin) as { id: string } | null;
      if (existing) {
        db.query(
          `UPDATE catalog_products SET brand = ?, name = ?, variant = ?, content_value = ?, content_unit = ?, packaging = ?,
           region = ?, lang = ?, category = ?, status = ?, aliases = ?, updated_at = ? WHERE id = ?`,
        ).run(brand, name, variant, contentValue, contentUnit, packaging, region, lang, category, status, JSON.stringify(aliases), now, existing.id);
        appendEvent(db, { actor: p.userId, type: "catalog.product_updated", entity: "catalog_product", entityId: existing.id, data: { gtin } });
        return getGlobalProduct(db, existing.id);
      }
    }
    const id = newId("gpd");
    db.query(
      `INSERT INTO catalog_products (id, gtin, brand, name, variant, content_value, content_unit, packaging, region, lang, category, status, aliases, created_at, updated_at)
       VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
    ).run(id, gtin, brand, name, variant, contentValue, contentUnit, packaging, region, lang, category, status, JSON.stringify(aliases), now, now);
    appendEvent(db, { actor: p.userId, type: "catalog.product_created", entity: "catalog_product", entityId: id, data: { gtin } });
    return getGlobalProduct(db, id);
  }).immediate();
}

export function getGlobalProduct(db: DB, id: string) {
  const row = db.query("SELECT * FROM catalog_products WHERE id = ?").get(id) as Record<string, any> | null;
  if (!row) throw notFound("global product not found");
  return { ...row, aliases: JSON.parse(row.aliases || "[]") as string[] };
}

/** Sync available merchant_offers into site_products (draft) while preserving existing variants,
 *  shippable flags and photos: a CSV import never carries images, so an empty/NULL offer
 *  image_url must not erase the photo the merchant set in the editor. */
function syncSiteProductsFromOffers(db: DB, siteId: string, now: string) {
  const offers = db
    .query("SELECT sku, name, description, category, price_cents, image_url, available FROM merchant_offers WHERE site_id = ? ORDER BY created_at, sku")
    .all(siteId) as Array<{ sku: string; name: string; description: string; category: string; price_cents: number; image_url: string; available: number }>;
  for (const [pos, o] of offers.entries()) {
    db.query(
      `INSERT INTO site_products (id, site_id, sku, name, description, category, price_cents, image_url, variants, shippable, active, position, created_at, updated_at)
       VALUES (?,?,?,?,?,?,?,?,'[]',1,?,?,?,?)
       ON CONFLICT (site_id, sku) DO UPDATE SET name = excluded.name, description = excluded.description, category = excluded.category,
         price_cents = excluded.price_cents,
         image_url = CASE WHEN excluded.image_url IS NULL OR excluded.image_url = '' THEN site_products.image_url ELSE excluded.image_url END,
         active = excluded.active, position = excluded.position, updated_at = excluded.updated_at`,
    ).run(newId("prd"), siteId, o.sku, o.name, o.description, o.category, o.price_cents, o.image_url, o.available, pos, now, now);
  }
}

export interface OfferInput {
  sku: string;
  name: string;
  description?: string;
  category?: string;
  price_cents: number;
  currency?: string;
  tax_rate_bps?: number;
  cost_cents?: number | null;
  track_inventory?: boolean;
  stock_qty?: number;
  stock_unit?: string;
  available?: boolean;
  gtin?: string | null;
  global_product_id?: string | null;
  image_url?: string;
  brand?: string;
  variant?: string;
  content_value?: number | null;
  content_unit?: string;
  packaging?: string;
}

export function validateOfferInput(raw: Record<string, unknown>, prefix = ""): OfferInput {
  const f = (k: string) => (prefix ? `${prefix}.${k}` : k);
  const sku = typeof raw.sku === "string" ? raw.sku.trim() : "";
  if (!/^[A-Za-z0-9_-]{1,32}$/.test(sku)) throw invalid(`${f("sku")}: 1-32 of A-Z a-z 0-9 _ -`);
  const name = cleanShort(raw.name, f("name"), 80, 1);
  const description = cleanShort(raw.description ?? "", f("description"), 600, 0);
  const category = cleanShort(raw.category ?? "", f("category"), 40, 0);
  const price = raw.price_cents;
  if (typeof price !== "number" || !Number.isInteger(price) || price < 1 || price > MAX_OFFER_PRICE_CENTS) {
    throw invalid(`${f("price_cents")} must be an integer 1..${MAX_OFFER_PRICE_CENTS}`);
  }
  const currency = raw.currency === undefined ? "MXN" : String(raw.currency).toUpperCase();
  if (currency !== "MXN") throw invalid(`${f("currency")} must be MXN`);
  const taxRateBps = raw.tax_rate_bps === undefined ? 0 : raw.tax_rate_bps;
  if (typeof taxRateBps !== "number" || !Number.isInteger(taxRateBps) || taxRateBps < 0 || taxRateBps > 10000) {
    throw invalid(`${f("tax_rate_bps")} must be an integer 0..10000`);
  }
  let costCents: number | null = null;
  if (raw.cost_cents !== undefined && raw.cost_cents !== null && raw.cost_cents !== "") {
    if (typeof raw.cost_cents !== "number" || !Number.isInteger(raw.cost_cents) || raw.cost_cents < 0 || raw.cost_cents > MAX_OFFER_PRICE_CENTS) {
      throw invalid(`${f("cost_cents")} must be an integer 0..${MAX_OFFER_PRICE_CENTS} or null`);
    }
    costCents = raw.cost_cents;
  }
  const trackInventory = Boolean(raw.track_inventory);
  const stockQty = raw.stock_qty === undefined ? 0 : raw.stock_qty;
  if (typeof stockQty !== "number" || !Number.isInteger(stockQty) || stockQty < 0 || stockQty > MAX_STOCK_QTY) {
    throw invalid(`${f("stock_qty")} must be an integer 0..${MAX_STOCK_QTY}`);
  }
  const stockUnit = cleanShort(raw.stock_unit ?? "pza", f("stock_unit"), 16, 1);
  const available = raw.available === undefined ? true : Boolean(raw.available);
  const gtin = validateGtin(raw.gtin, f("gtin"));
  const imageUrl = safeImageUrl(raw.image_url, f("image_url"));
  const globalProductId = typeof raw.global_product_id === "string" && raw.global_product_id.trim() ? raw.global_product_id.trim() : null;
  return {
    sku,
    name,
    description,
    category,
    price_cents: price,
    currency,
    tax_rate_bps: taxRateBps,
    cost_cents: costCents,
    track_inventory: trackInventory,
    stock_qty: stockQty,
    stock_unit: stockUnit,
    available,
    gtin,
    global_product_id: globalProductId,
    image_url: imageUrl,
  };
}

/** Upsert a merchant offer (tenant-scoped SKU). Never trusts a client-supplied provider_id or offer id. */
export function upsertMerchantOffer(db: DB, p: Principal, siteId: string, body: Record<string, unknown>) {
  requireScope(p, "site:write");
  const v = validateOfferInput(body);
  return db.transaction(() => {
    const site = loadOwnedSite(db, p, siteId);
    const now = nowIso();
    let globalId = v.global_product_id ?? null;
    if (globalId) {
      const exists = db.query("SELECT id FROM catalog_products WHERE id = ?").get(globalId);
      if (!exists) throw invalid("global_product_id not found");
    } else if (v.gtin) {
      const byGtin = db.query("SELECT id FROM catalog_products WHERE gtin = ?").get(v.gtin) as { id: string } | null;
      if (byGtin) globalId = byGtin.id;
    }

    const existing = db.query("SELECT id, revision, stock_qty FROM merchant_offers WHERE site_id = ? AND sku = ?").get(siteId, v.sku) as
      | { id: string; revision: number; stock_qty: number }
      | null;

    let offerId: string;
    if (existing) {
      offerId = existing.id;
      db.query(
        `UPDATE merchant_offers SET global_product_id = ?, gtin = ?, name = ?, description = ?, category = ?,
         price_cents = ?, currency = ?, tax_rate_bps = ?, cost_cents = ?, track_inventory = ?, stock_unit = ?,
         available = ?, revision = revision + 1, image_url = ?, updated_at = ?
         WHERE id = ?`,
      ).run(
        globalId,
        v.gtin ?? null,
        v.name,
        v.description ?? "",
        v.category ?? "",
        v.price_cents,
        v.currency ?? "MXN",
        v.tax_rate_bps ?? 0,
        v.cost_cents ?? null,
        v.track_inventory ? 1 : 0,
        v.stock_unit ?? "pza",
        v.available ? 1 : 0,
        v.image_url ?? "",
        now,
        offerId,
      );
      if (body.stock_qty !== undefined && v.stock_qty !== existing.stock_qty) {
        const delta = (v.stock_qty ?? 0) - existing.stock_qty;
        db.query("UPDATE merchant_offers SET stock_qty = ? WHERE id = ?").run(v.stock_qty ?? 0, offerId);
        db.query(
          `INSERT INTO inventory_movements (id, site_id, offer_id, sku, delta, balance_after, reason, ref_type, ref_id, idempotency_key, actor, created_at)
           VALUES (?,?,?,?,?,?, 'ADJUSTMENT', 'offer_upsert', ?, ?, ?, ?)`,
        ).run(newId("inv"), siteId, offerId, v.sku, delta, v.stock_qty ?? 0, offerId, `upsert:${offerId}:rev${existing.revision + 1}`, p.userId, now);
      }
      appendEvent(db, { actor: p.userId, type: "catalog.offer_updated", entity: "merchant_offer", entityId: offerId, data: { site_id: siteId, sku: v.sku, revision: existing.revision + 1 } });
    } else {
      offerId = newId("ofr");
      db.query(
        `INSERT INTO merchant_offers (id, site_id, provider_id, sku, global_product_id, gtin, name, description, category,
          price_cents, currency, tax_rate_bps, cost_cents, track_inventory, stock_qty, stock_unit, available, revision, image_url, created_at, updated_at)
         VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,1,?,?,?)`,
      ).run(
        offerId,
        siteId,
        site.provider_id,
        v.sku,
        globalId,
        v.gtin ?? null,
        v.name,
        v.description ?? "",
        v.category ?? "",
        v.price_cents,
        v.currency ?? "MXN",
        v.tax_rate_bps ?? 0,
        v.cost_cents ?? null,
        v.track_inventory ? 1 : 0,
        v.stock_qty ?? 0,
        v.stock_unit ?? "pza",
        v.available ? 1 : 0,
        v.image_url ?? "",
        now,
        now,
      );
      if ((v.stock_qty ?? 0) > 0) {
        db.query(
          `INSERT INTO inventory_movements (id, site_id, offer_id, sku, delta, balance_after, reason, ref_type, ref_id, idempotency_key, actor, created_at)
           VALUES (?,?,?,?,?,?, 'INITIAL', 'offer_create', ?, ?, ?, ?)`,
        ).run(newId("inv"), siteId, offerId, v.sku, v.stock_qty ?? 0, v.stock_qty ?? 0, offerId, `init:${offerId}`, p.userId, now);
      }
      appendEvent(db, { actor: p.userId, type: "catalog.offer_created", entity: "merchant_offer", entityId: offerId, data: { site_id: siteId, sku: v.sku } });
    }
    syncSiteProductsFromOffers(db, siteId, now);
    return formatOffer(db.query("SELECT * FROM merchant_offers WHERE id = ?").get(offerId) as Record<string, any>);
  }).immediate();
}

function formatOffer(r: Record<string, any>): Record<string, any> & { track_inventory: boolean; available: boolean } {
  return {
    ...r,
    track_inventory: r.track_inventory === 1,
    available: r.available === 1,
  };
}

export function listMerchantOffers(db: DB, p: Principal, siteId: string, opts: { q?: string; limit?: number; offset?: number } = {}) {
  loadOwnedSite(db, p, siteId);
  const limit = Math.min(Math.max(1, opts.limit ?? 50), 200);
  const offset = Math.max(0, opts.offset ?? 0);
  const q = (opts.q ?? "").trim();
  const rows = q
    ? (db
        .query(
          `SELECT * FROM merchant_offers WHERE site_id = ? AND (sku LIKE ? OR name LIKE ? OR category LIKE ? OR gtin = ?)
           ORDER BY sku LIMIT ? OFFSET ?`,
        )
        .all(siteId, `%${q}%`, `%${q}%`, `%${q}%`, q, limit, offset) as Array<Record<string, any>>)
    : (db.query("SELECT * FROM merchant_offers WHERE site_id = ? ORDER BY sku LIMIT ? OFFSET ?").all(siteId, limit, offset) as Array<Record<string, any>>);
  const total = (db.query("SELECT COUNT(*) AS n FROM merchant_offers WHERE site_id = ?").get(siteId) as { n: number }).n;
  return { site_id: siteId, total, limit, offset, offers: rows.map(formatOffer) };
}

export function getMerchantOffer(db: DB, p: Principal, siteId: string, sku: string): Record<string, any> & { track_inventory: boolean; available: boolean; movements: unknown[] } {
  loadOwnedSite(db, p, siteId);
  const row = db.query("SELECT * FROM merchant_offers WHERE site_id = ? AND sku = ?").get(siteId, sku) as Record<string, any> | null;
  if (!row) throw notFound("offer not found");
  const movements = db.query("SELECT * FROM inventory_movements WHERE offer_id = ? ORDER BY created_at DESC, id DESC LIMIT 50").all(row.id);
  return { ...formatOffer(row), movements };
}

/** A bounded page of tracked offers at or below the merchant's chosen threshold. */
export function listLowStock(db: DB, p: Principal, siteId: string, threshold: number, limit: number, offset: number) {
  loadOwnedSite(db, p, siteId);
  if (!Number.isInteger(threshold) || threshold < 0 || threshold > MAX_STOCK_QTY) throw invalid("threshold must be a non-negative integer within stock limits");
  if (!Number.isInteger(limit) || limit < 1 || limit > 200 || !Number.isInteger(offset) || offset < 0) throw invalid("invalid pagination");
  const rows = db.query("SELECT * FROM merchant_offers WHERE site_id = ? AND track_inventory = 1 AND stock_qty <= ? ORDER BY stock_qty, sku LIMIT ? OFFSET ?")
    .all(siteId, threshold, limit, offset) as Array<Record<string, any>>;
  const total = (db.query("SELECT COUNT(*) AS n FROM merchant_offers WHERE site_id = ? AND track_inventory = 1 AND stock_qty <= ?").get(siteId, threshold) as { n: number }).n;
  return { site_id: siteId, threshold, total, limit, offset, offers: rows.map(formatOffer) };
}

/** A non-binding preview. Execution still requires a separate human-authorized operation. */
export function previewInventoryAdjustment(db: DB, p: Principal, siteId: string, sku: string, delta: number) {
  if (typeof sku !== "string" || !sku || !Number.isInteger(delta) || delta === 0 || Math.abs(delta) > MAX_STOCK_QTY) throw invalid("invalid sku or delta");
  const offer = getMerchantOffer(db, p, siteId, sku);
  if (!offer.track_inventory) throw conflict("inventory tracking is not enabled", "INVENTORY_NOT_TRACKED");
  const proposedStock = offer.stock_qty + delta;
  if (proposedStock < 0 || proposedStock > MAX_STOCK_QTY) throw invalid("proposed stock is outside the allowed range");
  return { schema: "isymarket.inventory-preview/v1", status: "SUGGESTION", site_id: siteId, sku: offer.sku, name: offer.name, stock_unit: offer.stock_unit, current_stock: offer.stock_qty, proposed_stock: proposedStock, delta, expected_revision: offer.revision, requires_human_approval: true, persisted: false, executed: false };
}

export type InventoryAdjustmentBody = { sku: string; delta: number; reason: "RESTOCK" | "ADJUSTMENT" | "REFUND"; ref_id?: string; idempotency_key: string; expected_revision?: number; expected_stock?: number };

/**
 * Transactional, idempotent inventory adjustment. Fails closed (409 OUT_OF_STOCK) if balance would go negative.
 * Only a human merchant adjusts stock directly: an agent token proposes (inventory_approval.ts) and a human approves.
 */
export function adjustInventory(db: DB, p: Principal, siteId: string, body: InventoryAdjustmentBody) {
  requireScope(p, "site:write");
  if (p.kind !== "human" || p.agentProviderId) throw new MarketError(403, "HUMAN_APPROVAL_REQUIRED", "agents propose inventory adjustments; a human merchant approves them");
  validateAdjustmentBody(body);
  return db.transaction(() => adjustInventoryInTx(db, p, siteId, body)).immediate();
}

function validateAdjustmentBody(body: InventoryAdjustmentBody) {
  if (!body.idempotency_key || typeof body.idempotency_key !== "string" || body.idempotency_key.length > 120) {
    throw invalid("idempotency_key is required (max 120 chars)");
  }
  if (!Number.isInteger(body.delta) || body.delta === 0 || Math.abs(body.delta) > MAX_STOCK_QTY) {
    throw invalid("delta must be a non-zero integer");
  }
  if (!["RESTOCK", "ADJUSTMENT", "REFUND"].includes(body.reason)) throw invalid("invalid reason");
  if (body.expected_revision !== undefined && (!Number.isInteger(body.expected_revision) || body.expected_revision < 1)) throw invalid("invalid expected_revision");
  if (body.expected_stock !== undefined && (!Number.isInteger(body.expected_stock) || body.expected_stock < 0 || body.expected_stock > MAX_STOCK_QTY)) throw invalid("invalid expected_stock");
}

/** Caller owns the surrounding IMMEDIATE transaction and has already authorized the principal. */
export function adjustInventoryInTx(db: DB, p: Principal, siteId: string, body: InventoryAdjustmentBody) {
  validateAdjustmentBody(body);
  {
    loadOwnedSite(db, p, siteId);
    const existing = db.query("SELECT * FROM inventory_movements WHERE idempotency_key = ? AND site_id = ?").get(body.idempotency_key, siteId) as Record<string, any> | null;
    if (existing) {
      if (existing.ref_type !== "manual" || existing.sku !== body.sku || existing.delta !== body.delta || existing.reason !== body.reason || (body.ref_id !== undefined && existing.ref_id !== body.ref_id) || (body.expected_stock !== undefined && existing.balance_after - existing.delta !== body.expected_stock)) {
        throw conflict("idempotency key belongs to a different adjustment", "IDEMPOTENCY_CONFLICT");
      }
      return { movement: existing, replayed: true };
    }

    const offer = db.query("SELECT id, sku, stock_qty, revision FROM merchant_offers WHERE site_id = ? AND sku = ?").get(siteId, body.sku) as
      | { id: string; sku: string; stock_qty: number; revision: number }
      | null;
    if (!offer) throw notFound("offer not found");
    if ((body.expected_revision !== undefined && offer.revision !== body.expected_revision) || (body.expected_stock !== undefined && offer.stock_qty !== body.expected_stock)) throw conflict("inventory changed since review", "INVENTORY_STALE");
    const next = offer.stock_qty + body.delta;
    if (next < 0) throw conflict(`insufficient stock for ${offer.sku} (available ${offer.stock_qty}, delta ${body.delta})`, "OUT_OF_STOCK");
    if (next > MAX_STOCK_QTY) throw invalid("stock exceeds ceiling");

    const now = nowIso();
    const mvId = newId("inv");
    db.query("UPDATE merchant_offers SET stock_qty = ?, track_inventory = 1, revision = revision + 1, updated_at = ? WHERE id = ?").run(next, now, offer.id);
    db.query(
      `INSERT INTO inventory_movements (id, site_id, offer_id, sku, delta, balance_after, reason, ref_type, ref_id, idempotency_key, actor, created_at)
       VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`,
    ).run(mvId, siteId, offer.id, offer.sku, body.delta, next, body.reason, "manual", body.ref_id ?? mvId, body.idempotency_key, p.userId, now);
    appendEvent(db, { actor: p.userId, type: "inventory.adjusted", entity: "merchant_offer", entityId: offer.id, data: { site_id: siteId, sku: offer.sku, delta: body.delta, balance_after: next, reason: body.reason } });
    return { movement: db.query("SELECT * FROM inventory_movements WHERE id = ?").get(mvId), replayed: false };
  }
}

/**
 * Capture costs and check availability without reserving during public checkout.
 * Only the merchant's time proposal supplies a hold. Re-check all quantities
 * inside its immediate transaction so competing proposals cannot oversell.
 */
export function onlineInventoryInTx(
  db: DB,
  siteId: string,
  items: Array<{ sku: string; qty: number }>,
  hold?: { orderId: string; expiresAt: string; actor: string },
) {
  let tracked = false;
  const now = nowIso();
  const quantities = new Map<string, number>();
  for (const it of items) quantities.set(it.sku, (quantities.get(it.sku) ?? 0) + it.qty);

  const costInfo: Array<{ sku: string; qty: number; cost_cents: number | null }> = [];
  for (const [sku, qty] of quantities) {
    const offer = db
      .query("SELECT id, sku, track_inventory, stock_qty, cost_cents FROM merchant_offers WHERE site_id = ? AND sku = ?")
      .get(siteId, sku) as { id: string; sku: string; track_inventory: number; stock_qty: number; cost_cents: number | null } | null;
    costInfo.push({ sku, qty, cost_cents: offer?.cost_cents ?? null });
    if (!offer || offer.track_inventory !== 1) continue;

    const next = offer.stock_qty - qty;
    if (next < 0) throw conflict(`insufficient stock for ${offer.sku} (available ${offer.stock_qty}, requested ${qty})`, "OUT_OF_STOCK");
    tracked = true;
    if (!hold) continue;
    db.query("UPDATE merchant_offers SET stock_qty = ?, updated_at = ? WHERE id = ?").run(next, now, offer.id);
    db.query(
      `INSERT INTO order_inventory_reservations (order_id, site_id, offer_id, sku, qty, status, expires_at, actor, created_at, updated_at)
       VALUES (?,?,?,?,?,'HELD',?,?,?,?)`,
    ).run(hold.orderId, siteId, offer.id, offer.sku, qty, hold.expiresAt, hold.actor, now, now);
  }
  return { costInfo, tracked };
}

/** Keep a live ONLINE hold aligned with the payment intent's bounded expiry. */
export function extendOnlineOrderReservationInTx(db: DB, orderId: string, expiresAt: string) {
  const now = nowIso();
  db.query("UPDATE order_inventory_reservations SET expires_at = ?, updated_at = ? WHERE order_id = ? AND status = 'HELD'").run(expiresAt, now, orderId);
}

/** Commit an ONLINE hold as append-only SALE movements after pey payment verification. */
export function commitOnlineOrderInventoryInTx(db: DB, orderId: string, actor: string) {
  const now = nowIso();
  const held = db
    .query(
      `SELECT r.offer_id, r.site_id, r.sku, r.qty, o.stock_qty
       FROM order_inventory_reservations r JOIN merchant_offers o ON o.id = r.offer_id
       WHERE r.order_id = ? AND r.status = 'HELD'`,
    )
    .all(orderId) as Array<{ offer_id: string; site_id: string; sku: string; qty: number; stock_qty: number }>;
  for (const r of held) {
    const idemKey = `sale:${orderId}:${r.sku}`;
    if (!db.query("SELECT 1 FROM inventory_movements WHERE site_id = ? AND idempotency_key = ?").get(r.site_id, idemKey)) {
      db.query(
        `INSERT INTO inventory_movements (id, site_id, offer_id, sku, delta, balance_after, reason, ref_type, ref_id, idempotency_key, actor, created_at)
         VALUES (?,?,?,?,?,?, 'SALE', 'order', ?, ?, ?, ?)`,
      ).run(newId("inv"), r.site_id, r.offer_id, r.sku, -r.qty, r.stock_qty, orderId, idemKey, actor, now);
    }
    db.query("UPDATE order_inventory_reservations SET status = 'COMMITTED', updated_at = ? WHERE order_id = ? AND offer_id = ? AND status = 'HELD'").run(
      now,
      orderId,
      r.offer_id,
    );
  }
  return held.length;
}

/**
 * Called for merchant-accepted POS orders.
 * For any tracked SKU, atomically deducts stock as a SALE and rejects if insufficient.
 * Also returns known unit costs (for immediate COGS recording; null means unknown cost).
 */
export function reserveOrderInventoryInTx(
  db: DB,
  siteId: string,
  orderId: string,
  items: Array<{ sku: string; qty: number }>,
  actor: string,
): Array<{ sku: string; qty: number; cost_cents: number | null }> {
  const now = nowIso();
  const costInfo: Array<{ sku: string; qty: number; cost_cents: number | null }> = [];
  for (const it of items) {
    const offer = db
      .query("SELECT id, sku, track_inventory, stock_qty, cost_cents FROM merchant_offers WHERE site_id = ? AND sku = ?")
      .get(siteId, it.sku) as { id: string; sku: string; track_inventory: number; stock_qty: number; cost_cents: number | null } | null;
    if (!offer) {
      costInfo.push({ sku: it.sku, qty: it.qty, cost_cents: null });
      continue;
    }
    costInfo.push({ sku: it.sku, qty: it.qty, cost_cents: offer.cost_cents });
    if (offer.track_inventory !== 1) continue;

    const idemKey = `sale:${orderId}:${offer.sku}`;
    if (db.query("SELECT 1 FROM inventory_movements WHERE site_id = ? AND idempotency_key = ?").get(siteId, idemKey)) continue;
    const next = offer.stock_qty - it.qty;
    if (next < 0) throw conflict(`insufficient stock for ${offer.sku} (available ${offer.stock_qty}, requested ${it.qty})`, "OUT_OF_STOCK");

    db.query("UPDATE merchant_offers SET stock_qty = ?, updated_at = ? WHERE id = ?").run(next, now, offer.id);
    db.query(
      `INSERT INTO inventory_movements (id, site_id, offer_id, sku, delta, balance_after, reason, ref_type, ref_id, idempotency_key, actor, created_at)
       VALUES (?,?,?,?,?,?, 'SALE', 'order', ?, ?, ?, ?)`,
    ).run(newId("inv"), siteId, offer.id, offer.sku, -it.qty, next, orderId, idemKey, actor, now);
  }
  return costInfo;
}

/** Restore a HELD online reservation or a merchant-accepted SALE when an OPEN order closes unpaid. */
export function releaseOrderInventoryInTx(db: DB, siteId: string, orderId: string, actor: string) {
  const now = nowIso();
  const held = db
    .query(
      `SELECT r.offer_id, r.sku, r.qty, o.stock_qty
       FROM order_inventory_reservations r JOIN merchant_offers o ON o.id = r.offer_id
       WHERE r.site_id = ? AND r.order_id = ? AND r.status = 'HELD'`,
    )
    .all(siteId, orderId) as Array<{ offer_id: string; sku: string; qty: number; stock_qty: number }>;
  for (const r of held) {
    db.query("UPDATE merchant_offers SET stock_qty = ?, updated_at = ? WHERE id = ?").run(r.stock_qty + r.qty, now, r.offer_id);
    db.query("UPDATE order_inventory_reservations SET status = 'RELEASED', updated_at = ? WHERE order_id = ? AND offer_id = ? AND status = 'HELD'").run(
      now,
      orderId,
      r.offer_id,
    );
  }

  // Legacy ONLINE orders and POS orders were booked directly as SALE and need a compensating
  // movement. New ONLINE holds have no SALE until payment, so they stop after the branch above.
  const sales = db
    .query("SELECT offer_id, sku, delta FROM inventory_movements WHERE site_id = ? AND ref_type = 'order' AND ref_id = ? AND reason = 'SALE'")
    .all(siteId, orderId) as Array<{ offer_id: string; sku: string; delta: number }>;
  for (const mv of sales) {
    const idemKey = `cancel:${orderId}:${mv.sku}`;
    if (db.query("SELECT 1 FROM inventory_movements WHERE site_id = ? AND idempotency_key = ?").get(siteId, idemKey)) continue;
    const offer = db.query("SELECT stock_qty FROM merchant_offers WHERE id = ?").get(mv.offer_id) as { stock_qty: number } | null;
    if (!offer) continue;
    const restore = Math.abs(mv.delta);
    const next = offer.stock_qty + restore;
    db.query("UPDATE merchant_offers SET stock_qty = ?, updated_at = ? WHERE id = ?").run(next, now, mv.offer_id);
    db.query(
      `INSERT INTO inventory_movements (id, site_id, offer_id, sku, delta, balance_after, reason, ref_type, ref_id, idempotency_key, actor, created_at)
       VALUES (?,?,?,?,?,?, 'CANCEL', 'order', ?, ?, ?, ?)`,
    ).run(newId("inv"), siteId, mv.offer_id, mv.sku, restore, next, orderId, idemKey, actor, now);
  }
}

// ---- CSV import (mapping, preview, row-by-row validation, exceptions, idempotent commit)

/** RFC-4180-compatible CSV parser (quotes, escaped quotes, CRLF/LF). */
export function parseCsv(text: string): string[][] {
  if (typeof text !== "string" || !text.trim()) throw invalid("csv text is required");
  if (text.length > 1_000_000) throw invalid("csv exceeds 1 MB limit");
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let inQuotes = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i]!;
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ",") {
      row.push(field.trim());
      field = "";
    } else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && text[i + 1] === "\n") i++;
      row.push(field.trim());
      if (row.some((c) => c !== "")) rows.push(row);
      row = [];
      field = "";
    } else {
      field += ch;
    }
  }
  row.push(field.trim());
  if (row.some((c) => c !== "")) rows.push(row);
  if (rows.length < 2) throw invalid("csv must include a header row and at least one data row");
  if (rows.length - 1 > MAX_CSV_ROWS) throw invalid(`csv exceeds ${MAX_CSV_ROWS} data rows`);
  return rows;
}

export interface CsvImportMapping {
  sku?: string;
  name?: string;
  price?: string;
  cost?: string;
  gtin?: string;
  category?: string;
  description?: string;
  stock_qty?: string;
  stock_unit?: string;
  tax_rate_bps?: string;
}

export interface CsvRowException {
  row: number;
  sku: string;
  error: string;
}

function parseMoneyToCents(raw: string | undefined, field: string, required: boolean): number | null {
  const s = (raw ?? "").trim().replace(/[$,\s]/g, "");
  if (!s) {
    if (required) throw invalid(`${field} is missing`);
    return null;
  }
  if (!/^[0-9]+(\.[0-9]{1,2})?$/.test(s)) throw invalid(`${field} must be a non-negative MXN amount with at most 2 decimals`);
  const [whole, frac = ""] = s.split(".");
  const cents = Number(whole) * 100 + Number(frac.padEnd(2, "0"));
  if (!Number.isSafeInteger(cents)) throw invalid(`${field} overflow`);
  return cents;
}

function evaluateCsvRows(csv: string, mapping: CsvImportMapping = {}) {
  const table = parseCsv(csv);
  const headers = table[0]!.map((h) => h.toLowerCase());
  const col = (key: keyof CsvImportMapping, fallbacks: string[]) => {
    const wanted = [mapping[key], ...fallbacks].filter(Boolean).map((x) => x!.toLowerCase());
    for (const w of wanted) {
      const idx = headers.indexOf(w);
      if (idx >= 0) return idx;
    }
    return -1;
  };
  const idx = {
    sku: col("sku", ["sku", "clave", "codigo"]),
    name: col("name", ["name", "nombre", "producto"]),
    price: col("price", ["price", "precio", "price_mxn"]),
    cost: col("cost", ["cost", "costo", "cost_mxn"]),
    gtin: col("gtin", ["gtin", "ean", "upc", "barcode", "codigo_barras"]),
    category: col("category", ["category", "categoria"]),
    description: col("description", ["description", "descripcion"]),
    stock_qty: col("stock_qty", ["stock_qty", "stock", "existencia", "inventario"]),
    stock_unit: col("stock_unit", ["stock_unit", "unidad"]),
    tax_rate_bps: col("tax_rate_bps", ["tax_rate_bps", "iva_bps"]),
  };

  const valid: OfferInput[] = [];
  const exceptions: CsvRowException[] = [];
  const seenSku = new Set<string>();

  for (let r = 1; r < table.length; r++) {
    const cells = table[r]!;
    const get = (i: number) => (i >= 0 ? (cells[i] ?? "").trim() : "");
    const skuRaw = get(idx.sku);
    try {
      if (!skuRaw) throw invalid("sku is missing");
      if (seenSku.has(skuRaw)) throw invalid(`duplicate sku ${skuRaw} in csv`);
      seenSku.add(skuRaw);
      const priceCents = parseMoneyToCents(get(idx.price), "price", true)!;
      const costCents = parseMoneyToCents(get(idx.cost), "cost", false);
      const stockRaw = get(idx.stock_qty);
      const trackInventory = stockRaw !== "";
      const stockQty = trackInventory ? Number(stockRaw) : 0;
      if (trackInventory && (!Number.isInteger(stockQty) || stockQty < 0)) throw invalid("stock_qty must be a non-negative integer");
      const taxRaw = get(idx.tax_rate_bps);
      const taxRateBps = taxRaw ? Number(taxRaw) : 0;

      const offer = validateOfferInput(
        {
          sku: skuRaw,
          name: get(idx.name),
          price_cents: priceCents,
          cost_cents: costCents,
          gtin: get(idx.gtin) || null,
          category: get(idx.category),
          description: get(idx.description),
          track_inventory: trackInventory,
          stock_qty: stockQty,
          stock_unit: get(idx.stock_unit) || "pza",
          tax_rate_bps: taxRateBps,
          available: true,
        },
        `row[${r}]`,
      );
      valid.push(offer);
    } catch (e) {
      exceptions.push({ row: r + 1, sku: skuRaw, error: e instanceof Error ? e.message : String(e) });
    }
  }
  return { headers, total_rows: table.length - 1, valid, exceptions };
}

/** Dry-run preview of a CSV import: validates every row, reports exceptions, mutates nothing. */
export function previewCsvImport(db: DB, p: Principal, siteId: string, body: { csv: string; mapping?: CsvImportMapping }) {
  loadOwnedSite(db, p, siteId);
  const res = evaluateCsvRows(body.csv, body.mapping);
  return {
    site_id: siteId,
    dry_run: true,
    total_rows: res.total_rows,
    valid_count: res.valid.length,
    exception_count: res.exceptions.length,
    valid_preview: res.valid.slice(0, 50),
    exceptions: res.exceptions,
  };
}

/** Idempotent commit of valid CSV rows. Does not invent missing fields; reports exceptions cleanly. */
export function commitCsvImport(
  db: DB,
  p: Principal,
  siteId: string,
  body: { csv: string; mapping?: CsvImportMapping; idempotency_key: string; allow_partial?: boolean },
) {
  requireScope(p, "site:write");
  if (!body.idempotency_key || typeof body.idempotency_key !== "string" || body.idempotency_key.length > 120) {
    throw invalid("idempotency_key is required");
  }
  const site = loadOwnedSite(db, p, siteId);
  const existing = db.query("SELECT * FROM catalog_imports WHERE idempotency_key = ? AND site_id = ?").get(body.idempotency_key, siteId) as Record<string, any> | null;
  if (existing) {
    return { import_id: existing.id, replayed: true, ...JSON.parse(existing.summary) };
  }

  const res = evaluateCsvRows(body.csv, body.mapping);
  if (res.exceptions.length > 0 && !body.allow_partial) {
    throw invalid(`csv has ${res.exceptions.length} invalid row(s); fix them or pass allow_partial=true`);
  }

  return db.transaction(() => {
    const again = db.query("SELECT * FROM catalog_imports WHERE idempotency_key = ? AND site_id = ?").get(body.idempotency_key, siteId) as Record<string, any> | null;
    if (again) return { import_id: again.id, replayed: true, ...JSON.parse(again.summary) };

    const now = nowIso();
    let created = 0;
    let updated = 0;
    for (const v of res.valid) {
      const prev = db.query("SELECT id, stock_qty, revision FROM merchant_offers WHERE site_id = ? AND sku = ?").get(siteId, v.sku) as
        | { id: string; stock_qty: number; revision: number }
        | null;
      let globalId: string | null = null;
      if (v.gtin) {
        const gp = db.query("SELECT id FROM catalog_products WHERE gtin = ?").get(v.gtin) as { id: string } | null;
        if (gp) globalId = gp.id;
      }
      if (prev) {
        updated++;
        db.query(
          `UPDATE merchant_offers SET global_product_id = COALESCE(?, global_product_id), gtin = ?, name = ?, description = ?, category = ?,
           price_cents = ?, tax_rate_bps = ?, cost_cents = ?, track_inventory = ?, stock_unit = ?, available = 1, revision = revision + 1, updated_at = ?
           WHERE id = ?`,
        ).run(globalId, v.gtin ?? null, v.name, v.description ?? "", v.category ?? "", v.price_cents, v.tax_rate_bps ?? 0, v.cost_cents ?? null, v.track_inventory ? 1 : 0, v.stock_unit ?? "pza", now, prev.id);
        if (v.track_inventory && v.stock_qty !== prev.stock_qty) {
          const delta = (v.stock_qty ?? 0) - prev.stock_qty;
          db.query("UPDATE merchant_offers SET stock_qty = ? WHERE id = ?").run(v.stock_qty ?? 0, prev.id);
          db.query(
            `INSERT INTO inventory_movements (id, site_id, offer_id, sku, delta, balance_after, reason, ref_type, ref_id, idempotency_key, actor, created_at)
             VALUES (?,?,?,?,?,?, 'ADJUSTMENT', 'csv_import', ?, ?, ?, ?)`,
          ).run(newId("inv"), siteId, prev.id, v.sku, delta, v.stock_qty ?? 0, body.idempotency_key, `csv:${body.idempotency_key}:${v.sku}`, p.userId, now);
        }
      } else {
        created++;
        const offerId = newId("ofr");
        db.query(
          `INSERT INTO merchant_offers (id, site_id, provider_id, sku, global_product_id, gtin, name, description, category,
            price_cents, currency, tax_rate_bps, cost_cents, track_inventory, stock_qty, stock_unit, available, revision, image_url, created_at, updated_at)
           VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,1,1,'',?,?)`,
        ).run(offerId, siteId, site.provider_id, v.sku, globalId, v.gtin ?? null, v.name, v.description ?? "", v.category ?? "", v.price_cents, "MXN", v.tax_rate_bps ?? 0, v.cost_cents ?? null, v.track_inventory ? 1 : 0, v.stock_qty ?? 0, v.stock_unit ?? "pza", now, now);
        if (v.track_inventory && (v.stock_qty ?? 0) > 0) {
          db.query(
            `INSERT INTO inventory_movements (id, site_id, offer_id, sku, delta, balance_after, reason, ref_type, ref_id, idempotency_key, actor, created_at)
             VALUES (?,?,?,?,?,?, 'INITIAL', 'csv_import', ?, ?, ?, ?)`,
          ).run(newId("inv"), siteId, offerId, v.sku, v.stock_qty ?? 0, v.stock_qty ?? 0, body.idempotency_key, `csv:${body.idempotency_key}:${v.sku}`, p.userId, now);
        }
      }
    }
    syncSiteProductsFromOffers(db, siteId, now);
    const importId = newId("imp");
    const summary = {
      total_rows: res.total_rows,
      created,
      updated,
      exception_count: res.exceptions.length,
      exceptions: res.exceptions,
    };
    db.query("INSERT INTO catalog_imports (id, site_id, idempotency_key, status, summary, actor, created_at) VALUES (?,?,?,'COMMITTED',?,?,?)").run(
      importId,
      siteId,
      body.idempotency_key,
      canonical(summary),
      p.userId,
      now,
    );
    appendEvent(db, { actor: p.userId, type: "catalog.csv_imported", entity: "site", entityId: siteId, data: { import_id: importId, created, updated, exceptions: res.exceptions.length } });
    return { import_id: importId, replayed: false, ...summary };
  }).immediate();
}
