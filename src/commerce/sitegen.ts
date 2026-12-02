import { readFileSync } from "node:fs";
import { join } from "node:path";
import { invalid } from "../core/util";

/*
 Site spec -> webbench app (manifest + content contracts), written as JSON (valid YAML).

 Everything a merchant types becomes TEXT in a contract; the vendored materializer escapes text
 when it renders. What this module guards is what the materializer passes through as attribute
 values: links (only https:, http:, mailto:, tel:, wa.me, or our own /tienda/ path), colours
 (only #rrggbb) and the theme (only the vendored templates). A site can never point a link at
 javascript: or inject CSS through a theme token.
*/

export const VENDOR_DIR = join(import.meta.dir, "../../vendor/webbench");
const THEME_DIR = join(VENDOR_DIR, "lab/capabilities/theme/templates");
export const THEMES = ["conversion", "clean-commerce", "minimal", "dark", "editorial-luxury", "industrial-retail", "technical-dark"] as const;
export type ThemeName = (typeof THEMES)[number];

export interface SiteSpec {
  name: string;
  tagline: string;
  about: string;
  theme: ThemeName;
  accent: string | null;
  contact: { whatsapp: string; phone: string; email: string; address: string };
  faq: Array<{ q: string; a: string }>;
}

export interface ProductRow {
  sku: string;
  name: string;
  description: string;
  category: string;
  price_cents: number;
  image_url: string;
}

/**
 * Merchant text. Control characters are dropped. "<!--" is refused: the materializer escapes "</"
 * in the JSON it inlines into <script>, but "<!--<script>" inside script data would make the
 * browser swallow the real </script> and break (deface) the page.
 */
export const siteText = (v: unknown, field: string, max: number, min = 0): string => {
  if (v === undefined || v === null) v = "";
  if (typeof v !== "string") throw invalid(`${field} must be a string`);
  const t = v.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, "").trim();
  if (t.length < min || t.length > max) throw invalid(`${field} must be ${min}-${max} characters`);
  if (t.includes("<!--")) throw invalid(`${field} must not contain "<!--"`);
  return t;
};
const text = siteText;

export const SLUG_RE = /^[a-z0-9](?:[a-z0-9-]{1,38}[a-z0-9])$/;
const RESERVED = new Set(["admin", "api", "v1", "mcp", "www", "tienda", "pedido", "caja", "static", "assets", "isymarket", "pey", "codi"]);

export function validSlug(v: unknown): string {
  const s = text(v, "slug", 40, 3).toLowerCase();
  if (!SLUG_RE.test(s) || RESERVED.has(s)) throw invalid("slug: 3-40 of a-z, 0-9 and '-', not reserved");
  return s;
}

/** Only https/http images; data:, javascript:, protocol-relative and anything else are refused. */
export function safeImageUrl(v: unknown, field: string): string {
  const s = text(v, field, 500);
  if (!s) return "";
  let u: URL;
  try {
    u = new URL(s);
  } catch {
    throw invalid(`${field} must be an absolute https URL`);
  }
  if (u.protocol !== "https:" && u.protocol !== "http:") throw invalid(`${field} must be an http(s) URL`);
  return u.toString();
}

export function validateSpec(body: Record<string, unknown>): SiteSpec {
  const theme = (body.theme ?? "conversion") as string;
  if (!(THEMES as readonly string[]).includes(theme)) throw invalid(`theme must be one of ${THEMES.join(", ")}`);
  const accentRaw = body.accent ?? null;
  if (accentRaw !== null && (typeof accentRaw !== "string" || !/^#[0-9a-fA-F]{6}$/.test(accentRaw))) throw invalid("accent must be #rrggbb");
  const c = (body.contact ?? {}) as Record<string, unknown>;
  if (typeof c !== "object" || Array.isArray(c)) throw invalid("contact must be an object");
  const digits = (v: unknown, f: string) => {
    const d = text(v, f, 20).replace(/[\s()-]/g, "");
    if (d && !/^\+?[0-9]{10,13}$/.test(d)) throw invalid(`${f} must be a phone number`);
    return d;
  };
  const email = text(c.email, "contact.email", 120);
  if (email && !/^[^\s@<>"']+@[^\s@<>"']+\.[a-z]{2,}$/i.test(email)) throw invalid("contact.email is not an email address");
  const faqIn = body.faq ?? [];
  if (!Array.isArray(faqIn) || faqIn.length > 12) throw invalid("faq must be a list of at most 12 items");
  return {
    name: text(body.name, "name", 60, 2),
    tagline: text(body.tagline, "tagline", 160),
    about: text(body.about, "about", 800),
    theme: theme as ThemeName,
    accent: accentRaw as string | null,
    contact: { whatsapp: digits(c.whatsapp, "contact.whatsapp"), phone: digits(c.phone, "contact.phone"), email, address: text(c.address, "contact.address", 160) },
    faq: faqIn.map((f, i) => {
      const o = (f ?? {}) as Record<string, unknown>;
      return { q: text(o.q, `faq[${i}].q`, 160, 1), a: text(o.a, `faq[${i}].a`, 600, 1) };
    }),
  };
}

function loadTheme(name: ThemeName): Record<string, string> {
  const raw = Bun.YAML.parse(readFileSync(join(THEME_DIR, `${name}.iesy`), "utf8")) as { Tokens?: Record<string, unknown> };
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(raw.Tokens ?? {})) {
    // Vendored tokens are trusted, but only plain values pass: no braces or semicolons in CSS.
    if (/^[a-z0-9-]+$/.test(k) && typeof v === "string" && !/[{};<>]/.test(v)) out[k] = v;
    else if (/^[a-z0-9-]+$/.test(k) && typeof v === "number") out[k] = String(v);
  }
  return out;
}

const es = (s: string) => ({ es: s });
const contract = (o: Record<string, unknown>) => JSON.stringify({ Version: "0.1", Status: "Published", Layer: "Content", ...o }, null, 1);

/**
 * Build the webbench app for one site. `orderPath` is the market's own order page for this site
 * (e.g. /tienda/<slug>); every "buy" link on the materialized site points there.
 */
export function buildAppFiles(slug: string, spec: SiteSpec, products: ProductRow[], orderPath: string): { appId: string; files: Record<string, string> } {
  const appId = "site_" + slug.replaceAll("-", "_");
  const tokens = loadTheme(spec.theme);
  if (spec.accent) tokens["color-accent"] = spec.accent;
  const sections: string[] = [];
  const files: Record<string, string> = {};

  files["theme/site.iesy"] = JSON.stringify({ Identity: `${appId}.theme`, Layer: "Content", Capability: "theme", Tokens: tokens }, null, 1);
  files["content/seo.iesy"] = contract({ Identity: `${appId}.seo`, Capability: "seo", Content: { title: es(spec.name), description: es(spec.tagline || spec.name) } });

  files["content/hero.iesy"] = contract({
    Identity: `${appId}.hero`, Capability: "section", Representation: "hero", Anchor: "inicio",
    Content: {
      eyebrow: es("Pedidos en línea · Pago con CoDi"), title: es(spec.name), tagline: es(spec.tagline),
      cta: es("Hacer pedido"), cta_href: orderPath, cta_target: "_top",
      cta2: es(products.length ? "Ver productos" : "Contacto"), cta2_href: products.length ? "#productos" : "#contacto", cta2_target: "_self",
      logo: "favicon.svg", art: "", badge: es("Cobro directo al negocio por CoDi"),
    },
  });
  sections.push("content/hero.iesy");

  if (products.length) {
    files["content/products.iesy"] = contract({
      Identity: `${appId}.products`, Capability: "product_catalog", Representation: "grid", Anchor: "productos", Nav: es("Productos"),
      Content: {
        heading: es("Productos"), subheading: es("Elige y paga con CoDi desde tu banco"),
        products: products.map((p) => ({
          id: p.sku, name: p.name, price: p.price_cents / 100, currency: "MXN", category: p.category || "General",
          image: p.image_url, short_description: p.description.slice(0, 140), description: p.description,
          url: `${orderPath}?sku=${encodeURIComponent(p.sku)}`,
        })),
      },
    });
    sections.push("content/products.iesy");
  }

  if (spec.about) {
    files["content/about.iesy"] = contract({
      Identity: `${appId}.about`, Capability: "collection", Representation: "accordion", Anchor: "nosotros", Nav: es("Nosotros"),
      Content: { eyebrow: es("Nosotros"), title: es(spec.name), items: [{ q: es("¿Quiénes somos?"), a: es(spec.about) }] },
    });
    sections.push("content/about.iesy");
  }

  if (spec.faq.length) {
    files["content/faq.iesy"] = contract({
      Identity: `${appId}.faq`, Capability: "collection", Representation: "accordion", Anchor: "preguntas", Nav: es("Preguntas"),
      Content: { eyebrow: es("Dudas"), title: es("Preguntas frecuentes"), items: spec.faq.map((f) => ({ q: es(f.q), a: es(f.a) })) },
    });
    sections.push("content/faq.iesy");
  }

  const channels: Array<Record<string, unknown>> = [{ kind: es("Pedido"), value: "Pedir y pagar con CoDi", href: orderPath }];
  if (spec.contact.whatsapp) channels.push({ kind: es("WhatsApp"), value: spec.contact.whatsapp, href: `https://wa.me/${spec.contact.whatsapp.replace(/^\+/, "")}` });
  if (spec.contact.phone) channels.push({ kind: es("Teléfono"), value: spec.contact.phone, href: `tel:${spec.contact.phone}` });
  if (spec.contact.email) channels.push({ kind: es("Correo"), value: spec.contact.email, href: `mailto:${spec.contact.email}` });
  files["content/contact.iesy"] = contract({
    Identity: `${appId}.contact`, Capability: "action", Representation: "contact", Anchor: "contacto", Nav: es("Contacto"),
    Content: { eyebrow: es("Contacto"), title: es("¿Hablamos?"), subtitle: es(spec.contact.address || "Escríbenos o haz tu pedido en línea"), channels, note: es("Los pagos van directo a la cuenta del negocio. ISyMarket no guarda tu dinero.") },
  });
  sections.push("content/contact.iesy");

  files["app.manifest.iesy"] = JSON.stringify(
    {
      Identity: `app.${appId}`, Version: "0.1", Status: "Published", Layer: "Application", Laboratory: "web",
      Brand: spec.name, Logo: "favicon.svg", Language: { default: "es", supported: ["es"] },
      Theme: "theme/site.iesy", Seo: "content/seo.iesy", Layout: "single_page",
      Pages: [{ slug: "index", sections }],
      Footer: { line: es(`${spec.name} — sitio creado con ISyMarket`), meta: "Materializado por ISyCo Web Laboratory (webbench)" },
    },
    null,
    1,
  );
  return { appId, files };
}
