import { artisticDemo } from "./template-preview-data";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { requireScope, type Principal } from "../core/auth";
import { appendEvent } from "../core/audit";
import type { DB } from "../core/db";
import { canonical, conflict, invalid, notFound, sha256Hex } from "../core/util";
import { actsForProvider } from "../market/catalog";
import {
  ASSET_ROLES,
  commitDocumentInTx,
  compileDocumentToHtml,
  DOCUMENT_SCHEMA,
  getSiteDocument,
  validateDocument,
  validateTokens,
  type AssetRole,
  type DocNode,
  type DocumentIR,
} from "./document";
import { buildSiteCsp, sanitizeSafeCss } from "../core/sanitize";
import { orderPathFor } from "./sites";
import { siteText, type ProductRow, type SiteSpec } from "./sitegen";

/*
 Template Library v1 — Declarative, versioned registry & discovery engine.

 - Separates technical fixtures (`templates/fixtures/`) from ChatGPT's 20 final templates
   (`templates/contributions/`) and reserved slots (`templates/slots.json`).
 - No absolute paths in catalog artifacts; every template carries a deterministic SHA-256.
 - Applying a template instantiates its DocumentIR onto the site draft while 100% preserving
   server-owned commercial data (products, SKUs, prices, variants, shipping, payments, orders,
   tenant identity). Applying never publishes; published versions remain reproducible forever.
*/

export const TEMPLATE_SCHEMA = "isymarket.template/v1" as const;
export const TEMPLATES_ROOT = join(import.meta.dir, "../../templates");

export type TemplateStatus = "RESERVED" | "TECHNICAL_FIXTURE" | "PUBLISHED";

export interface TemplateAssetDecl {
  slot: string;
  role: AssetRole;
  required: boolean;
  fallback: string;
  license: string;
  provenance: string;
}

export interface TemplateManifest {
  schema: typeof TEMPLATE_SCHEMA;
  id: string;
  revision: string;
  status: TemplateStatus;
  title: string;
  description: string;
  sector: string;
  aesthetic_tags: string[];
  layout_kind: string;
  capabilities: string[];
  slots: string[];
  tokens: Record<string, string>;
  breakpoints: DocumentIR["breakpoints"];
  assets: TemplateAssetDecl[];
  requirements: { min_products: number; supports_variants: boolean; supports_shipping: boolean };
  compatibility: { document_schema: typeof DOCUMENT_SCHEMA; min_engine: string };
  preview_refs: { desktop: string; mobile: string };
  fallbacks: { missing_product_image: string; missing_logo: string };
  template_css?: string;
  document?: DocumentIR;
  sha256: string;
  source_relpath: string;
}

export interface CompactTemplateCard {
  id: string;
  revision: string;
  status: TemplateStatus;
  title: string;
  description: string;
  sector: string;
  aesthetic_tags: string[];
  layout_kind: string;
  capabilities: string[];
  preview_refs: { desktop: string; mobile: string };
  sha256: string;
}

const TEMPLATE_ID_RE = /^[a-z0-9][a-z0-9_-]{2,48}$/;
const SEMVER_RE = /^[0-9]+\.[0-9]+\.[0-9]+$/;
const REL_PATH_RE = /^[a-zA-Z0-9_./-]{1,180}$/;

function safeRelPath(v: unknown, field: string): string {
  const s = siteText(v, field, 180);
  if (!s) return "";
  if (s.startsWith("/") || s.includes("..") || s.includes("\\") || !REL_PATH_RE.test(s)) {
    throw invalid(`${field} must be a safe relative path (no absolute paths or '..')`);
  }
  return s;
}

export function validateTemplateManifest(raw: unknown, sourceRelpath: string): TemplateManifest {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) throw invalid("template manifest must be an object");
  const t = raw as Record<string, unknown>;
  if (t.schema !== TEMPLATE_SCHEMA) throw invalid(`template.schema must be ${TEMPLATE_SCHEMA}`);
  const id = String(t.id ?? "");
  if (!TEMPLATE_ID_RE.test(id)) throw invalid(`template.id invalid: ${id}`);
  const revision = String(t.revision ?? "");
  if (!SEMVER_RE.test(revision)) throw invalid(`template.revision must be semver (e.g. 1.0.0)`);
  const status = String(t.status ?? "") as TemplateStatus;
  if (!["RESERVED", "TECHNICAL_FIXTURE", "PUBLISHED"].includes(status)) throw invalid(`template.status invalid: ${status}`);

  const title = siteText(t.title, "template.title", 80, 2);
  const description = siteText(t.description, "template.description", 320, 4);
  const sector = siteText(t.sector, "template.sector", 40, 2).toLowerCase();
  const layoutKind = siteText(t.layout_kind, "template.layout_kind", 40, 2);

  const strList = (v: unknown, f: string, max: number) => {
    if (!Array.isArray(v) || v.length > max) throw invalid(`${f} must be a list of at most ${max}`);
    return v.map((x, i) => siteText(x, `${f}[${i}]`, 40, 1));
  };
  const aesthetic_tags = strList(t.aesthetic_tags ?? [], "template.aesthetic_tags", 12);
  const capabilities = strList(t.capabilities ?? [], "template.capabilities", 16);
  const slots = strList(t.slots ?? [], "template.slots", 24);
  const tokens = validateTokens(t.tokens ?? {});

  const assetsIn = Array.isArray(t.assets) ? t.assets : [];
  if (assetsIn.length > 24) throw invalid("template.assets exceeds 24 entries");
  const assets: TemplateAssetDecl[] = assetsIn.map((a, i) => {
    const o = (a ?? {}) as Record<string, unknown>;
    const role = String(o.role ?? "placeholder");
    if (!(ASSET_ROLES as readonly string[]).includes(role)) throw invalid(`template.assets[${i}].role invalid`);
    return {
      slot: siteText(o.slot, `template.assets[${i}].slot`, 40, 1),
      role: role as AssetRole,
      required: Boolean(o.required),
      fallback: siteText(o.fallback ?? "placeholder", `template.assets[${i}].fallback`, 40),
      license: siteText(o.license ?? "MERCHANT_OR_GENERATED", `template.assets[${i}].license`, 80, 1),
      provenance: siteText(o.provenance ?? "local", `template.assets[${i}].provenance`, 160, 1),
    };
  });

  const reqIn = (t.requirements ?? {}) as Record<string, unknown>;
  const compIn = (t.compatibility ?? {}) as Record<string, unknown>;
  const prevIn = (t.preview_refs ?? {}) as Record<string, unknown>;
  const fbIn = (t.fallbacks ?? {}) as Record<string, unknown>;

  const templateCss =
    typeof t.template_css === "string" && t.template_css.trim()
      ? sanitizeSafeCss(t.template_css, "template.template_css", 16000)
      : undefined;

  let document: DocumentIR | undefined;
  if (status !== "RESERVED") {
    const rawDoc = t.document && typeof t.document === "object" && !Array.isArray(t.document) && templateCss && !(t.document as Record<string, unknown>).template_css
      ? { ...(t.document as Record<string, unknown>), template_css: templateCss }
      : t.document;
    document = validateDocument(rawDoc);
  }
  const breakpoints = document?.breakpoints ?? {
    desktop: { container_max: "1200px", columns: 3, padding: "24px" },
    mobile: { container_max: "100%", columns: 1, padding: "16px" },
  };

  const base = {
    schema: TEMPLATE_SCHEMA,
    id,
    revision,
    status,
    title,
    description,
    sector,
    aesthetic_tags,
    layout_kind: layoutKind,
    capabilities,
    slots,
    tokens,
    breakpoints,
    assets,
    requirements: {
      min_products: Number.isInteger(reqIn.min_products) ? Number(reqIn.min_products) : 0,
      supports_variants: reqIn.supports_variants !== false,
      supports_shipping: reqIn.supports_shipping !== false,
    },
    compatibility: {
      document_schema: DOCUMENT_SCHEMA,
      min_engine: siteText(compIn.min_engine ?? "1.0.0", "template.compatibility.min_engine", 20, 1),
    },
    preview_refs: {
      desktop: safeRelPath(prevIn.desktop ?? "", "template.preview_refs.desktop"),
      mobile: safeRelPath(prevIn.mobile ?? "", "template.preview_refs.mobile"),
    },
    fallbacks: {
      missing_product_image: siteText(fbIn.missing_product_image ?? "named_placeholder", "template.fallbacks.missing_product_image", 40),
      missing_logo: siteText(fbIn.missing_logo ?? "brand_monogram", "template.fallbacks.missing_logo", 40),
    },
    ...(templateCss ? { template_css: templateCss } : {}),
    ...(document ? { document } : {}),
    source_relpath: safeRelPath(sourceRelpath, "source_relpath"),
  };

  return { ...base, sha256: sha256Hex(canonical(base)) };
}

interface SlotDef {
  slot: number;
  id: string;
  sector: string;
  suggested_title: string;
  status: string;
}

/** Load all templates dynamically from disk (contributions, fixtures, reserved slots, and external template dirs). */
export function loadTemplateRegistry(rootDir = TEMPLATES_ROOT, extraDirs: string[] = []): {
  templates: TemplateManifest[];
  byId: Map<string, TemplateManifest>;
  counts: { total: number; published: number; reserved: number; technical_fixtures: number };
} {
  const byId = new Map<string, TemplateManifest>();

  // 1. Load contributed final templates (ChatGPT's 20)
  const contribDir = join(rootDir, "contributions");
  if (existsSync(contribDir)) {
    for (const entry of readdirSync(contribDir, { withFileTypes: true }).sort((a, b) => (a.name < b.name ? -1 : 1))) {
      if (!entry.isDirectory()) continue;
      const fp = join(contribDir, entry.name, "template.json");
      if (!existsSync(fp)) continue;
      const raw = JSON.parse(readFileSync(fp, "utf8"));
      const manifest = validateTemplateManifest(raw, `templates/contributions/${entry.name}/template.json`);
      byId.set(manifest.id, manifest);
    }
  }

  // 2. Load reserved slots (only when not yet fulfilled in contributions/)
  const slotsPath = join(rootDir, "slots.json");
  if (existsSync(slotsPath)) {
    const parsed = JSON.parse(readFileSync(slotsPath, "utf8")) as { slots?: SlotDef[] };
    for (const sl of parsed.slots ?? []) {
      if (byId.has(sl.id)) continue;
      const manifest = validateTemplateManifest(
        {
          schema: TEMPLATE_SCHEMA,
          id: sl.id,
          revision: "0.0.0",
          status: "RESERVED",
          title: sl.suggested_title,
          description: `Slot reservado #${String(sl.slot).padStart(2, "0")} para plantilla de ${sl.suggested_title} (pendiente de implementación artística).`,
          sector: sl.sector,
          aesthetic_tags: [sl.sector, "reserved"],
          layout_kind: "pending",
          capabilities: ["product_grid", "variants", "shipping_rules"],
          slots: ["header", "hero", "product_grid", "contact", "footer"],
          tokens: {},
          assets: [],
          preview_refs: { desktop: "", mobile: "" },
        },
        "templates/slots.json",
      );
      byId.set(manifest.id, manifest);
    }
  }

  // 3. Load technical fixtures (explicitly tagged TECHNICAL_FIXTURE; never counted as final 20)
  const fixDir = join(rootDir, "fixtures");
  if (existsSync(fixDir)) {
    for (const entry of readdirSync(fixDir, { withFileTypes: true }).sort((a, b) => (a.name < b.name ? -1 : 1))) {
      if (!entry.isDirectory()) continue;
      const fp = join(fixDir, entry.name, "template.json");
      if (!existsSync(fp)) continue;
      const raw = JSON.parse(readFileSync(fp, "utf8"));
      const manifest = validateTemplateManifest(raw, `templates/fixtures/${entry.name}/template.json`);
      byId.set(manifest.id, manifest);
    }
  }

  // 4. Load external third-party template directories (via extraDirs or ISYMARKET_TEMPLATES_DIR)
  const envDirs = (process.env.ISYMARKET_TEMPLATES_DIR ?? "")
    .split(":")
    .map((s) => s.trim())
    .filter(Boolean);
  for (const dir of [...envDirs, ...extraDirs]) {
    if (!existsSync(dir)) continue;
    const directFp = join(dir, "template.json");
    if (existsSync(directFp)) {
      const raw = JSON.parse(readFileSync(directFp, "utf8"));
      const manifest = validateTemplateManifest(raw, `external/${raw?.id ?? "template"}/template.json`);
      byId.set(manifest.id, manifest);
      continue;
    }
    for (const entry of readdirSync(dir, { withFileTypes: true }).sort((a, b) => (a.name < b.name ? -1 : 1))) {
      if (!entry.isDirectory()) continue;
      const fp = join(dir, entry.name, "template.json");
      if (!existsSync(fp)) continue;
      const raw = JSON.parse(readFileSync(fp, "utf8"));
      const manifest = validateTemplateManifest(raw, `external/${entry.name}/template.json`);
      byId.set(manifest.id, manifest);
    }
  }

  const templates = [...byId.values()];
  const published = templates.filter((x) => x.status === "PUBLISHED").length;
  const reserved = templates.filter((x) => x.status === "RESERVED").length;
  const technical_fixtures = templates.filter((x) => x.status === "TECHNICAL_FIXTURE").length;
  return { templates, byId, counts: { total: templates.length, published, reserved, technical_fixtures } };
}

export function toCompactCard(t: TemplateManifest): CompactTemplateCard {
  return {
    id: t.id,
    revision: t.revision,
    status: t.status,
    title: t.title,
    description: t.description,
    sector: t.sector,
    aesthetic_tags: t.aesthetic_tags,
    layout_kind: t.layout_kind,
    capabilities: t.capabilities,
    preview_refs: t.preview_refs,
    sha256: t.sha256,
  };
}

/** Compact discovery list with sector/style/status filters and pagination (never dumps full HTML/IR). */
export function listTemplates(opts: {
  sector?: string;
  style?: string;
  status?: string;
  include_fixtures?: boolean;
  limit?: number;
  offset?: number;
} = {}) {
  const reg = loadTemplateRegistry();
  let list = reg.templates;
  if (opts.include_fixtures === false) {
    list = list.filter((t) => t.status !== "TECHNICAL_FIXTURE");
  }
  if (opts.status) {
    const st = opts.status.toUpperCase();
    list = list.filter((t) => t.status === st);
  }
  if (opts.sector) {
    const q = opts.sector.trim().toLowerCase();
    list = list.filter((t) => t.sector.includes(q) || t.title.toLowerCase().includes(q));
  }
  if (opts.style) {
    const q = opts.style.trim().toLowerCase();
    list = list.filter((t) => t.aesthetic_tags.some((tag) => tag.toLowerCase().includes(q)) || t.layout_kind.toLowerCase().includes(q));
  }
  const offset = Math.max(0, Number.isInteger(opts.offset) ? Number(opts.offset) : 0);
  const limit = Math.max(1, Math.min(50, Number.isInteger(opts.limit) ? Number(opts.limit) : 25));
  const slice = list.slice(offset, offset + limit).map(toCompactCard);
  return {
    schema: "isymarket.template-catalog/v1",
    counts: reg.counts,
    total_matched: list.length,
    offset,
    limit,
    templates: slice,
  };
}

/** Detailed template metadata (without raw HTML dump). */
export function getTemplateDetails(templateId: string) {
  const reg = loadTemplateRegistry();
  const t = reg.byId.get(templateId);
  if (!t) throw notFound(`template ${templateId} not found`);
  const { document: _doc, ...meta } = t;
  return {
    ...meta,
    instantiable: Boolean(t.document && t.status !== "RESERVED"),
    node_count: t.document ? countNodes(t.document.root) : 0,
  };
}

function countNodes(n: DocNode): number {
  return 1 + (n.children ?? []).reduce((acc, c) => acc + countNodes(c), 0);
}

/** Default anonymized fixture products for reproducible template previews (zero personal data). */
const PREVIEW_FIXTURE_SPEC: SiteSpec = {
  name: "Tienda Demo ISyMarket",
  tagline: "Vista previa reproducible con catálogo de ejemplo",
  about: "Esta vista previa usa productos de ejemplo sin datos personales.",
  theme: "clean-commerce",
  accent: null,
  contact: { whatsapp: "", phone: "", email: "", address: "Ciudad de México" },
  faq: [{ q: "¿Cómo funciona el pago?", a: "Cobro directo al comercio mediante pey / CoDi." }],
};

const PREVIEW_FIXTURE_PRODUCTS: ProductRow[] = [
  {
    sku: "DEMO-01",
    name: "Artículo de ejemplo 1",
    description: "Descripción breve de muestra para validar tipografía y tarjetas.",
    category: "Destacados",
    price_cents: 12000,
    image_url: "",
    variants: [{ label: "Opción", options: ["Estándar", "Especial"] }],
    shippable: true,
  },
  {
    sku: "DEMO-02",
    name: "Artículo de ejemplo 2",
    description: "Segunda tarjeta de muestra para verificar la cuadrícula responsiva.",
    category: "Destacados",
    price_cents: 24500,
    image_url: "",
    shippable: true,
  },
  {
    sku: "DEMO-03",
    name: "Artículo de ejemplo 3",
    description: "Tercera pieza de ejemplo disponible solo para recoger en tienda.",
    category: "Temporada",
    price_cents: 8500,
    image_url: "",
    shippable: false,
  },
];

/** Render a standalone reproducible HTML preview of a template (optionally hydrated with a merchant's read-only catalog). */
export function renderTemplatePreviewHtml(
  templateId: string,
  override?: { spec: SiteSpec; products: ProductRow[]; orderPath: string },
): { html: string; sha256: string; template: TemplateManifest } {
  const reg = loadTemplateRegistry();
  const tpl = reg.byId.get(templateId);
  if (!tpl) throw notFound(`template ${templateId} not found`);
  if (!tpl.document || tpl.status === "RESERVED") {
    throw conflict(`template ${templateId} is RESERVED and not yet implemented`, "TEMPLATE_RESERVED");
  }
  const demo = override ? undefined : artisticDemo(tpl, PREVIEW_FIXTURE_SPEC);
  const spec = override?.spec ?? demo?.spec ?? PREVIEW_FIXTURE_SPEC;
  const products = override?.products ?? demo?.products ?? PREVIEW_FIXTURE_PRODUCTS;
  const orderPath = override?.orderPath ?? "/tienda/demo";
  const hydrated = hydrateTemplateForSpec(tpl.document, spec);
  const html = compileDocumentToHtml(hydrated, spec, products, orderPath, {
    animations: spec.animations,
    allowTrustedDemoImages: !override && Boolean(demo),
  });
  return { html, sha256: sha256Hex(html), template: tpl };
}

/** Read only canonical, registered preview screenshots; never resolve user paths. */
export function serveTemplateThumbnail(templateId: string, viewport: "desktop" | "mobile"): Response {
  const tpl = loadTemplateRegistry().byId.get(templateId);
  if (!tpl || tpl.status === "RESERVED") throw notFound("template thumbnail not found");
  const group = tpl.status === "TECHNICAL_FIXTURE" ? "fixtures" : "contributions";
  const path = join(TEMPLATES_ROOT, group, tpl.id, `preview_${viewport}.png`);
  if (!existsSync(path)) throw notFound("template thumbnail not found");
  return new Response(Bun.file(path), { headers: {
    "content-type": "image/png", "x-content-type-options": "nosniff", "cache-control": "no-cache"
  } });
}

export function serveTemplatePreview(templateId: string): Response {
  const { html, sha256 } = renderTemplatePreviewHtml(templateId);
  return new Response(html, {
    headers: {
      "content-type": "text/html; charset=utf-8",
      "content-security-policy": buildSiteCsp(html),
      "x-content-type-options": "nosniff",
      "referrer-policy": "no-referrer",
      etag: `"${sha256.slice(0, 32)}"`,
      "cache-control": "no-store",
    },
  });
}

const SECTOR_SYNONYMS: Record<string, string[]> = {
  cafe: ["cafe", "cafeteria", "espresso", "latte", "barista", "grano", "tostador", "bebidas", "coffee"],
  panaderia: ["pan", "panaderia", "masa madre", "horno", "croissant", "baguette", "bolleria", "panes"],
  streetwear: ["streetwear", "urbano", "tenis", "sneakers", "sudadera", "gorra", "drop", "hype", "calle", "ropa urbana"],
  abarrotes: ["abarrotes", "tiendita", "miscelanea", "despensa", "super", "comestibles", "esquina"],
  joyeria: ["joyeria", "joyas", "anillo", "collar", "aretes", "plata", "oro", "lujo", "accesorios"],
  restaurante: ["restaurante", "comida", "tacos", "cocina", "menu", "taqueria", "fonda", "bistro", "platos", "hamburguesas", "pizza"],
  electronica: ["electronica", "tech", "tecnologia", "gadgets", "audifonos", "computo", "consola", "teclado", "bocina", "celular"],
  moda: ["moda", "ropa", "boutique", "vestidos", "coleccion", "editorial", "prendas", "bolsos", "fashion"],
  floreria: ["floreria", "flores", "ramos", "botanica", "plantas", "arreglos", "jardin"],
  cosmetica: ["cosmetica", "skincare", "piel", "belleza", "crema", "jabon", "suero", "maquillaje", "cuidado"],
  libreria: ["libreria", "libros", "lectura", "editorial", "novela", "cuadernos", "revista"],
  papeleria: ["papeleria", "libretas", "lapices", "plumones", "oficina", "escolar", "diseno", "arte"],
  mascotas: ["mascotas", "perros", "gatos", "veterinaria", "correa", "croquetas", "pet"],
  ferreteria: ["ferreteria", "herramientas", "taller", "construccion", "taladro", "industrial", "suministros"],
  muebles: ["muebles", "interiorismo", "hogar", "decoracion", "sillon", "mesa", "lampara", "arquitectura"],
  artesanias: ["artesanias", "artesanal", "barro", "textil", "hecho a mano", "ceramica", "oaxaca", "oficio"],
  reposteria: ["reposteria", "pasteles", "pasteleria", "postres", "galletas", "dulces", "cupcakes", "tartas"],
  deporte: ["deporte", "outdoor", "fitness", "gym", "senderismo", "mochila", "correr", "camping", "atletico"],
  bienestar: ["bienestar", "spa", "yoga", "velas", "masaje", "holistico", "terapia", "salud", "relajacion"],
  mercado_local: ["mercado", "productores", "organico", "verduras", "fruta", "miel", "local", "rancho", "campo"],
};

function normSearch(s: string): string {
  return s
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9\s_]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/** Rank PUBLISHED templates for a merchant's business description so Studio can render 1-click visual cards in chat. */
export function recommendTemplates(query: string, opts?: { sector?: string; limit?: number }) {
  const reg = loadTemplateRegistry();
  const published = reg.templates.filter((t) => t.status === "PUBLISHED");
  const limit = Math.max(1, Math.min(8, Number(opts?.limit ?? 4) || 4));
  const qNorm = normSearch(`${query || ""} ${opts?.sector || ""}`);
  const tokens = qNorm.split(" ").filter((t) => t.length >= 2);

  const scored = published.map((t) => {
    let score = 0;
    const sectorNorm = normSearch(t.sector);
    const hay = normSearch(`${t.id} ${t.title} ${t.description} ${t.sector} ${t.aesthetic_tags.join(" ")}`);
    const syns = SECTOR_SYNONYMS[t.sector] ?? [];

    if (opts?.sector && normSearch(opts.sector) === sectorNorm) score += 20;
    for (const syn of syns) {
      if (qNorm.includes(syn)) score += syn.includes(" ") ? 14 : 10;
    }
    for (const tok of tokens) {
      if (sectorNorm === tok) score += 12;
      else if (hay.includes(tok)) score += 4;
    }
    return { t, score };
  });

  scored.sort((a, b) => b.score - a.score || a.t.id.localeCompare(b.t.id));
  const picks = scored.slice(0, limit).map(({ t, score }) => ({
    id: t.id,
    revision: t.revision,
    status: t.status,
    title: t.title,
    description: t.description,
    sector: t.sector,
    aesthetic_tags: t.aesthetic_tags,
    layout_kind: t.layout_kind,
    thumbnail_url: `/v1/templates/${encodeURIComponent(t.id)}/thumbnail/desktop`,
    preview_url: `/v1/templates/${encodeURIComponent(t.id)}/preview`,
    relevance_score: score,
  }));

  return {
    query: query.trim(),
    total_published: published.length,
    templates: picks,
  };
}

/** Hydrate a template's DocumentIR with the merchant's existing brand text/logo/contact while keeping template layout/tokens. */
function hydrateTemplateForSpec(tplDoc: DocumentIR, spec: SiteSpec): DocumentIR {
  const doc: DocumentIR = JSON.parse(JSON.stringify(tplDoc));
  doc.root.props.title = spec.name;
  const walk = (n: DocNode) => {
    if (n.type === "header") {
      n.props.brand = spec.name;
      if (spec.logo_url) n.props.logo_url = spec.logo_url;
    } else if (n.type === "hero") {
      n.props.title = spec.name;
      if (spec.tagline) n.props.tagline = spec.tagline;
    } else if (n.type === "text" && (n.id === "about_section" || n.id === "story_section") && spec.about) {
      n.props.body = spec.about;
    } else if (n.type === "contact") {
      n.props.whatsapp = spec.contact.whatsapp;
      n.props.phone = spec.contact.phone;
      n.props.email = spec.contact.email;
      n.props.address = spec.contact.address;
    } else if (n.type === "footer") {
      n.props.line = `${spec.name} — tienda creada con ISyMarket`;
    }
    for (const c of n.children ?? []) walk(c);
  };
  walk(doc.root);
  return validateDocument(doc);
}

/**
 * Instantiate a template onto a site's editable draft document.
 * Strictly draft-only (requires site:write, never publishes).
 * Preserves 100% of commercial data: products, SKUs, prices, variants, shipping, payments, orders, tenant identity.
 */
export function applyTemplateToSite(
  db: DB,
  p: Principal,
  siteId: string,
  body: Record<string, unknown>,
) {
  requireScope(p, "site:write");
  const templateId = typeof body.template_id === "string" ? body.template_id.trim() : "";
  if (!templateId) throw invalid("template_id is required");
  const reg = loadTemplateRegistry();
  const tpl = reg.byId.get(templateId);
  if (!tpl) throw notFound(`template ${templateId} not found`);
  if (!tpl.document || tpl.status === "RESERVED") {
    throw conflict(`template ${templateId} is RESERVED and cannot be applied yet`, "TEMPLATE_RESERVED");
  }

  return db.transaction(() => {
    const s = db.query("SELECT * FROM sites WHERE id = ?").get(siteId) as Record<string, any> | null;
    if (!s || !actsForProvider(db, p, s.provider_id)) throw notFound("site not found");
    const cur = getSiteDocument(db, p, siteId);
    const expectedRevision = body.expected_revision === undefined ? undefined : Number(body.expected_revision);
    if (expectedRevision !== undefined && (!Number.isInteger(expectedRevision) || expectedRevision < 0)) {
      throw invalid("expected_revision must be a non-negative integer");
    }
    if (expectedRevision !== undefined && expectedRevision !== cur.revision) {
      throw conflict(`document revision mismatch: expected ${expectedRevision}, current is ${cur.revision}`, "REVISION_CONFLICT");
    }

    const spec = JSON.parse(s.spec) as SiteSpec;
    const nextDoc = hydrateTemplateForSpec(tpl.document!, spec);
    nextDoc.template_id = tpl.id;
    nextDoc.template_revision = tpl.revision;
    if (tpl.template_css && !nextDoc.template_css) nextDoc.template_css = tpl.template_css;

    const diff = {
      previous_template_id: cur.template_id,
      next_template_id: tpl.id,
      next_template_revision: tpl.revision,
      previous_doc_sha256: cur.doc_sha256,
      commercial_data_preserved: true,
      published: false,
    };

    const meta = commitDocumentInTx(db, p, siteId, nextDoc, {
      expectedRevision,
      opSummary: `template.apply(${tpl.id}@${tpl.revision})`,
      diff,
    });
    appendEvent(db, {
      actor: p.userId,
      type: "site.template_applied",
      entity: "site",
      entityId: siteId,
      data: { template_id: tpl.id, template_revision: tpl.revision, revision: meta.revision },
    });
    return {
      site_id: siteId,
      template_id: tpl.id,
      template_revision: tpl.revision,
      revision: meta.revision,
      cursor_rev: meta.cursor_rev,
      can_undo: meta.cursor_rev > 1,
      can_redo: false,
      diff,
      doc_sha256: meta.doc_sha256,
      note: "Plantilla aplicada al borrador sin alterar productos, precios, variantes ni envíos. Compila la vista previa y publica cuando estés listo.",
    };
  }).immediate();
}

export function previewTemplateForSite(
  db: DB,
  p: Principal | null,
  siteId: string | null,
  templateId: string,
  publicUrl?: string | null,
) {
  let override: { spec: SiteSpec; products: ProductRow[]; orderPath: string } | undefined;
  if (siteId && p) {
    requireScope(p, "site:read");
    const s = db.query("SELECT * FROM sites WHERE id = ?").get(siteId) as Record<string, any> | null;
    if (!s || !actsForProvider(db, p, s.provider_id)) throw notFound("site not found");
    const spec = JSON.parse(s.spec) as SiteSpec;
    const prods = db
      .query("SELECT sku, name, description, category, price_cents, image_url, video_url, variants, shippable, kind, condition FROM site_products WHERE site_id = ? AND active = 1 ORDER BY position, sku")
      .all(siteId) as Array<Record<string, any>>;
    override = {
      spec,
      products: prods.map((r) => ({
        sku: r.sku,
        name: r.name,
        description: r.description,
        category: r.category,
        price_cents: r.price_cents,
        image_url: r.image_url,
        ...(r.variants && r.variants !== "[]" ? { variants: JSON.parse(r.variants) } : {}),
        ...(r.shippable === 0 ? { shippable: false } : {}),
        ...(r.kind === "SERVICE" ? { kind: "SERVICE" as const } : {}),
        ...(r.condition === "USED" ? { condition: "USED" as const } : {}),
        ...(r.video_url ? { video_url: r.video_url } : {}),
      })),
      orderPath: orderPathFor(s.slug, publicUrl),
    };
  }
  const { sha256, template } = renderTemplatePreviewHtml(templateId, override);
  return {
    template_id: template.id,
    revision: template.revision,
    status: template.status,
    title: template.title,
    preview_url: `/v1/templates/${encodeURIComponent(template.id)}/preview`,
    preview_refs: template.preview_refs,
    preview_html_sha256: sha256,
  };
}
