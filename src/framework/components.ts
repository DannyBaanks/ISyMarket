import { invalid } from "../core/util";
import { setDocumentComponentRenderer, productVideoHtml } from "../commerce/document";
import type { BuildMode } from "../commerce/design_engine";
import type { ProductRow, SiteSpec } from "../commerce/sitegen";

/*
 Component SDK v1 (`isymarket.component/v1`) — Extensible, declarative component registry.

 Third-party developers and templates can register custom components without modifying ISyMarket
 core. Every rendered component output is passed through the strict HTML allowlist sanitizer in
 `document.ts` (zero script injection, zero event handlers, zero arbitrary network exfiltration).
*/

export const COMPONENT_SCHEMA = "isymarket.component/v1" as const;
const COMPONENT_ID_RE = /^(@[a-z0-9_-]{1,32}\/)?[a-z0-9][a-z0-9_-]{1,48}$/;
const SEMVER_RE = /^[0-9]+\.[0-9]+\.[0-9]+$/;

export type PropFieldType = "string" | "number" | "boolean" | "string_list";

export interface ComponentPropSpec {
  type: PropFieldType;
  label: string;
  required?: boolean;
  default?: string | number | boolean | string[];
  max_length?: number;
  enum?: readonly string[];
}

export interface ComponentRenderContext {
  spec: SiteSpec;
  products: ProductRow[];
  orderPath: string;
  childrenHtml: string;
}

export interface ComponentManifest {
  schema: typeof COMPONENT_SCHEMA;
  id: string;
  version: string;
  title: string;
  description: string;
  category: "marketing" | "trust" | "catalog" | "social" | "layout" | "custom";
  min_profile: BuildMode;
  visual_editable: boolean;
  commerce_bindings: readonly ("products" | "order_path" | "shipping" | "brand")[];
  required_capabilities: readonly string[];
  props_schema: Record<string, ComponentPropSpec>;
  default_props: Record<string, unknown>;
  render: (props: Record<string, unknown>, ctx: ComponentRenderContext) => string;
}

export type PublicComponentMeta = Omit<ComponentManifest, "render">;

function esc(s: unknown): string {
  return String(s ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function fmtMxn(cents: number): string {
  return new Intl.NumberFormat("es-MX", { style: "currency", currency: "MXN" }).format(cents / 100);
}

export function validateComponentProps(
  manifest: Pick<ComponentManifest, "id" | "props_schema" | "default_props">,
  rawProps: Record<string, unknown>,
): Record<string, unknown> {
  const out: Record<string, unknown> = { ...manifest.default_props };
  for (const [key, spec] of Object.entries(manifest.props_schema)) {
    const val = rawProps[key];
    if (val === undefined || val === null) {
      if (spec.required && out[key] === undefined) {
        throw invalid(`component ${manifest.id}: missing required prop '${key}'`);
      }
      continue;
    }
    if (spec.type === "string") {
      const s = String(val).trim();
      const max = spec.max_length ?? 400;
      if (s.length > max) throw invalid(`component ${manifest.id}: prop '${key}' exceeds ${max} chars`);
      if (spec.enum && !spec.enum.includes(s)) {
        throw invalid(`component ${manifest.id}: prop '${key}' must be one of ${spec.enum.join(", ")}`);
      }
      out[key] = s;
    } else if (spec.type === "number") {
      const n = Number(val);
      if (!Number.isFinite(n)) throw invalid(`component ${manifest.id}: prop '${key}' must be a number`);
      out[key] = n;
    } else if (spec.type === "boolean") {
      out[key] = Boolean(val);
    } else if (spec.type === "string_list") {
      if (!Array.isArray(val) || val.length > 12) {
        throw invalid(`component ${manifest.id}: prop '${key}' must be an array of at most 12 strings`);
      }
      out[key] = val.map((x) => String(x ?? "").trim().slice(0, spec.max_length ?? 160)).filter(Boolean);
    }
  }
  return out;
}

class ComponentRegistryImpl {
  private readonly items = new Map<string, ComponentManifest>();

  register(manifest: ComponentManifest): PublicComponentMeta {
    if (manifest.schema !== COMPONENT_SCHEMA) {
      throw invalid(`component.schema must be ${COMPONENT_SCHEMA}`);
    }
    if (!COMPONENT_ID_RE.test(manifest.id)) {
      throw invalid(`invalid component id: ${manifest.id}`);
    }
    if (!SEMVER_RE.test(manifest.version)) {
      throw invalid(`component version must be semver: ${manifest.version}`);
    }
    if (typeof manifest.render !== "function") {
      throw invalid(`component ${manifest.id} must provide a render function`);
    }
    this.items.set(manifest.id, manifest);
    return this.toPublicMeta(manifest);
  }

  unregister(id: string): boolean {
    return this.items.delete(id);
  }

  get(id: string): ComponentManifest | undefined {
    return this.items.get(id);
  }

  has(id: string): boolean {
    return this.items.has(id);
  }

  list(filter?: { category?: ComponentManifest["category"]; profile?: BuildMode }): PublicComponentMeta[] {
    let arr = [...this.items.values()];
    if (filter?.category) arr = arr.filter((c) => c.category === filter.category);
    if (filter?.profile) {
      const order: BuildMode[] = ["editorial", "storefront", "spa", "showcase_3d"];
      const maxIdx = order.indexOf(filter.profile);
      if (maxIdx >= 0) arr = arr.filter((c) => order.indexOf(c.min_profile) <= maxIdx);
    }
    return arr.map((c) => this.toPublicMeta(c));
  }

  render(componentId: string, rawProps: Record<string, unknown>, ctx: ComponentRenderContext): string | null {
    const manifest = this.items.get(componentId);
    if (!manifest) return null;
    const safeProps = validateComponentProps(manifest, rawProps ?? {});
    return manifest.render(safeProps, ctx);
  }

  private toPublicMeta(m: ComponentManifest): PublicComponentMeta {
    const { render: _render, ...meta } = m;
    return meta;
  }
}

export const ComponentRegistry = new ComponentRegistryImpl();

// ------------------------------------------------------------------ Built-in Framework Components

const BUILTIN_COMPONENTS: ComponentManifest[] = [
  {
    schema: COMPONENT_SCHEMA,
    id: "@isymarket/promo-banner",
    version: "1.0.0",
    title: "Banner promocional",
    description: "Franja destacada de oferta o aviso comercial con botón directo al pedido.",
    category: "marketing",
    min_profile: "editorial",
    visual_editable: true,
    commerce_bindings: ["order_path"],
    required_capabilities: [],
    props_schema: {
      badge: { type: "string", label: "Etiqueta", max_length: 40, default: "PROMOCIÓN" },
      headline: { type: "string", label: "Titular", required: true, max_length: 140, default: "Envío gratis en pedidos mayores a 499.00 MXN" },
      subcopy: { type: "string", label: "Detalle", max_length: 220, default: "Válido hoy en tienda en línea con pago directo sin comisiones ocultas." },
      cta_label: { type: "string", label: "Botón", max_length: 40, default: "Aprovechar ahora" },
    },
    default_props: {
      badge: "PROMOCIÓN",
      headline: "Envío gratis en pedidos mayores a 499.00 MXN",
      subcopy: "Válido hoy en tienda en línea con pago directo sin comisiones ocultas.",
      cta_label: "Aprovechar ahora",
    },
    render: (p, ctx) =>
      `<div class="ism-promo">` +
      `<div class="ism-promo-copy">` +
      (p.badge ? `<span class="ism-promo-badge">${esc(p.badge)}</span>` : "") +
      `<h3>${esc(p.headline)}</h3>` +
      (p.subcopy ? `<p class="ism-muted">${esc(p.subcopy)}</p>` : "") +
      `</div>` +
      `<a class="ism-btn" href="${esc(ctx.orderPath)}" target="_top">${esc(p.cta_label || "Hacer pedido")}</a>` +
      `</div>`,
  },
  {
    schema: COMPONENT_SCHEMA,
    id: "@isymarket/trust-badges",
    version: "1.0.0",
    title: "Sellos de confianza",
    description: "Cuadrícula de garantías comerciales (pago directo CoDi, recolección local, atención personalizada).",
    category: "trust",
    min_profile: "editorial",
    visual_editable: true,
    commerce_bindings: ["shipping", "brand"],
    required_capabilities: [],
    props_schema: {
      heading: { type: "string", label: "Título", max_length: 80, default: "Compra con total confianza" },
      items: {
        type: "string_list",
        label: "Garantías",
        max_length: 120,
        default: [
          "Pago directo vía pey / CoDi sin intermediarios",
          "Preparación fresca y confirmación inmediata",
          "Recolección en tienda o entrega a domicilio",
        ],
      },
    },
    default_props: {
      heading: "Compra con total confianza",
      items: [
        "Pago directo vía pey / CoDi sin intermediarios",
        "Preparación fresca y confirmación inmediata",
        "Recolección en tienda o entrega a domicilio",
      ],
    },
    render: (p) => {
      const items = Array.isArray(p.items) ? (p.items as string[]) : [];
      const cards = items
        .map(
          (item, i) =>
            `<div class="ism-trust-card">` +
            `<strong class="ism-trust-kicker">0${i + 1} · GARANTÍA</strong>` +
            `<p>${esc(item)}</p></div>`,
        )
        .join("");
      return `<div class="ism-comp-stack">${p.heading ? `<h2>${esc(p.heading)}</h2>` : ""}<div class="ism-trust-grid">${cards}</div></div>`;
    },
  },
  {
    schema: COMPONENT_SCHEMA,
    id: "@isymarket/testimonial-strip",
    version: "1.0.0",
    title: "Reseñas de clientes",
    description: "Tira editorial con testimonios verificables del negocio.",
    category: "social",
    min_profile: "editorial",
    visual_editable: true,
    commerce_bindings: ["brand"],
    required_capabilities: [],
    props_schema: {
      heading: { type: "string", label: "Título", max_length: 80, default: "Lo que dicen nuestros clientes" },
      quotes: {
        type: "string_list",
        label: "Testimonios",
        max_length: 220,
        default: [
          "Excelente atención y productos de primera calidad. Volveré a pedir sin duda.",
          "El pago con CoDi fue rapidísimo y mi pedido llegó perfecto.",
        ],
      },
    },
    default_props: {
      heading: "Lo que dicen nuestros clientes",
      quotes: [
        "Excelente atención y productos de primera calidad. Volveré a pedir sin duda.",
        "El pago con CoDi fue rapidísimo y mi pedido llegó perfecto.",
      ],
    },
    render: (p) => {
      const quotes = Array.isArray(p.quotes) ? (p.quotes as string[]) : [];
      const cards = quotes.map((q) => `<blockquote class="ism-quote-card">“${esc(q)}”</blockquote>`).join("");
      return `<div class="ism-comp-stack">${p.heading ? `<h2>${esc(p.heading)}</h2>` : ""}<div class="ism-quotes-grid">${cards}</div></div>`;
    },
  },
  {
    schema: COMPONENT_SCHEMA,
    id: "@isymarket/collection-spotlight",
    version: "1.0.0",
    title: "Colección destacada",
    description: "Muestra automáticamente hasta 3 productos destacados de una categoría del catálogo real del comercio.",
    category: "catalog",
    min_profile: "storefront",
    visual_editable: true,
    commerce_bindings: ["products", "order_path"],
    required_capabilities: [],
    props_schema: {
      heading: { type: "string", label: "Título de colección", max_length: 80, default: "Selección destacada" },
      category: { type: "string", label: "Categoría (vacío = todos)", max_length: 40, default: "" },
      max_items: { type: "number", label: "Máximo productos", default: 3 },
    },
    default_props: {
      heading: "Selección destacada",
      category: "",
      max_items: 3,
    },
    render: (p, ctx) => {
      const cat = String(p.category ?? "").trim().toLowerCase();
      const max = Math.max(1, Math.min(6, Number(p.max_items) || 3));
      const matched = (cat ? ctx.products.filter((x) => (x.category || "").toLowerCase().includes(cat)) : ctx.products).slice(0, max);
      const list = matched.length ? matched : ctx.products.slice(0, max);
      if (!list.length) {
        return `<div class="ism-text-block"><p class="ism-muted">Agrega productos al catálogo para mostrar esta colección.</p></div>`;
      }
      const cards = list
        .map(
          (prod) =>
            `<article class="ism-spotlight-card">` +
            (prod.image_url ? `<img class="ism-prod-img" src="${esc(prod.image_url)}" alt="${esc(prod.name)}">` : "") +
            `<div class="ism-spotlight-head"><strong>${esc(prod.name)}</strong><span class="ism-price">${esc(fmtMxn(prod.price_cents))}</span></div>` +
            (prod.description ? `<p class="ism-muted">${esc(prod.description)}</p>` : "") +
            productVideoHtml(prod) +
            `<a class="ism-btn-sm" href="${esc(ctx.orderPath)}?sku=${encodeURIComponent(prod.sku)}" target="_top">Pedir</a>` +
            `</article>`,
        )
        .join("");
      return `<div class="ism-comp-stack"><h2>${esc(p.heading || "Selección destacada")}</h2><div class="ism-spotlight-grid">${cards}</div></div>`;
    },
  },
];

for (const c of BUILTIN_COMPONENTS) ComponentRegistry.register(c);

// Connect ComponentRegistry to DocumentIR compiler automatically on module load
setDocumentComponentRenderer((componentId, props, ctx) => ComponentRegistry.render(componentId, props, ctx));
