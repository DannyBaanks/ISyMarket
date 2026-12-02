import { requireScope, type Principal } from "../core/auth";
import { appendEvent } from "../core/audit";
import type { DB } from "../core/db";
import { canonical, conflict, forbidden, invalid, MarketError, newId, notFound, nowIso } from "../core/util";
import { actsForProvider } from "../market/catalog";
import { BuildError, materializeSite } from "./build";
import { buildAppFiles, safeImageUrl, validateSpec, validSlug, type ProductRow, type SiteSpec } from "./sitegen";

/*
 Sites: a merchant (a provider) declares a site spec and a product list; ISyMarket materializes
 it with the vendored webbench and serves it under /s/<slug>/. Agents bound to the provider may
 edit drafts and products (site:write); publishing is a human act (site:publish).
*/

export const MAX_PRODUCTS = 200;

export function orderPathFor(slug: string) {
  return `/tienda/${slug}`;
}

function loadSite(db: DB, id: string) {
  const s = db.query("SELECT * FROM sites WHERE id = ?").get(id) as Record<string, any> | null;
  if (!s) throw notFound("site not found");
  return s;
}

function requireOwner(db: DB, p: Principal, site: Record<string, any>) {
  if (!actsForProvider(db, p, site.provider_id)) throw notFound("site not found");
}

function products(db: DB, siteId: string, onlyActive = true): ProductRow[] {
  return db
    .query(`SELECT sku, name, description, category, price_cents, image_url FROM site_products WHERE site_id = ? ${onlyActive ? "AND active = 1" : ""} ORDER BY position, sku`)
    .all(siteId) as ProductRow[];
}

export function createSite(db: DB, p: Principal, body: Record<string, unknown>) {
  requireScope(p, "site:write");
  const providerId = typeof body.provider_id === "string" ? body.provider_id : "";
  if (!providerId || !actsForProvider(db, p, providerId)) throw forbidden("you do not act for this provider");
  const slug = validSlug(body.slug);
  const spec = validateSpec(body);
  return db.transaction(() => {
    if (db.query("SELECT 1 FROM sites WHERE slug = ?").get(slug)) throw conflict("slug already taken", "SLUG_TAKEN");
    const id = newId("sit");
    const now = nowIso();
    db.query("INSERT INTO sites (id, provider_id, slug, spec, status, created_by, created_at, updated_at) VALUES (?,?,?,?,'DRAFT',?,?,?)").run(id, providerId, slug, canonical(spec), p.userId, now, now);
    appendEvent(db, { actor: p.userId, type: "site.created", entity: "site", entityId: id, data: { slug, provider_id: providerId } });
    return getSite(db, p, id);
  }).immediate();
}

export function updateSite(db: DB, p: Principal, id: string, body: Record<string, unknown>) {
  requireScope(p, "site:write");
  const spec = validateSpec(body);
  return db.transaction(() => {
    const s = loadSite(db, id);
    requireOwner(db, p, s);
    db.query("UPDATE sites SET spec = ?, updated_at = ? WHERE id = ?").run(canonical(spec), nowIso(), id);
    appendEvent(db, { actor: p.userId, type: "site.updated", entity: "site", entityId: id });
    return getSite(db, p, id);
  }).immediate();
}

/** Replace the whole product list (upsert by sku; skus not listed are deactivated, never deleted: orders reference them). */
export function setProducts(db: DB, p: Principal, id: string, body: Record<string, unknown>) {
  requireScope(p, "site:write");
  const list = body.products;
  if (!Array.isArray(list) || list.length > MAX_PRODUCTS) throw invalid(`products must be a list of at most ${MAX_PRODUCTS}`);
  const seen = new Set<string>();
  const rows = list.map((raw, i) => {
    const o = (raw ?? {}) as Record<string, unknown>;
    const sku = typeof o.sku === "string" ? o.sku.trim() : "";
    if (!/^[A-Za-z0-9_-]{1,32}$/.test(sku)) throw invalid(`products[${i}].sku: 1-32 of A-Z a-z 0-9 _ -`);
    if (seen.has(sku)) throw invalid(`duplicate sku ${sku}`);
    seen.add(sku);
    const price = o.price_cents;
    if (typeof price !== "number" || !Number.isInteger(price) || price < 100 || price > 10_000_000) throw invalid(`products[${i}].price_cents must be an integer 100..10000000`);
    const t = (v: unknown, f: string, max: number, min = 0) => {
      const s = typeof v === "string" ? v.trim() : v == null ? "" : null;
      if (s === null || s.length < min || s.length > max) throw invalid(`products[${i}].${f} must be text of ${min}-${max} characters`);
      return s;
    };
    return { sku, name: t(o.name, "name", 80, 1), description: t(o.description, "description", 600), category: t(o.category, "category", 40), price_cents: price, image_url: safeImageUrl(o.image_url, `products[${i}].image_url`) };
  });
  return db.transaction(() => {
    const s = loadSite(db, id);
    requireOwner(db, p, s);
    const now = nowIso();
    db.query("UPDATE site_products SET active = 0, updated_at = ? WHERE site_id = ?").run(now, id);
    for (const [pos, r] of rows.entries()) {
      db.query(
        `INSERT INTO site_products (id, site_id, sku, name, description, category, price_cents, image_url, active, position, created_at, updated_at)
         VALUES (?,?,?,?,?,?,?,?,1,?,?,?)
         ON CONFLICT (site_id, sku) DO UPDATE SET name = excluded.name, description = excluded.description, category = excluded.category,
           price_cents = excluded.price_cents, image_url = excluded.image_url, active = 1, position = excluded.position, updated_at = excluded.updated_at`,
      ).run(newId("prd"), id, r.sku, r.name, r.description, r.category, r.price_cents, r.image_url, pos, now, now);
    }
    appendEvent(db, { actor: p.userId, type: "site.products_set", entity: "site", entityId: id, data: { count: rows.length } });
    return { site_id: id, products: products(db, id) };
  }).immediate();
}

export function getSite(db: DB, p: Principal, id: string) {
  const s = loadSite(db, id);
  requireOwner(db, p, s);
  const files = db.query("SELECT path, mime, length(content) AS bytes, sha256 FROM site_files WHERE site_id = ? ORDER BY path").all(id);
  return { ...s, spec: JSON.parse(s.spec), products: products(db, id), files, url: `/s/${s.slug}/`, order_url: orderPathFor(s.slug) };
}

export function listMySites(db: DB, p: Principal) {
  const rows = db
    .query(
      `SELECT s.id, s.slug, s.status, s.provider_id, s.build_sha256, s.built_at, s.updated_at FROM sites s
       JOIN providers pr ON pr.id = s.provider_id WHERE pr.operator_user_id = ? ORDER BY s.created_at`,
    )
    .all(p.userId) as Array<Record<string, any>>;
  return rows.filter((r) => actsForProvider(db, p, r.provider_id));
}

/** Materialize and publish. A failed build leaves the previously published files untouched. */
export async function publishSite(db: DB, p: Principal, id: string) {
  requireScope(p, "site:publish");
  const s = loadSite(db, id);
  requireOwner(db, p, s);
  if (s.status === "SUSPENDED") throw conflict("site is suspended", "INVALID_STATE");
  const spec = JSON.parse(s.spec) as SiteSpec;
  const app = buildAppFiles(s.slug, spec, products(db, id), orderPathFor(s.slug));
  let built;
  try {
    built = await materializeSite(app.appId, app.files);
  } catch (e) {
    if (e instanceof BuildError) throw new MarketError(422, "BUILD_FAILED", e.message);
    throw e;
  }
  return db.transaction(() => {
    const cur = loadSite(db, id);
    if (cur.spec !== s.spec) throw conflict("the site changed while it was being built; publish again", "STALE_BUILD");
    db.query("DELETE FROM site_files WHERE site_id = ?").run(id);
    for (const f of built.files) db.query("INSERT INTO site_files (site_id, path, mime, content, sha256) VALUES (?,?,?,?,?)").run(id, f.path, f.mime, f.content, f.sha256);
    const now = nowIso();
    db.query("UPDATE sites SET status = 'PUBLISHED', build_sha256 = ?, built_at = ?, updated_at = ? WHERE id = ?").run(built.buildSha256, now, now, id);
    appendEvent(db, { actor: p.userId, type: "site.published", entity: "site", entityId: id, data: { build_sha256: built.buildSha256, files: built.files.length, ms: built.durationMs } });
    return getSite(db, p, id);
  }).immediate();
}

/**
 * Response headers for every materialized site file. `sandbox` without allow-same-origin gives the
 * page an opaque origin: its scripts cannot read ISyMarket's storage, cookies or API responses,
 * even though it is served from the same host. Links still navigate (to the order page).
 */
export const SITE_CSP =
  "sandbox allow-scripts allow-popups allow-popups-to-escape-sandbox allow-top-navigation-by-user-activation; " +
  "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src https: http: data:; font-src data:; " +
  "connect-src 'none'; form-action 'none'; frame-ancestors 'none'; base-uri 'none'";

export function servePublicFile(db: DB, slug: string, path: string): Response | null {
  const s = db.query("SELECT id, status FROM sites WHERE slug = ?").get(slug) as { id: string; status: string } | null;
  if (!s || s.status !== "PUBLISHED") return null;
  const f = db.query("SELECT mime, content, sha256 FROM site_files WHERE site_id = ? AND path = ?").get(s.id, path || "index.html") as
    | { mime: string; content: Uint8Array; sha256: string }
    | null;
  if (!f) return null;
  return new Response(Buffer.from(f.content), {
    headers: {
      "content-type": f.mime,
      "content-security-policy": SITE_CSP,
      "x-content-type-options": "nosniff",
      "referrer-policy": "no-referrer",
      "cross-origin-opener-policy": "same-origin",
      etag: `"${f.sha256.slice(0, 32)}"`,
      "cache-control": "no-cache",
    },
  });
}

/** Public catalog for the order page: only published sites, only active products, server prices. */
export function publicCatalog(db: DB, slug: string) {
  const s = db.query("SELECT id, slug, spec, status FROM sites WHERE slug = ?").get(slug) as Record<string, any> | null;
  if (!s || s.status !== "PUBLISHED") throw notFound("store not found");
  const spec = JSON.parse(s.spec) as SiteSpec;
  return { slug: s.slug, name: spec.name, tagline: spec.tagline, accent: spec.accent, site_url: `/s/${s.slug}/`, products: products(db, s.id) };
}
