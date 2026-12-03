import { requireScope, type Principal } from "../core/auth";
import { appendEvent } from "../core/audit";
import type { DB } from "../core/db";
import { canonical, conflict, invalid, MarketError, newId, notFound, nowIso, sha256Hex } from "../core/util";
import { actsForProvider } from "../market/catalog";
import { mxnToCents, PeyError, type PeyClient, type PeyTransaction } from "../payments/pey_client";
import type { PaymentsConfig } from "../payments/payments";
import { publishedSnapshot } from "./sites";
import type { ProductVariantGroup, ShippingSpec } from "./sitegen";
import { releaseOrderInventoryInTx, reserveOrderInventoryInTx } from "./catalog_engine";
import { recordOrderBookedInTx, recordOrderCogsInTx, recordOrderPaymentInTx, reverseOrderEntriesInTx } from "./accounting";

/*
 Orders for sites (ONLINE, anonymous buyer) and for the counter (POS, cashier logged in).

 Money: always straight to the merchant, never through ISyMarket. Same payout rules as contracts
 (docs/PAYMENTS.md): OWN_ACCOUNT when the merchant IS the pey account holder, PLATFORM_5_4 only with
 pey's written authorisation and the merchant's own ACTIVE account. A pey payment link (card or
 CoDi, payer's choice on pey's page) cannot name a bank account, so it is offered ONLY on the
 OWN_ACCOUNT route.

 Confirmation: same rule as contracts. Nobody's word counts. A signed webhook, then pey's own
 GET /transaction answering PAID with the exact amount, bound to OUR QR / push / link.

 Online buyers have no account. Creating an order returns a one-time order token; only its hash
 is stored. Paying or viewing the order needs that token. Prices always come from the database:
 a client-sent price is never read.
*/

const ORDER_TOKEN_RE = /^ord_tok_[A-Za-z0-9_-]{32,}$/;
export const MAX_ITEMS = 30;
export const MAX_QTY = 99;
export const MAX_ORDER_CENTS = 5_000_000; // 50,000 MXN per order (operator ceiling, not a pey rule)

function newOrderToken() {
  return "ord_tok_" + Buffer.from(crypto.getRandomValues(new Uint8Array(24))).toString("base64url");
}

function loadOrder(db: DB, id: string) {
  const o = db.query("SELECT * FROM orders WHERE id = ?").get(id) as Record<string, any> | null;
  if (!o) throw notFound("order not found");
  return o;
}

/** The order token (buyer) or the merchant (provider operator / bound agent) may see an order. */
function canSee(db: DB, o: Record<string, any>, who: { token?: string | null; principal?: Principal | null }): "BUYER" | "MERCHANT" | null {
  if (who.token && ORDER_TOKEN_RE.test(who.token) && sha256Hex("isymarket-order:" + who.token) === o.access_hash) return "BUYER";
  if (who.principal) {
    const site = db.query("SELECT provider_id FROM sites WHERE id = ?").get(o.site_id) as { provider_id: string };
    if (actsForProvider(db, who.principal, site.provider_id)) return "MERCHANT";
  }
  return null;
}

function publicView(db: DB, o: Record<string, any>) {
  const site = db.query("SELECT slug, spec FROM sites WHERE id = ?").get(o.site_id) as { slug: string; spec: string };
  const ver = o.site_version_id ? (db.query("SELECT n, spec FROM site_versions WHERE id = ?").get(o.site_version_id) as { n: number; spec: string } | null) : null;
  const storeName = (JSON.parse(ver?.spec ?? site.spec) as { name: string }).name;
  const pay = db
    .query("SELECT id, method, status, amount_cents, qr_string, qr_image, link_url, expires_at, live, payout_route FROM order_payments WHERE order_id = ? ORDER BY created_at DESC LIMIT 1")
    .get(o.id) as Record<string, any> | null;
  const tx = pay ? (db.query("SELECT transaction_id, payment_method, amount_cents, date_paid FROM order_transactions WHERE order_payment_id = ? AND role = 'SETTLEMENT'").get(pay.id) as Record<string, any> | null) : null;
  return {
    id: o.id,
    site_version_id: o.site_version_id ?? null,
    site_version: ver?.n ?? null,
    store: { slug: site.slug, name: storeName },
    channel: o.channel,
    currency: o.currency ?? "MXN",
    items: JSON.parse(o.items),
    subtotal_cents: o.subtotal_cents || o.total_cents,
    discount_cents: o.discount_cents ?? 0,
    tax_cents: o.tax_cents ?? 0,
    shipping_cents: o.shipping_cents ?? 0,
    delivery: typeof o.delivery === "string" && o.delivery ? JSON.parse(o.delivery) : {},
    total_cents: o.total_cents,
    concept: o.concept,
    status: o.status,
    created_at: o.created_at,
    payment: pay ? { ...pay, live: pay.live === 1, settlement: tx } : null,
  };
}

function siteForOrders(db: DB, slug: string) {
  const s = db.query("SELECT id, slug, provider_id, status, spec, published_version_id FROM sites WHERE slug = ?").get(slug) as Record<string, any> | null;
  if (!s || s.status !== "PUBLISHED" || !s.published_version_id) throw notFound("store not found");
  return s;
}

type CatalogItem = {
  sku: string;
  name: string;
  price_cents: number;
  variants?: ProductVariantGroup[];
  shippable?: boolean;
};

function normalizeVariantSelection(raw: unknown, groups: ProductVariantGroup[] | undefined, sku: string): Record<string, string> | undefined {
  if (!groups || !groups.length) return undefined;
  let obj: Record<string, unknown> = {};
  if (typeof raw === "string" && groups.length === 1) {
    obj = { [groups[0]!.label]: raw };
  } else if (raw && typeof raw === "object" && !Array.isArray(raw)) {
    obj = raw as Record<string, unknown>;
  } else {
    throw invalid(`product ${sku} requires selecting: ${groups.map((g) => g.label).join(", ")}`);
  }
  const chosen: Record<string, string> = {};
  for (const g of groups) {
    const val = typeof obj[g.label] === "string" ? (obj[g.label] as string).trim() : "";
    if (!g.options.includes(val)) {
      throw invalid(`product ${sku}: invalid ${g.label} (expected one of: ${g.options.join(", ")})`);
    }
    chosen[g.label] = val;
  }
  return chosen;
}

function normalizeRequestedItems(raw: unknown) {
  if (!Array.isArray(raw) || raw.length === 0 || raw.length > MAX_ITEMS) throw invalid(`items must be a list of 1-${MAX_ITEMS}`);
  const rows: Array<{ sku: string; qty: number; variant?: unknown }> = [];
  for (const [i, it] of raw.entries()) {
    const o = (it ?? {}) as Record<string, unknown>;
    const sku = typeof o.sku === "string" ? o.sku : "";
    const qty = o.qty;
    if (!/^[A-Za-z0-9_-]{1,32}$/.test(sku)) throw invalid(`items[${i}].sku is invalid`);
    if (typeof qty !== "number" || !Number.isInteger(qty) || qty < 1 || qty > MAX_QTY) throw invalid(`items[${i}].qty must be 1-${MAX_QTY}`);
    rows.push({ sku, qty, variant: o.variant });
  }
  return rows;
}

function priceFromCatalog(catalog: CatalogItem[], raw: unknown) {
  const requested = normalizeRequestedItems(raw);
  const bySku = new Map(catalog.map((p) => [p.sku, p]));
  const merged = new Map<string, { sku: string; p: CatalogItem; qty: number; variant?: Record<string, string> }>();
  for (const r of requested) {
    const p = bySku.get(r.sku);
    if (!p) throw invalid(`product ${r.sku} is not available`);
    const variant = normalizeVariantSelection(r.variant, p.variants, r.sku);
    const key = variant ? `${r.sku}::${canonical(variant)}` : r.sku;
    const prev = merged.get(key);
    const qty = (prev?.qty ?? 0) + r.qty;
    if (qty > MAX_QTY) throw invalid(`qty for ${r.sku} exceeds ${MAX_QTY}`);
    merged.set(key, { sku: r.sku, p, qty, variant });
  }
  const items = [...merged.values()].map(({ sku, p, qty, variant }) => ({
    sku,
    name: p.name,
    unit_cents: p.price_cents,
    qty,
    line_cents: p.price_cents * qty,
    currency: "MXN",
    ...(variant ? { variant } : {}),
  }));
  const total = items.reduce((a, b) => a + b.line_cents, 0);
  if (total > MAX_ORDER_CENTS) throw invalid("order total exceeds the per-order ceiling");
  return { items, total, bySku };
}

function computeDelivery(
  shipping: ShippingSpec | null | undefined,
  rawDelivery: unknown,
  items: Array<{ sku: string; name: string }>,
  bySku: Map<string, CatalogItem>,
  subtotalCents: number,
): { shipping_cents: number; delivery: Record<string, unknown> } {
  if (rawDelivery === undefined || rawDelivery === null) {
    return { shipping_cents: 0, delivery: { mode: "PICKUP" } };
  }
  if (typeof rawDelivery !== "object" || Array.isArray(rawDelivery)) throw invalid("delivery must be an object");
  const d = rawDelivery as Record<string, unknown>;
  const mode = typeof d.mode === "string" ? d.mode.toUpperCase() : "PICKUP";
  if (mode !== "PICKUP" && mode !== "DELIVERY") throw invalid("delivery.mode must be PICKUP or DELIVERY");
  if (mode === "PICKUP") {
    return {
      shipping_cents: 0,
      delivery: { mode: "PICKUP", ...(shipping?.pickup_address ? { pickup_address: shipping.pickup_address } : {}) },
    };
  }
  if (!shipping?.delivery_enabled) throw invalid("home delivery is not enabled for this store");
  for (const it of items) {
    const p = bySku.get(it.sku);
    if (p && p.shippable === false) {
      throw invalid(`${p.name} solo está disponible para recoger en tienda`);
    }
  }
  const address = cleanNote(d.address);
  if (!address || address.length < 5) throw invalid("delivery.address is required for home delivery");
  const zone = cleanNote(d.zone);
  const freeOver = shipping.free_over_cents;
  const shippingCents = freeOver !== null && subtotalCents >= freeOver ? 0 : shipping.flat_fee_cents;
  return {
    shipping_cents: shippingCents,
    delivery: { mode: "DELIVERY", address, ...(zone ? { zone } : {}) },
  };
}

function priceItems(db: DB, siteId: string, raw: unknown) {
  const rows = db.query("SELECT sku, name, price_cents FROM site_products WHERE site_id = ? AND active = 1").all(siteId) as Array<{ sku: string; name: string; price_cents: number }>;
  return priceFromCatalog(rows, raw);
}

const cleanNote = (v: unknown) => (typeof v === "string" ? v.replace(/[\u0000-\u001f\u007f]/g, " ").trim().slice(0, 280) : "");

function offerTaxRatesBySku(db: DB, siteId: string): Map<string, number> {
  const rows = db.query("SELECT sku, tax_rate_bps FROM merchant_offers WHERE site_id = ?").all(siteId) as Array<{ sku: string; tax_rate_bps: number }>;
  const map = new Map<string, number>();
  for (const r of rows) {
    if (Number.isInteger(r.tax_rate_bps) && r.tax_rate_bps > 0) map.set(r.sku, r.tax_rate_bps);
  }
  return map;
}

function computeInclusiveTaxCents(items: Array<{ sku: string; line_cents: number }>, taxBySku: Map<string, number>): number {
  let tax = 0;
  for (const it of items) {
    const bps = taxBySku.get(it.sku) ?? 0;
    if (bps > 0) tax += Math.round((it.line_cents * bps) / (10_000 + bps));
  }
  return tax;
}

/** Public server-authoritative pre-checkout quote against the immutable published snapshot. */
export function quoteOnlineOrder(db: DB, slug: string, body: Record<string, unknown>) {
  const s = siteForOrders(db, slug);
  const snap = publishedSnapshot(db, s.id, s.published_version_id);
  const { items, total: subtotal, bySku } = priceFromCatalog(snap.products, body.items);
  const { shipping_cents, delivery } = computeDelivery(snap.spec.shipping, body.delivery, items, bySku, subtotal);
  const tax_cents = computeInclusiveTaxCents(items, offerTaxRatesBySku(db, s.id));
  const total_cents = subtotal + shipping_cents;
  return {
    slug: s.slug,
    site_version_id: snap.versionId,
    published_version: snap.n,
    currency: "MXN",
    items,
    subtotal_cents: subtotal,
    discount_cents: 0,
    tax_cents,
    shipping_cents,
    delivery,
    total_cents,
  };
}

/** Anonymous online order from the store page. Always prices against the live published snapshot. Returns the order token ONCE. */
export function createOnlineOrder(db: DB, slug: string, body: Record<string, unknown>) {
  const token = newOrderToken();
  return db.transaction(() => {
    const s = siteForOrders(db, slug);
    const snap = publishedSnapshot(db, s.id, s.published_version_id);
    if (typeof body.expected_version_id === "string" && body.expected_version_id !== snap.versionId) {
      throw conflict("store catalog version changed; refresh prices before confirming", "VERSION_MISMATCH");
    }
    if (typeof body.expected_version === "number" && body.expected_version !== snap.n) {
      throw conflict("store catalog version changed; refresh prices before confirming", "VERSION_MISMATCH");
    }
    const { items, total: subtotal, bySku } = priceFromCatalog(snap.products, body.items);
    const { shipping_cents, delivery } = computeDelivery(snap.spec.shipping, body.delivery, items, bySku, subtotal);
    const taxCents = computeInclusiveTaxCents(items, offerTaxRatesBySku(db, s.id));
    const total = subtotal + shipping_cents;
    if (total > MAX_ORDER_CENTS) throw invalid("order total exceeds the per-order ceiling");
    const open = (db.query("SELECT COUNT(*) AS n FROM orders WHERE site_id = ? AND status = 'OPEN' AND created_at > ?").get(s.id, new Date(Date.now() - 3600_000).toISOString()) as { n: number }).n;
    if (open >= 500) throw new MarketError(429, "STORE_BUSY", "too many open orders for this store; try again later");
    const id = newId("ord");
    const now = nowIso();
    const costInfo = reserveOrderInventoryInTx(db, s.id, id, items, "public");
    db.query(
      `INSERT INTO orders (id, site_id, site_version_id, channel, currency, items, subtotal_cents, discount_cents, tax_cents, shipping_cents, delivery, total_cents, concept, note, access_hash, status, created_by, created_at, updated_at)
       VALUES (?,?,?,'ONLINE','MXN',?,?,0,?,?,?,?,?,?,?,'OPEN',NULL,?,?)`,
    ).run(id, s.id, snap.versionId, JSON.stringify(items), subtotal, taxCents, shipping_cents, JSON.stringify(delivery), total, `${snap.spec.name}`.slice(0, 30), cleanNote(body.note), sha256Hex("isymarket-order:" + token), now, now);
    recordOrderBookedInTx(db, s.id, s.provider_id, id, total, taxCents, "public");
    recordOrderCogsInTx(db, s.id, s.provider_id, id, costInfo, "public");
    appendEvent(db, { actor: "public", type: "order.created", entity: "order", entityId: id, data: { site_id: s.id, site_version_id: snap.versionId, channel: "ONLINE", subtotal_cents: subtotal, tax_cents: taxCents, shipping_cents, total_cents: total } });
    return { order: publicView(db, loadOrder(db, id)), order_token: token };
  }).immediate();
}

/** Counter sale: the cashier types an amount (or picks products). Needs a human session with payment:write. */
export function createPosOrder(db: DB, p: Principal, siteId: string, body: Record<string, unknown>) {
  requireScope(p, "payment:write");
  const token = newOrderToken();
  return db.transaction(() => {
    const s = db.query("SELECT id, slug, provider_id, status, spec, published_version_id FROM sites WHERE id = ?").get(siteId) as Record<string, any> | null;
    if (!s || !actsForProvider(db, p, s.provider_id)) throw notFound("site not found");
    let items: unknown[];
    let total: number;
    if (body.items !== undefined) ({ items, total } = priceItems(db, s.id, body.items));
    else {
      const amount = body.amount_cents;
      if (typeof amount !== "number" || !Number.isInteger(amount) || amount < 100 || amount > MAX_ORDER_CENTS) throw invalid("amount_cents must be an integer 100..5000000");
      total = amount;
      items = [{ sku: "CAJA", name: cleanNote(body.concept) || "Venta en mostrador", unit_cents: amount, qty: 1, line_cents: amount, currency: "MXN" }];
    }
    const id = newId("ord");
    const now = nowIso();
    const costInfo = body.items !== undefined
      ? reserveOrderInventoryInTx(db, s.id, id, items as Array<{ sku: string; qty: number }>, p.userId)
      : [];
    const concept = (cleanNote(body.concept) || (JSON.parse(s.spec) as { name: string }).name).slice(0, 30);
    db.query(
      `INSERT INTO orders (id, site_id, site_version_id, channel, currency, items, subtotal_cents, discount_cents, tax_cents, total_cents, concept, note, access_hash, status, created_by, created_at, updated_at)
       VALUES (?,?,?,'POS','MXN',?,?,0,0,?,?,?,?,'OPEN',?,?,?)`,
    ).run(id, s.id, s.published_version_id ?? null, JSON.stringify(items), total, total, concept, cleanNote(body.note), sha256Hex("isymarket-order:" + token), p.userId, now, now);
    recordOrderBookedInTx(db, s.id, s.provider_id, id, total, 0, p.userId);
    if (costInfo.length) recordOrderCogsInTx(db, s.id, s.provider_id, id, costInfo, p.userId);
    appendEvent(db, { actor: p.userId, type: "order.created", entity: "order", entityId: id, data: { site_id: s.id, site_version_id: s.published_version_id ?? null, channel: "POS", total_cents: total } });
    return { order: publicView(db, loadOrder(db, id)), order_token: token };
  }).immediate();
}

export function getOrder(db: DB, id: string, who: { token?: string | null; principal?: Principal | null }) {
  const o = loadOrder(db, id);
  if (!canSee(db, o, who)) throw notFound("order not found");
  return publicView(db, o);
}

export function listSiteOrders(db: DB, p: Principal, siteId: string) {
  const s = db.query("SELECT provider_id FROM sites WHERE id = ?").get(siteId) as { provider_id: string } | null;
  if (!s || !actsForProvider(db, p, s.provider_id)) throw notFound("site not found");
  return db.query("SELECT id, channel, total_cents, concept, status, created_at FROM orders WHERE site_id = ? ORDER BY created_at DESC LIMIT 200").all(siteId);
}

function merchantRoute(db: DB, cfg: PaymentsConfig, siteId: string): { route: "OWN_ACCOUNT" | "PLATFORM_5_4"; bankAccountId?: string } {
  const s = db.query("SELECT s.provider_id, p.operator_user_id FROM sites s JOIN providers p ON p.id = s.provider_id WHERE s.id = ?").get(siteId) as {
    provider_id: string;
    operator_user_id: string;
  };
  const owner = cfg.accountOwnerHandle ? (db.query("SELECT id FROM users WHERE handle = ?").get(cfg.accountOwnerHandle.toLowerCase()) as { id: string } | null) : null;
  if (owner && owner.id === s.operator_user_id) return { route: "OWN_ACCOUNT" };
  if (cfg.platformAuthorized) {
    const acct = db.query("SELECT pey_bank_account_id, codi_status, owner_verified FROM payout_accounts WHERE provider_id = ?").get(s.provider_id) as
      | { pey_bank_account_id: string; codi_status: string; owner_verified: number }
      | null;
    if (acct && acct.codi_status === "ACTIVE" && acct.owner_verified === 1) return { route: "PLATFORM_5_4", bankAccountId: acct.pey_bank_account_id };
    throw conflict("this store has no ACTIVE, owner-verified pey account of its own", "PAYOUT_NOT_ELIGIBLE");
  }
  throw conflict("pey's API terms (§3.3) forbid charging in favour of third-party accounts without written authorisation; this store cannot receive CoDi payments on this server", "PAYOUT_NOT_ELIGIBLE");
}

function expireStaleOrderPayments(db: DB, orderId: string) {
  const now = nowIso();
  const stale = db
    .query(
      `SELECT id FROM order_payments WHERE order_id = ? AND status IN ('REQUESTED','UNKNOWN','CREATING') AND expires_at < ?
       AND NOT EXISTS (SELECT 1 FROM order_transactions t WHERE t.order_payment_id = order_payments.id)`,
    )
    .all(orderId, now) as Array<{ id: string }>;
  for (const s of stale) {
    db.query("UPDATE order_payments SET status = 'EXPIRED', updated_at = ? WHERE id = ?").run(now, s.id);
    appendEvent(db, { actor: "system", type: "order.payment_expired", entity: "order", entityId: orderId, data: { order_payment_id: s.id } });
  }
}

function requireClient(cfg: PaymentsConfig): PeyClient {
  if (cfg.mode === "off" || !cfg.client) throw new MarketError(503, "PAYMENTS_DISABLED", "payments are not configured on this server");
  if ((cfg.mode === "live") !== cfg.client.live) throw new Error("payments mode and client disagree");
  return cfg.client;
}

export interface CommerceUrls {
  /** Absolute public base URL (https in live mode); payment links redirect back here. */
  publicBaseUrl: string | null;
}

/** Ask pey for a charge on an OPEN order. One open charge per order; a second call returns it. */
export async function payOrder(db: DB, cfg: PaymentsConfig, urls: CommerceUrls, orderId: string, who: { token?: string | null; principal?: Principal | null }, body: Record<string, unknown>) {
  const client = requireClient(cfg);
  const method = body.method === undefined ? "QR" : body.method;
  if (method !== "QR" && method !== "PN" && method !== "LINK") throw invalid("method must be QR, PN or LINK");
  const phone = method === "PN" ? String(body.phone_number ?? "") : "";
  if (method === "PN" && !/^[0-9]{10}$/.test(phone)) throw invalid("phone_number must be 10 digits");
  if (method === "LINK") {
    if (!urls.publicBaseUrl) throw conflict("card payments need ISYMARKET_PUBLIC_URL (https) configured", "LINK_NOT_CONFIGURED");
    if (cfg.mode === "live" && !urls.publicBaseUrl.startsWith("https://")) throw conflict("pey payment links require an https public URL", "LINK_NOT_CONFIGURED");
  }
  const created = db.transaction(() => {
    const o = loadOrder(db, orderId);
    const role = canSee(db, o, who);
    if (!role) throw notFound("order not found");
    if (role === "MERCHANT" && !who.principal?.scopes.has("payment:write")) throw new MarketError(403, "FORBIDDEN", "missing scope payment:write");
    if (o.status !== "OPEN") throw conflict(`order is ${o.status}`, o.status === "PAID" ? "ALREADY_PAID" : "INVALID_STATE");
    expireStaleOrderPayments(db, orderId);
    const open = db.query("SELECT id, status FROM order_payments WHERE order_id = ? AND status IN ('CREATING','REQUESTED','AWAITING_BANK','UNKNOWN','CONFIRMED')").get(orderId) as
      | { id: string; status: string }
      | null;
    if (open) return { existing: open.id };
    const route = merchantRoute(db, cfg, o.site_id);
    if (method === "LINK" && route.route !== "OWN_ACCOUNT") {
      throw conflict("pey payment links cannot target the store's own account; card payments are only available when the store is the pey account holder", "LINK_NOT_ELIGIBLE");
    }
    const id = newId("opy");
    const n = (db.query("SELECT COUNT(*) AS n FROM order_payments").get() as { n: number }).n + 1;
    const numRef = String(5_000_000 + (n % 5_000_000));
    const now = nowIso();
    // Links have no documented expiry; we stop offering ours after 24 h and re-check pey before trusting any state.
    const ttl = method === "LINK" ? 86_400 : cfg.qrExpirationS;
    const expires = new Date(Date.now() + ttl * 1000).toISOString();
    db.query(
      `INSERT INTO order_payments (id, order_id, amount_cents, method, payout_route, bank_account_id, num_ref, expires_at, status, live, created_at, updated_at)
       VALUES (?,?,?,?,?,?,?,?,'CREATING',?,?,?)`,
    ).run(id, orderId, o.total_cents, method, route.route, route.bankAccountId ?? null, numRef, expires, client.live ? 1 : 0, now, now);
    appendEvent(db, { actor: role === "MERCHANT" ? who.principal!.userId : "buyer", type: "order.payment_requested", entity: "order", entityId: orderId, data: { order_payment_id: id, method, amount_cents: o.total_cents, payout_route: route.route, live: client.live } });
    return { id, numRef, amount: o.total_cents as number, concept: String(o.concept), bankAccountId: route.bankAccountId };
  }).immediate();

  if ("existing" in created) return getOrder(db, orderId, who);

  const metadata = { order_payment_id: created.id, order_id: orderId };
  const concept = `${created.concept} ${orderId.slice(-6)}`.slice(0, 40);
  try {
    if (method === "QR") {
      const r = await client.createQr({ amountCents: created.amount, concept, expirationS: cfg.qrExpirationS, numRef: created.numRef, bankAccountId: created.bankAccountId, metadata });
      db.query("UPDATE order_payments SET status = 'REQUESTED', pey_qr_id = ?, qr_string = ?, qr_image = ?, updated_at = ? WHERE id = ? AND status = 'CREATING'").run(r.id, r.qrString, r.qrImage, nowIso(), created.id);
    } else if (method === "PN") {
      const r = await client.createPushNotification({ amountCents: created.amount, concept, expirationS: Math.max(360, cfg.qrExpirationS), numRef: created.numRef, bankAccountId: created.bankAccountId, metadata, phoneNumber: phone });
      db.query("UPDATE order_payments SET status = 'REQUESTED', pey_transaction_id = ?, updated_at = ? WHERE id = ? AND status = 'CREATING'").run(r.transactionId, nowIso(), created.id);
    } else {
      const back = `${urls.publicBaseUrl!.replace(/\/$/, "")}/pedido/${orderId}`;
      const r = await client.createPaymentLink({ amountCents: created.amount, successUrl: back + "?pagado=1", backUrl: back, clientReferenceId: created.id, metadata });
      db.query("UPDATE order_payments SET status = 'REQUESTED', pey_link_id = ?, link_url = ?, updated_at = ? WHERE id = ? AND status = 'CREATING'").run(r.id, r.url, nowIso(), created.id);
    }
  } catch (e) {
    const pe = e instanceof PeyError ? e : new PeyError("UNKNOWN_OUTCOME", null, null, String(e));
    const st = pe.kind === "UNKNOWN_OUTCOME" ? "UNKNOWN" : "FAILED";
    db.transaction(() => {
      db.query("UPDATE order_payments SET status = ?, failure = ?, updated_at = ? WHERE id = ? AND status = 'CREATING'").run(st, `${pe.kind} ${pe.httpStatus ?? ""} ${pe.peyType ?? ""}`.trim(), nowIso(), created.id);
      appendEvent(db, { actor: "system", type: `order.payment_${st.toLowerCase()}`, entity: "order", entityId: orderId, data: { order_payment_id: created.id, kind: pe.kind } });
    }).immediate();
    if (st === "FAILED") throw new MarketError(502, "PEY_REJECTED", `pey refused the charge: ${pe.message}`);
  }
  return getOrder(db, orderId, who);
}

function anomaly(db: DB, orderPaymentId: string | null, kind: string, detail: string) {
  db.query("INSERT INTO order_anomalies (id, order_payment_id, kind, detail, created_at) VALUES (?,?,?,?,?)").run(newId("anm"), orderPaymentId, kind, detail, nowIso());
  appendEvent(db, { actor: "system", type: "order.payment_anomaly", entity: "order_payment", entityId: orderPaymentId ?? "unmatched", data: { kind, detail } });
}

export type OrderOutcome = "CONFIRMED" | "EXTRA" | "PENDING" | "REJECTED" | "ALREADY";

const EXPECTED_TYPE = { QR: "API_CODI_QR", PN: "API_CODI_PN", LINK: "PAYMENT_LINK" } as const;

/** The only code path that can mark an order PAID. */
async function verifyOrderTx(db: DB, client: PeyClient, orderPaymentId: string, transactionId: string): Promise<OrderOutcome> {
  const req = db.query("SELECT * FROM order_payments WHERE id = ?").get(orderPaymentId) as Record<string, any>;
  const tx: PeyTransaction | null = transactionId ? await client.getTransaction(transactionId) : null;
  let bound = true;
  if (tx && req.method === "QR") bound = (await client.listQrTransactions(req.pey_qr_id)).some((t) => t.id === transactionId);
  if (tx && req.method === "LINK") {
    const link = await client.getPaymentLink(req.pey_link_id);
    bound = !!link && (link.transactions ?? []).some((t) => t.transactionId === transactionId);
  }
  return db.transaction((): OrderOutcome => {
    const cur = db.query("SELECT * FROM order_payments WHERE id = ?").get(orderPaymentId) as Record<string, any>;
    if (db.query("SELECT 1 FROM order_transactions WHERE transaction_id = ?").get(transactionId)) return "ALREADY";
    if (!tx) {
      anomaly(db, orderPaymentId, "TRANSACTION_NOT_FOUND", `pey has no transaction ${transactionId} for this API key`);
      return "REJECTED";
    }
    if (tx.status !== "PAID") {
      if (["REQUESTED", "UNKNOWN"].includes(cur.status)) db.query("UPDATE order_payments SET status = 'AWAITING_BANK', updated_at = ? WHERE id = ?").run(nowIso(), orderPaymentId);
      return "PENDING";
    }
    const method = cur.method as keyof typeof EXPECTED_TYPE;
    const paidCents = mxnToCents(tx.amountBreakdown?.base ?? tx.amount);
    const problems: string[] = [];
    if (method !== "LINK" && tx.paymentMethod && tx.paymentMethod !== "CODI") problems.push(`paymentMethod ${tx.paymentMethod}`);
    if (method === "LINK" && tx.paymentMethod && tx.paymentMethod !== "CODI" && tx.paymentMethod !== "CARD") problems.push(`paymentMethod ${tx.paymentMethod}`);
    if (tx.payableType && tx.payableType !== EXPECTED_TYPE[method]) problems.push(`payableType ${tx.payableType}`);
    if (tx.currency && tx.currency !== "MXN") problems.push(`currency ${tx.currency}`);
    if (!bound) problems.push(`transaction is not listed under our ${method}`);
    if (method === "PN" && cur.pey_transaction_id !== transactionId) problems.push("transaction is not our push notification");
    if (problems.length) {
      anomaly(db, orderPaymentId, "TRANSACTION_MISMATCH", problems.join("; "));
      return "REJECTED";
    }
    const now = nowIso();
    const hasSettlement = db.query("SELECT 1 FROM order_transactions WHERE order_payment_id = ? AND role = 'SETTLEMENT'").get(orderPaymentId);
    if (hasSettlement || paidCents !== cur.amount_cents) {
      db.query("INSERT INTO order_transactions (transaction_id, order_payment_id, role, amount_cents, payment_method, date_paid, verified_at) VALUES (?,?,'EXTRA',?,?,?,?)").run(transactionId, orderPaymentId, paidCents, tx.paymentMethod ?? "?", tx.datePaid ?? null, now);
      anomaly(db, orderPaymentId, hasSettlement ? "EXTRA_PAYMENT" : "AMOUNT_MISMATCH", `transaction ${transactionId} paid ${paidCents} centavos; order total ${cur.amount_cents}`);
      return "EXTRA";
    }
    db.query("INSERT INTO order_transactions (transaction_id, order_payment_id, role, amount_cents, payment_method, date_paid, verified_at) VALUES (?,?,'SETTLEMENT',?,?,?,?)").run(transactionId, orderPaymentId, paidCents, tx.paymentMethod ?? "CODI", tx.datePaid ?? null, now);
    db.query("UPDATE order_payments SET status = 'CONFIRMED', updated_at = ? WHERE id = ?").run(now, orderPaymentId);
    db.query("UPDATE orders SET status = 'PAID', updated_at = ? WHERE id = ? AND status = 'OPEN'").run(now, cur.order_id);
    const ordSite = db.query("SELECT o.site_id, s.provider_id FROM orders o JOIN sites s ON s.id = o.site_id WHERE o.id = ?").get(cur.order_id) as { site_id: string; provider_id: string };
    recordOrderPaymentInTx(db, ordSite.site_id, ordSite.provider_id, cur.order_id, transactionId, paidCents, cur.live === 1, "pey");
    appendEvent(db, { actor: "pey", type: "order.paid", entity: "order", entityId: cur.order_id, data: { order_payment_id: orderPaymentId, transaction_id: transactionId, amount_cents: paidCents, payment_method: tx.paymentMethod ?? "CODI", live: cur.live === 1 } });
    return "CONFIRMED";
  }).immediate();
}

/**
 * Called by the pey webhook handler for events that matched no contract payment. Returns null when
 * the event is not ours either. Throws when pey cannot be asked (the webhook then answers 500 and
 * its receipt stays retryable).
 */
export async function handleCommerceEvent(db: DB, client: PeyClient, ev: Record<string, any>): Promise<{ outcomes: OrderOutcome[] } | null> {
  const meta = ev.metadata?.externalMetadata ?? ev.metadata ?? {};
  const find = (sql: string, v: unknown) => (typeof v === "string" && v ? (db.query(sql).get(v) as { id: string } | null)?.id ?? null : null);
  let id: string | null = null;
  let txIds: string[] = [];
  if (ev.type === "codi.qr.payment_received") {
    id = find("SELECT id FROM order_payments WHERE pey_qr_id = ?", ev.codiQrId);
    txIds = [String(ev.transactionId ?? "")];
  } else if (ev.type === "codi.pn.payment_received") {
    id = find("SELECT id FROM order_payments WHERE pey_transaction_id = ?", ev.transactionId);
    txIds = [String(ev.transactionId ?? "")];
  } else if (ev.type === "payment_link.status_updated") {
    id = find("SELECT id FROM order_payments WHERE pey_link_id = ?", ev.paymentLinkId);
    txIds = Array.isArray(ev.transactions) ? ev.transactions.map((t: any) => String(t?.transactionId ?? "")).filter(Boolean) : [];
    if (id && !txIds.length) return { outcomes: ["PENDING"] }; // PROCESSING: nothing paid yet
  }
  // A create call that timed out (UNKNOWN) is adopted only through our own metadata AND an UNKNOWN row.
  if (!id && typeof meta.order_payment_id === "string") {
    const r = db.query("SELECT id, status, method FROM order_payments WHERE id = ?").get(meta.order_payment_id) as { id: string; status: string; method: string } | null;
    if (r && r.status === "UNKNOWN") {
      db.transaction(() => {
        if (ev.type === "codi.qr.payment_received" && r.method === "QR") db.query("UPDATE order_payments SET pey_qr_id = ? WHERE id = ? AND pey_qr_id IS NULL").run(ev.codiQrId, r.id);
        if (ev.type === "codi.pn.payment_received" && r.method === "PN") db.query("UPDATE order_payments SET pey_transaction_id = ? WHERE id = ? AND pey_transaction_id IS NULL").run(ev.transactionId, r.id);
        if (ev.type === "payment_link.status_updated" && r.method === "LINK") db.query("UPDATE order_payments SET pey_link_id = ? WHERE id = ? AND pey_link_id IS NULL").run(ev.paymentLinkId, r.id);
      }).immediate();
      id = r.id;
    }
  }
  if (!id) return null;
  const outcomes: OrderOutcome[] = [];
  for (const t of txIds) outcomes.push(await verifyOrderTx(db, client, id, t));
  return { outcomes };
}

/** Buyer or merchant asks the server to re-check pey (lost webhook). Never trusts the caller's word. */
export async function refreshOrder(db: DB, cfg: PaymentsConfig, orderId: string, who: { token?: string | null; principal?: Principal | null }) {
  const client = requireClient(cfg);
  getOrder(db, orderId, who); // authorisation
  const pay = db.query("SELECT * FROM order_payments WHERE order_id = ? ORDER BY created_at DESC LIMIT 1").get(orderId) as Record<string, any> | null;
  if (pay) {
    if (pay.method === "PN" && pay.pey_transaction_id) await verifyOrderTx(db, client, pay.id, pay.pey_transaction_id);
    if (pay.method === "QR" && pay.pey_qr_id) for (const t of await client.listQrTransactions(pay.pey_qr_id)) if (t.status === "PAID") await verifyOrderTx(db, client, pay.id, t.id);
    if (pay.method === "LINK" && pay.pey_link_id) {
      const link = await client.getPaymentLink(pay.pey_link_id);
      for (const t of link?.transactions ?? []) await verifyOrderTx(db, client, pay.id, t.transactionId);
    }
  }
  db.transaction(() => expireStaleOrderPayments(db, orderId)).immediate();
  return getOrder(db, orderId, who);
}

/** Merchant cancels an unpaid order. A confirmed payment can never be cancelled here. */
export function cancelOrder(db: DB, p: Principal, orderId: string) {
  return db.transaction(() => {
    const o = loadOrder(db, orderId);
    if (canSee(db, o, { principal: p }) !== "MERCHANT") throw notFound("order not found");
    if (o.status !== "OPEN") throw conflict(`order is ${o.status}`, "INVALID_STATE");
    const live = db.query("SELECT 1 FROM order_payments WHERE order_id = ? AND status IN ('AWAITING_BANK','CONFIRMED')").get(orderId);
    if (live) throw conflict("a payment is being settled for this order", "INVALID_STATE");
    db.query("UPDATE orders SET status = 'CANCELLED', updated_at = ? WHERE id = ?").run(nowIso(), orderId);
    const siteRow = db.query("SELECT provider_id FROM sites WHERE id = ?").get(o.site_id) as { provider_id: string };
    releaseOrderInventoryInTx(db, o.site_id, orderId, p.userId);
    reverseOrderEntriesInTx(db, o.site_id, siteRow.provider_id, orderId, p.userId);
    appendEvent(db, { actor: p.userId, type: "order.cancelled", entity: "order", entityId: orderId });
    return getOrder(db, orderId, { principal: p });
  }).immediate();
}

/** Deterministic receipt for a paid order. */
export function orderReceipt(db: DB, orderId: string, who: { token?: string | null; principal?: Principal | null }) {
  const v = getOrder(db, orderId, who) as ReturnType<typeof publicView> & { payment: Record<string, any> | null };
  if (v.status !== "PAID" || !v.payment?.settlement) throw conflict("receipts exist only for paid orders", "INVALID_STATE");
  const receipt = {
    schema: "isymarket.order-receipt/v1",
    live: v.payment.live,
    order_id: v.id,
    store: v.store.slug,
    items: v.items,
    total_cents: v.total_cents,
    currency: "MXN",
    method: v.payment.method,
    payout_route: v.payment.payout_route,
    pey: { transaction_id: v.payment.settlement.transaction_id, payment_method: v.payment.settlement.payment_method, date_paid: v.payment.settlement.date_paid },
  };
  return { receipt, receipt_sha256: sha256Hex(canonical(receipt)) };
}
