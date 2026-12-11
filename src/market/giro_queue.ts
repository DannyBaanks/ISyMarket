/**
 * Cola interna de giros sin clasificación automática clara.
 *
 * Cuando CoDIA no puede clasificar el giro declarado con una coincidencia clara,
 * el resumen muestra «Clasificación pendiente de revisión», la persona confirma su
 * giro (las palabras del giro SIEMPRE mandan) y el caso se registra aquí, asociado
 * a la tienda, para que el equipo de ISyMarket lo revise.
 *
 * Reglas (decisión de despi):
 *  - No se reutiliza un giro parecido como si fuera confirmado.
 *  - No se autoaprueban categorías globales: la categoría/subcategoría nueva sólo
 *    existe cuando el equipo la aprueba explícitamente.
 *  - El giro del usuario jamás se renombra «Varios».
 *  - Las solicitudes se agrupan por giro normalizado: la decisión se toma una vez
 *    por giro y se reutiliza en futuros casos con el mismo giro.
 *  - Se conservan el candado de giros restringidos y la revisión previa a publicar.
 */
import { requireScope, type Principal } from "../core/auth";
import { appendEvent } from "../core/audit";
import type { DB } from "../core/db";
import { CATEGORIES } from "../web/taxonomy.js";
import { actsForProvider } from "./catalog";
import { invalid, newId, notFound, nowIso } from "../core/util";

export interface GiroRequestRow {
  id: string;
  site_id: string;
  giro: string;
  giro_norm: string;
  status: "PENDIENTE" | "RESUELTA";
  category_id: string | null;
  subcategory_id: string | null;
  new_label: string | null;
  decided_by: string | null;
  created_at: string;
  decided_at: string | null;
}

/** Normalización compartida con el navegador (minúsculas, sin acentos ni signos). */
export function normGiro(value: string): string {
  return String(value || "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9\sñ]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function ownSite(db: DB, p: Principal, siteId: string): { id: string; provider_id: string } {
  const site = db.query("SELECT id, provider_id FROM sites WHERE id = ?").get(siteId) as { id: string; provider_id: string } | null;
  if (!site || !actsForProvider(db, p, site.provider_id)) throw notFound("site not found");
  return site;
}

/**
 * Registra (una vez por tienda+giro) la solicitud de revisión. La llama el navegador
 * al crear la página, cuando la clasificación quedó pendiente.
 */
export function requestGiroReview(db: DB, p: Principal, siteId: string, body: Record<string, unknown>) {
  requireScope(p, "site:write");
  ownSite(db, p, siteId);
  const giro = String(body.giro ?? "").trim();
  if (giro.length < 2 || giro.length > 120) throw invalid("el giro declarado son las palabras del negocio (2-120)");
  const giroNorm = normGiro(giro);
  return db.transaction(() => {
    const existing = db
      .query("SELECT * FROM giro_requests WHERE site_id = ? AND giro_norm = ? AND status = 'PENDIENTE' ORDER BY created_at LIMIT 1")
      .get(siteId, giroNorm) as GiroRequestRow | undefined;
    if (existing) return { id: existing.id, status: existing.status, giro_norm: existing.giro_norm, reused: true };
    // Si el equipo ya decidió este giro antes, la decisión se reutiliza: no se vuelve a encolar.
    // Se deja constancia en la tienda nueva con el estado resuelto, para que su dueño lo vea.
    const decided = db
      .query("SELECT * FROM giro_requests WHERE giro_norm = ? AND status = 'RESUELTA' AND (category_id IS NOT NULL OR new_label IS NOT NULL) ORDER BY decided_at DESC LIMIT 1")
      .get(giroNorm) as GiroRequestRow | undefined;
    if (decided) {
      const id = newId("gir");
      const at = nowIso();
      db.query(
        "INSERT INTO giro_requests (id, site_id, giro, giro_norm, status, category_id, subcategory_id, new_label, decided_by, created_at, decided_at) VALUES (?,?,?,?, 'RESUELTA', ?,?,?,?,?,?)",
      ).run(id, siteId, decided.giro, giroNorm, decided.category_id, decided.subcategory_id, decided.new_label, decided.decided_by, at, at);
      appendEvent(db, { actor: p.userId, type: "giro.decision_reused", entity: "giro_request", entityId: id, data: { site_id: siteId, giro_norm: giroNorm, from: decided.id } });
      return { id, status: "RESUELTA" as const, giro_norm: giroNorm, reused: true };
    }
    const id = newId("gir");
    db.query(
      "INSERT INTO giro_requests (id, site_id, giro, giro_norm, status, created_at) VALUES (?,?,?,?,'PENDIENTE',?)",
    ).run(id, siteId, giro, giroNorm, nowIso());
    appendEvent(db, { actor: p.userId, type: "giro.requested", entity: "giro_request", entityId: id, data: { site_id: siteId, giro_norm: giroNorm } });
    return { id, status: "PENDIENTE" as const, giro_norm: giroNorm, reused: false };
  }).immediate();
}

/** La tienda consulta el estado de su propia solicitud. */
export function getSiteGiroRequest(db: DB, p: Principal, siteId: string) {
  requireScope(p, "site:read");
  ownSite(db, p, siteId);
  const row = db.query("SELECT * FROM giro_requests WHERE site_id = ? ORDER BY created_at DESC LIMIT 1").get(siteId) as GiroRequestRow | undefined;
  return row ? publicRow(row) : null;
}

function publicRow(r: GiroRequestRow) {
  return {
    id: r.id,
    site_id: r.site_id,
    giro: r.giro,
    giro_norm: r.giro_norm,
    status: r.status,
    category_id: r.category_id,
    subcategory_id: r.subcategory_id,
    new_label: r.new_label,
    created_at: r.created_at,
    decided_at: r.decided_at,
  };
}

/** Bandeja del equipo: solicitudes agrupadas por giro normalizado (una revisión por giro). */
export function listGiroRequests(db: DB, p: Principal, status?: string) {
  requireScope(p, "giro:review");
  const where = status === "PENDIENTE" || status === "RESUELTA" ? "WHERE status = ?" : "";
  const args = status && where ? [status] : [];
  const rows = db.query(`SELECT * FROM giro_requests ${where} ORDER BY created_at`).all(...args) as GiroRequestRow[];
  const groups = new Map<string, { giro_norm: string; giro: string; pendientes: number; resueltas: number; sites: string[]; category_id: string | null; subcategory_id: string | null; new_label: string | null }>();
  for (const r of rows) {
    const g = groups.get(r.giro_norm) ?? {
      giro_norm: r.giro_norm, giro: r.giro, pendientes: 0, resueltas: 0,
      sites: [], category_id: r.category_id, subcategory_id: r.subcategory_id, new_label: r.new_label,
    };
    if (r.status === "PENDIENTE") g.pendientes++;
    else g.resueltas++;
    if (!g.sites.includes(r.site_id)) g.sites.push(r.site_id);
    groups.set(r.giro_norm, g);
  }
  return { grupos: [...groups.values()] };
}

/**
 * Decisión del equipo para un giro normalizado: asignar categoría/subcategoría
 * existente o aprobar una etiqueta nueva (global, explícita). La decisión queda
 * reutilizable para futuros casos del mismo giro.
 */
export function decideGiro(db: DB, p: Principal, body: Record<string, unknown>) {
  requireScope(p, "giro:review");
  const giroNorm = normGiro(String(body.giro ?? ""));
  if (!giroNorm) throw invalid("indica el giro normalizado a resolver");
  const categoryId = typeof body.category_id === "string" ? body.category_id : null;
  const subcategoryId = typeof body.subcategory_id === "string" ? body.subcategory_id : null;
  const newLabel = typeof body.new_label === "string" ? body.new_label.trim().slice(0, 60) : null;
  if (!categoryId && !newLabel) throw invalid("asigna una categoría existente o aprueba una etiqueta nueva");
  let subcategoryOk = false;
  const category = categoryId ? CATEGORIES.find((c) => c.id === categoryId) : null;
  if (categoryId && !category) throw invalid("categoría inexistente en la taxonomía compartida");
  if (subcategoryId) {
    subcategoryOk = Boolean(category?.subcategories.some((s) => s.id === subcategoryId));
    if (!subcategoryOk) throw invalid("subcategoría inexistente para esa categoría");
  }
  return db.transaction(() => {
    const pending = db.query("SELECT id FROM giro_requests WHERE giro_norm = ? AND status = 'PENDIENTE'").all(giroNorm) as { id: string }[];
    if (!pending.length) throw notFound("no hay solicitudes pendientes para ese giro");
    const at = nowIso();
    for (const row of pending) {
      db.query(
        "UPDATE giro_requests SET status = 'RESUELTA', category_id = ?, subcategory_id = ?, new_label = ?, decided_by = ?, decided_at = ? WHERE id = ?",
      ).run(categoryId, subcategoryId, newLabel, p.userId, at, row.id);
      appendEvent(db, {
        actor: p.userId,
        type: "giro.decided",
        entity: "giro_request",
        entityId: row.id,
        data: { giro_norm: giroNorm, category_id: categoryId, subcategory_id: subcategoryId, new_label: newLabel },
      });
    }
    return { giro_norm: giroNorm, resueltas: pending.length, category_id: categoryId, subcategory_id: subcategoryId, new_label: newLabel };
  }).immediate();
}

/** Decisión reutilizable para un giro (la consulta el resumen de futuros borradores). */
export function lookupGiroDecision(db: DB, giroRaw: string) {
  const giroNorm = normGiro(giroRaw);
  if (!giroNorm) throw invalid("indica el giro");
  const row = db
    .query("SELECT * FROM giro_requests WHERE giro_norm = ? AND status = 'RESUELTA' AND (category_id IS NOT NULL OR new_label IS NOT NULL) ORDER BY decided_at DESC LIMIT 1")
    .get(giroNorm) as GiroRequestRow | undefined;
  if (!row) return null;
  const category = row.category_id ? CATEGORIES.find((c) => c.id === row.category_id) || null : null;
  const subcategory = category && row.subcategory_id ? category.subcategories.find((s) => s.id === row.subcategory_id) || null : null;
  return {
    giro: row.giro,
    giro_norm: row.giro_norm,
    category_id: category?.id ?? null,
    category_label: category?.label ?? null,
    subcategory_id: subcategory?.id ?? null,
    subcategory_label: subcategory?.label ?? null,
    new_label: row.new_label,
  };
}
