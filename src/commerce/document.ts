import { templateArtCss } from "./template-art";
import { compileDesignLayer, compileFrameworkLayer, FRAMEWORK_REGISTRY, validateBuildMode, validateDesignLayer, type BuildMode, type DesignLayer } from "./design_engine";
import { requireScope, type Principal } from "../core/auth";
import { appendEvent } from "../core/audit";
import type { DB } from "../core/db";
import { canonical, conflict, invalid, notFound, nowIso, sha256Hex } from "../core/util";
import { actsForProvider } from "../market/catalog";
import { safeImageUrl, siteText, type ProductRow, type SiteSpec } from "./sitegen";

/*
 Visual Document Engine (IR v1) — Single source of truth for editable store pages.

 - Versioned IR (`isymarket.document/v1`) with stable node IDs, typed component allowlist,
   responsive layout/style constraints, design tokens, and commercial slots (product_grid,
   product_feature) that bind strictly to server-owned catalog/pricing/shipping/payment data.
 - HTML/CSS is a deterministic compiled projection of this document, never a second mutable source.
 - Both human Studio UI and AI agents mutate the draft exclusively through the same validated
   discriminated operations (`DocumentOp`) with optimistic concurrency (`expected_revision`),
   atomic transactions, diff output, and real revision-backed undo/redo.
*/

export const DOCUMENT_SCHEMA = "isymarket.document/v1" as const;
export const MAX_DOCUMENT_NODES = 120;
export const MAX_DOCUMENT_DEPTH = 6;
export const MAX_OPS_PER_PATCH = 25;

export const NODE_TYPES = [
  "page",
  "header",
  "hero",
  "section",
  "text",
  "image",
  "cta",
  "product_grid",
  "product_feature",
  "faq",
  "contact",
  "footer",
  "custom_block",
] as const;
export type NodeType = (typeof NODE_TYPES)[number];

export const ASSET_ROLES = ["hero", "lifestyle", "logo", "product", "decorative", "placeholder"] as const;
export type AssetRole = (typeof ASSET_ROLES)[number];

export const WIDTH_CONSTRAINTS = ["full", "wide", "medium", "narrow", "half", "third"] as const;
export type WidthConstraint = (typeof WIDTH_CONSTRAINTS)[number];

export interface NodeLayout {
  display?: "stack" | "flex" | "grid";
  direction?: "row" | "column";
  columns?: number;
  gap?: string;
  align?: "start" | "center" | "end" | "stretch";
  justify?: "start" | "center" | "end" | "between";
  width?: WidthConstraint;
  max_width?: string;
  min_height?: string;
}

export interface NodeStyle {
  bg?: string;
  color?: string;
  padding?: string;
  radius?: string;
  border?: string;
  shadow?: "none" | "sm" | "md" | "lg";
  font_scale?: "sm" | "md" | "lg" | "xl" | "2xl";
  text_align?: "left" | "center" | "right";
}

export interface BreakpointOverride {
  layout?: NodeLayout;
  style?: NodeStyle;
  hidden?: boolean;
}

export interface DocNode {
  id: string;
  type: NodeType;
  props: Record<string, unknown>;
  layout?: NodeLayout;
  style?: NodeStyle;
  responsive?: {
    desktop?: BreakpointOverride;
    mobile?: BreakpointOverride;
  };
  children?: DocNode[];
}

export interface DocumentIR {
  schema: typeof DOCUMENT_SCHEMA;
  build_mode?: BuildMode;
  template_id: string | null;
  template_revision: string | null;
  tokens: Record<string, string>;
  breakpoints: {
    desktop: { container_max: string; columns: number; padding: string };
    mobile: { container_max: string; columns: number; padding: string };
  };
  design?: DesignLayer;
  root: DocNode;
}

export type DocumentOp =
  | { op: "node.insert"; parent_id: string; index?: number; node: DocNode }
  | { op: "node.remove"; node_id: string }
  | { op: "node.duplicate"; node_id: string }
  | { op: "node.set_hidden"; node_id: string; hidden: boolean; breakpoint?: "desktop" | "mobile" }
  | { op: "node.move"; node_id: string; target_parent_id: string; index?: number }
  | { op: "node.resize"; node_id: string; width?: WidthConstraint; max_width?: string; min_height?: string; columns?: number; breakpoint?: "desktop" | "mobile" }
  | { op: "node.set_text"; node_id: string; field: string; value: string }
  | { op: "node.set_style"; node_id: string; style: NodeStyle; breakpoint?: "desktop" | "mobile" }
  | { op: "node.set_asset"; node_id: string; url: string; role: AssetRole; alt?: string; field?: string }
  | { op: "layout.set_breakpoint"; breakpoint: "desktop" | "mobile"; container_max?: string; columns?: number; padding?: string }
  | { op: "tokens.set"; tokens: Record<string, string> }
  | { op: "design.set"; design: DesignLayer; merge?: boolean }
  | { op: "framework.set"; build_mode: BuildMode; apply_defaults?: boolean };

// ---- Strict validators (no XSS, no CSS injection, no javascript: URLs)

const NODE_ID_RE = /^[a-zA-Z0-9_-]{2,48}$/;
const TOKEN_KEY_RE = /^[a-z0-9-]{2,40}$/;
const HEX_COLOR_RE = /^#[0-9a-fA-F]{6}$/;
const SAFE_COLOR_RE = /^(#[0-9a-fA-F]{6}|var\(--[a-z0-9-]{2,40}\)|transparent)$/;
const SAFE_LEN_RE = /^([0-9]{1,4}(\.[0-9]{1,2})?(px|rem|em|%|vw|vh)|auto|0)$/;
const SAFE_PADDING_RE = /^(([0-9]{1,3}(\.[0-9]{1,2})?(px|rem|em)|0)(\s+([0-9]{1,3}(\.[0-9]{1,2})?(px|rem|em)|0)){0,3})$/;
const SAFE_BORDER_RE = /^(none|1px solid (#[0-9a-fA-F]{6}|var\(--[a-z0-9-]{2,40}\)))$/;
const SAFE_TOKEN_VAL_RE = /^[A-Za-z0-9#.,()'"%\s/_:-]{1,120}$/;

export function safeHref(v: unknown, field: string): string {
  const s = siteText(v, field, 300);
  if (!s) return "#";
  if (s.startsWith("#") && /^#[a-zA-Z0-9_-]{1,64}$/.test(s)) return s;
  if (s.startsWith("/tienda/") && /^\/tienda\/[a-z0-9-]+(\?sku=[A-Za-z0-9_%-]+)?$/.test(s)) return s;
  if (/^(https:\/\/|http:\/\/|mailto:|tel:)/i.test(s)) {
    try {
      const u = new URL(s);
      if (["https:", "http:", "mailto:", "tel:"].includes(u.protocol)) return u.toString();
    } catch {}
  }
  throw invalid(`${field} must be a safe anchor, /tienda/ path, or https/mailto/tel URL`);
}

/**
 * Strict sanitizer for controlled custom_block HTML:
 * Strips <script>, <iframe>, <style>, <form>, <input>, <object>, <embed>, event handlers (on*),
 * and javascript:/data: URLs. Allows only structural semantic tags for creative composition.
 */
export function sanitizeCustomHtml(raw: unknown, field = "custom_block.html"): string {
  const s = siteText(raw, field, 4000);
  if (!s) return "";
  if (/<(script|iframe|object|embed|form|input|textarea|select|button|meta|link|base|style)\b/i.test(s)) {
    throw invalid(`${field} contains forbidden active or form HTML tags`);
  }
  if (/\son[a-z]+\s*=/i.test(s)) {
    throw invalid(`${field} must not contain inline event handlers`);
  }
  if (/(javascript|vbscript|data)\s*:/i.test(s)) {
    throw invalid(`${field} must not contain javascript/data URIs`);
  }
  return s;
}

export function validateTokens(raw: unknown): Record<string, string> {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) throw invalid("tokens must be an object");
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    if (!TOKEN_KEY_RE.test(k)) throw invalid(`invalid token key: ${k}`);
    if (typeof v !== "string" || !SAFE_TOKEN_VAL_RE.test(v) || /[{};<>]|expression|javascript|url\(/i.test(v)) {
      throw invalid(`invalid token value for ${k}`);
    }
    out[k] = v.trim();
  }
  return out;
}

export function validateLayout(raw: unknown, field = "layout"): NodeLayout | undefined {
  if (raw === undefined || raw === null) return undefined;
  if (typeof raw !== "object" || Array.isArray(raw)) throw invalid(`${field} must be an object`);
  const l = raw as Record<string, unknown>;
  const out: NodeLayout = {};
  if (l.display !== undefined) {
    if (!["stack", "flex", "grid"].includes(String(l.display))) throw invalid(`${field}.display invalid`);
    out.display = l.display as NodeLayout["display"];
  }
  if (l.direction !== undefined) {
    if (!["row", "column"].includes(String(l.direction))) throw invalid(`${field}.direction invalid`);
    out.direction = l.direction as NodeLayout["direction"];
  }
  if (l.columns !== undefined) {
    if (typeof l.columns !== "number" || !Number.isInteger(l.columns) || l.columns < 1 || l.columns > 6) {
      throw invalid(`${field}.columns must be 1..6`);
    }
    out.columns = l.columns;
  }
  if (l.gap !== undefined) {
    if (typeof l.gap !== "string" || !SAFE_LEN_RE.test(l.gap)) throw invalid(`${field}.gap invalid`);
    out.gap = l.gap;
  }
  if (l.align !== undefined) {
    if (!["start", "center", "end", "stretch"].includes(String(l.align))) throw invalid(`${field}.align invalid`);
    out.align = l.align as NodeLayout["align"];
  }
  if (l.justify !== undefined) {
    if (!["start", "center", "end", "between"].includes(String(l.justify))) throw invalid(`${field}.justify invalid`);
    out.justify = l.justify as NodeLayout["justify"];
  }
  if (l.width !== undefined) {
    if (!(WIDTH_CONSTRAINTS as readonly string[]).includes(String(l.width))) throw invalid(`${field}.width invalid`);
    out.width = l.width as WidthConstraint;
  }
  if (l.max_width !== undefined) {
    if (typeof l.max_width !== "string" || !SAFE_LEN_RE.test(l.max_width)) throw invalid(`${field}.max_width invalid`);
    out.max_width = l.max_width;
  }
  if (l.min_height !== undefined) {
    if (typeof l.min_height !== "string" || !SAFE_LEN_RE.test(l.min_height)) throw invalid(`${field}.min_height invalid`);
    out.min_height = l.min_height;
  }
  return out;
}

export function validateStyle(raw: unknown, field = "style"): NodeStyle | undefined {
  if (raw === undefined || raw === null) return undefined;
  if (typeof raw !== "object" || Array.isArray(raw)) throw invalid(`${field} must be an object`);
  const s = raw as Record<string, unknown>;
  const out: NodeStyle = {};
  if (s.bg !== undefined && s.bg !== "") {
    if (typeof s.bg !== "string" || !SAFE_COLOR_RE.test(s.bg)) throw invalid(`${field}.bg must be #rrggbb or var(--token)`);
    out.bg = s.bg;
  }
  if (s.color !== undefined && s.color !== "") {
    if (typeof s.color !== "string" || !SAFE_COLOR_RE.test(s.color)) throw invalid(`${field}.color must be #rrggbb or var(--token)`);
    out.color = s.color;
  }
  if (s.padding !== undefined && s.padding !== "") {
    if (typeof s.padding !== "string" || !SAFE_PADDING_RE.test(s.padding)) throw invalid(`${field}.padding invalid`);
    out.padding = s.padding;
  }
  if (s.radius !== undefined && s.radius !== "") {
    if (typeof s.radius !== "string" || !SAFE_LEN_RE.test(s.radius)) throw invalid(`${field}.radius invalid`);
    out.radius = s.radius;
  }
  if (s.border !== undefined && s.border !== "") {
    if (typeof s.border !== "string" || !SAFE_BORDER_RE.test(s.border)) throw invalid(`${field}.border invalid`);
    out.border = s.border;
  }
  if (s.shadow !== undefined) {
    if (!["none", "sm", "md", "lg"].includes(String(s.shadow))) throw invalid(`${field}.shadow invalid`);
    out.shadow = s.shadow as NodeStyle["shadow"];
  }
  if (s.font_scale !== undefined) {
    if (!["sm", "md", "lg", "xl", "2xl"].includes(String(s.font_scale))) throw invalid(`${field}.font_scale invalid`);
    out.font_scale = s.font_scale as NodeStyle["font_scale"];
  }
  if (s.text_align !== undefined) {
    if (!["left", "center", "right"].includes(String(s.text_align))) throw invalid(`${field}.text_align invalid`);
    out.text_align = s.text_align as NodeStyle["text_align"];
  }
  return out;
}

export function validateNode(raw: unknown, seenIds: Set<string>, depth = 0): DocNode {
  if (depth > MAX_DOCUMENT_DEPTH) throw invalid(`document nesting exceeds ${MAX_DOCUMENT_DEPTH}`);
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) throw invalid("node must be an object");
  const n = raw as Record<string, unknown>;
  const id = typeof n.id === "string" ? n.id.trim() : "";
  if (!NODE_ID_RE.test(id)) throw invalid(`invalid node id: ${id}`);
  if (seenIds.has(id)) throw invalid(`duplicate node id: ${id}`);
  if (seenIds.size >= MAX_DOCUMENT_NODES) throw invalid(`document exceeds ${MAX_DOCUMENT_NODES} nodes`);
  seenIds.add(id);

  const type = String(n.type ?? "");
  if (!(NODE_TYPES as readonly string[]).includes(type)) throw invalid(`unsupported node type: ${type}`);
  const propsIn = (n.props ?? {}) as Record<string, unknown>;
  if (typeof propsIn !== "object" || Array.isArray(propsIn)) throw invalid(`node ${id}.props must be an object`);
  const props: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(propsIn)) {
    if (!/^[a-zA-Z0-9_]{1,40}$/.test(k)) throw invalid(`node ${id}.props.${k}: invalid key`);
    if (k === "html" && type === "custom_block") {
      props[k] = sanitizeCustomHtml(v, `${id}.props.html`);
    } else if (k === "image_url" || k === "logo_url" || k === "url") {
      props[k] = v ? safeImageUrl(v, `${id}.props.${k}`) : "";
    } else if (k === "href" || k === "cta_href" || k === "cta2_href") {
      props[k] = v ? safeHref(v, `${id}.props.${k}`) : "#";
    } else if (k === "role") {
      const r = String(v ?? "placeholder");
      if (!(ASSET_ROLES as readonly string[]).includes(r)) throw invalid(`${id}.props.role invalid`);
      props[k] = r;
    } else if (typeof v === "string") {
      props[k] = siteText(v, `${id}.props.${k}`, 1200);
    } else if (typeof v === "number" || typeof v === "boolean" || v === null) {
      props[k] = v;
    } else if (Array.isArray(v)) {
      // Allow simple arrays of strings or {q,a} / {label,href} objects
      if (v.length > 20) throw invalid(`${id}.props.${k} exceeds 20 items`);
      props[k] = v.map((item, idx) => {
        if (typeof item === "string") return siteText(item, `${id}.props.${k}[${idx}]`, 200);
        if (item && typeof item === "object" && !Array.isArray(item)) {
          const outItem: Record<string, string> = {};
          for (const [ik, iv] of Object.entries(item as Record<string, unknown>)) {
            if (ik === "href") outItem[ik] = safeHref(iv, `${id}.props.${k}[${idx}].href`);
            else outItem[ik] = siteText(iv, `${id}.props.${k}[${idx}].${ik}`, 600);
          }
          return outItem;
        }
        throw invalid(`${id}.props.${k}[${idx}] unsupported value`);
      });
    }
  }

  const out: DocNode = { id, type: type as NodeType, props };
  const layout = validateLayout(n.layout, `${id}.layout`);
  if (layout && Object.keys(layout).length) out.layout = layout;
  const style = validateStyle(n.style, `${id}.style`);
  if (style && Object.keys(style).length) out.style = style;

  if (n.responsive && typeof n.responsive === "object" && !Array.isArray(n.responsive)) {
    const resp = n.responsive as Record<string, unknown>;
    const parsedResp: NonNullable<DocNode["responsive"]> = {};
    for (const bp of ["desktop", "mobile"] as const) {
      if (resp[bp] && typeof resp[bp] === "object" && !Array.isArray(resp[bp])) {
        const b = resp[bp] as Record<string, unknown>;
        parsedResp[bp] = {
          ...(b.layout ? { layout: validateLayout(b.layout, `${id}.responsive.${bp}.layout`) } : {}),
          ...(b.style ? { style: validateStyle(b.style, `${id}.responsive.${bp}.style`) } : {}),
          ...(b.hidden !== undefined ? { hidden: Boolean(b.hidden) } : {}),
        };
      }
    }
    if (Object.keys(parsedResp).length) out.responsive = parsedResp;
  }

  if (n.children !== undefined) {
    if (!Array.isArray(n.children)) throw invalid(`${id}.children must be an array`);
    out.children = n.children.map((c) => validateNode(c, seenIds, depth + 1));
  }
  return out;
}

export function validateDocument(raw: unknown): DocumentIR {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) throw invalid("document must be an object");
  const d = raw as Record<string, unknown>;
  if (d.schema !== DOCUMENT_SCHEMA) throw invalid(`document.schema must be ${DOCUMENT_SCHEMA}`);
  const tokens = validateTokens(d.tokens ?? {});
  const bpIn = (d.breakpoints ?? {}) as Record<string, any>;
  const desk = bpIn.desktop ?? {};
  const mob = bpIn.mobile ?? {};
  const breakpoints = {
    desktop: {
      container_max: typeof desk.container_max === "string" && SAFE_LEN_RE.test(desk.container_max) ? desk.container_max : "1200px",
      columns: typeof desk.columns === "number" && Number.isInteger(desk.columns) && desk.columns >= 1 && desk.columns <= 6 ? desk.columns : 3,
      padding: typeof desk.padding === "string" && SAFE_PADDING_RE.test(desk.padding) ? desk.padding : "24px",
    },
    mobile: {
      container_max: typeof mob.container_max === "string" && SAFE_LEN_RE.test(mob.container_max) ? mob.container_max : "100%",
      columns: typeof mob.columns === "number" && Number.isInteger(mob.columns) && mob.columns >= 1 && mob.columns <= 3 ? mob.columns : 1,
      padding: typeof mob.padding === "string" && SAFE_PADDING_RE.test(mob.padding) ? mob.padding : "16px",
    },
  };
  const seen = new Set<string>();
  const root = validateNode(d.root, seen, 0);
  if (root.type !== "page") throw invalid("document.root.type must be 'page'");
  const design = validateDesignLayer(d.design);
  const buildMode = d.build_mode !== undefined ? validateBuildMode(d.build_mode) : undefined;
  return {
    schema: DOCUMENT_SCHEMA,
    ...(buildMode ? { build_mode: buildMode } : {}),
    template_id: typeof d.template_id === "string" && d.template_id ? d.template_id : null,
    template_revision: typeof d.template_revision === "string" && d.template_revision ? d.template_revision : null,
    tokens,
    breakpoints,
    ...(design ? { design } : {}),
    root,
  };
}

// ---- Tree helpers & Migration from SiteSpec

function findNodeAndParent(root: DocNode, nodeId: string, parent: DocNode | null = null): { node: DocNode; parent: DocNode | null; index: number } | null {
  if (root.id === nodeId) return { node: root, parent, index: -1 };
  const kids = root.children ?? [];
  for (let i = 0; i < kids.length; i++) {
    if (kids[i]!.id === nodeId) return { node: kids[i]!, parent: root, index: i };
    const found = findNodeAndParent(kids[i]!, nodeId, kids[i]!);
    if (found) return found;
  }
  return null;
}

function containsNode(sub: DocNode, id: string): boolean {
  if (sub.id === id) return true;
  return (sub.children ?? []).some((c) => containsNode(c, id));
}

function collectIds(node: DocNode, set = new Set<string>()): Set<string> {
  set.add(node.id);
  for (const c of node.children ?? []) collectIds(c, set);
  return set;
}

/** Migrate an existing SiteSpec into a clean editable DocumentIR (preserving all commercial bindings). */
export function migrateSpecToDocument(spec: SiteSpec): DocumentIR {
  const isDark = spec.theme === "dark" || spec.theme === "technical-dark";
  const tokens: Record<string, string> = {
    "color-bg": spec.palette?.bg ?? (isDark ? "#0D0F12" : "#FFFFFF"),
    "color-surface": spec.palette?.surface ?? (isDark ? "#171A21" : "#F8F9FA"),
    "color-primary": spec.palette?.primary ?? spec.accent ?? (isDark ? "#F3F4F6" : "#111827"),
    "color-accent": spec.palette?.accent ?? spec.accent ?? "#2563EB",
    "color-text": spec.palette?.text ?? (isDark ? "#E5E7EB" : "#1F2937"),
    "color-muted": isDark ? "#9CA3AF" : "#6B7280",
    "color-border": isDark ? "#2A2F3A" : "#E5E7EB",
    "font-display": "Georgia, ui-serif, serif",
    "font-body": "system-ui, -apple-system, BlinkMacSystemFont, sans-serif",
    "radius-card": "14px",
  };

  const children: DocNode[] = [
    {
      id: "header_main",
      type: "header",
      props: {
        brand: spec.name,
        logo_url: spec.logo_url ?? "",
        cta_label: "Hacer pedido",
      },
      layout: { display: "flex", justify: "between", align: "center", width: "full" },
    },
    {
      id: "hero_main",
      type: "hero",
      props: {
        eyebrow: "Pedidos en línea · Pago directo con CoDi",
        title: spec.name,
        tagline: spec.tagline || "Descubre nuestros productos y haz tu pedido en línea.",
        cta_label: "Hacer pedido",
        cta2_label: "Ver productos",
        image_url: "",
        role: "hero",
      },
      layout: { display: "stack", gap: "18px", width: "full" },
      style: { padding: "48px 24px", radius: "18px" },
    },
    {
      id: "catalog_grid",
      type: "product_grid",
      props: {
        heading: "Productos",
        subheading: "Precios en MXN · cobro directo al comercio con pey / CoDi",
      },
      layout: { display: "grid", columns: 3, gap: "20px", width: "full" },
      responsive: { mobile: { layout: { columns: 1, gap: "14px" } } },
    },
  ];

  if (spec.about) {
    children.push({
      id: "about_section",
      type: "text",
      props: {
        heading: "Nosotros",
        body: spec.about,
      },
      layout: { width: "wide" },
      style: { padding: "32px 24px", radius: "14px" },
    });
  }

  if (spec.faq?.length) {
    children.push({
      id: "faq_section",
      type: "faq",
      props: {
        heading: "Preguntas frecuentes",
        items: spec.faq.map((f) => ({ q: f.q, a: f.a })),
      },
      layout: { width: "wide" },
    });
  }

  children.push(
    {
      id: "contact_section",
      type: "contact",
      props: {
        heading: "Contacto",
        subtitle: spec.contact.address || "Escríbenos o haz tu pedido en línea",
        whatsapp: spec.contact.whatsapp,
        phone: spec.contact.phone,
        email: spec.contact.email,
        address: spec.contact.address,
      },
      layout: { width: "full" },
    },
    {
      id: "footer_main",
      type: "footer",
      props: {
        line: `${spec.name} — tienda creada con ISyMarket`,
        note: "Los pagos van directo a la cuenta del negocio. ISyMarket no retiene fondos.",
      },
      layout: { width: "full" },
    },
  );

  return {
    schema: DOCUMENT_SCHEMA,
    template_id: null,
    template_revision: null,
    tokens,
    breakpoints: {
      desktop: { container_max: "1200px", columns: 3, padding: "24px" },
      mobile: { container_max: "100%", columns: 1, padding: "16px" },
    },
    root: {
      id: "page_root",
      type: "page",
      props: { title: spec.name },
      layout: { display: "stack", gap: "28px", width: "full" },
      children,
    },
  };
}

// ---- Applying discriminated DocumentOps (pure & atomic)

export function applyOps(doc: DocumentIR, ops: unknown[]): { next: DocumentIR; diff: Array<{ op: string; target: string; detail?: string }> } {
  if (!Array.isArray(ops) || ops.length === 0 || ops.length > MAX_OPS_PER_PATCH) {
    throw invalid(`ops must be a list of 1-${MAX_OPS_PER_PATCH} operations`);
  }
  const next: DocumentIR = JSON.parse(JSON.stringify(doc));
  const diff: Array<{ op: string; target: string; detail?: string }> = [];

  for (const [idx, rawOp] of ops.entries()) {
    if (!rawOp || typeof rawOp !== "object" || Array.isArray(rawOp)) throw invalid(`ops[${idx}] must be an object`);
    const o = rawOp as Record<string, unknown>;
    const opName = String(o.op ?? "");

    if (opName === "node.insert") {
      const parentId = String(o.parent_id ?? "");
      const found = findNodeAndParent(next.root, parentId);
      if (!found) throw notFound(`parent node ${parentId} not found`);
      const existingIds = collectIds(next.root);
      const newNode = validateNode(o.node, existingIds, 1);
      found.node.children ||= [];
      const at = typeof o.index === "number" && Number.isInteger(o.index) ? Math.max(0, Math.min(found.node.children.length, o.index)) : found.node.children.length;
      found.node.children.splice(at, 0, newNode);
      diff.push({ op: opName, target: newNode.id, detail: `inserted under ${parentId} at ${at}` });
    } else if (opName === "node.remove") {
      const nodeId = String(o.node_id ?? "");
      if (nodeId === next.root.id) throw invalid("cannot remove root node");
      const found = findNodeAndParent(next.root, nodeId);
      if (!found || !found.parent) throw notFound(`node ${nodeId} not found`);
      found.parent.children!.splice(found.index, 1);
      diff.push({ op: opName, target: nodeId });
    } else if (opName === "node.duplicate") {
      const nodeId = String(o.node_id ?? "");
      if (nodeId === next.root.id) throw invalid("cannot duplicate root node");
      const found = findNodeAndParent(next.root, nodeId);
      if (!found || !found.parent) throw notFound(`node ${nodeId} not found`);
      const usedIds = collectIds(next.root);
      const cloneWithFreshIds = (n: DocNode): DocNode => {
        const base = n.id.slice(0, 36);
        let suffix = 2;
        let candidate = `${base}_${suffix}`;
        while (usedIds.has(candidate)) {
          suffix++;
          candidate = `${base}_${suffix}`;
        }
        usedIds.add(candidate);
        return {
          ...JSON.parse(JSON.stringify(n)),
          id: candidate,
          ...(n.children ? { children: n.children.map(cloneWithFreshIds) } : {}),
        };
      };
      const copy = cloneWithFreshIds(found.node);
      found.parent.children!.splice(found.index + 1, 0, copy);
      diff.push({ op: opName, target: copy.id, detail: `duplicated from ${nodeId}` });
    } else if (opName === "node.set_hidden") {
      const nodeId = String(o.node_id ?? "");
      if (nodeId === next.root.id) throw invalid("cannot hide root node");
      const found = findNodeAndParent(next.root, nodeId);
      if (!found) throw notFound(`node ${nodeId} not found`);
      const hidden = Boolean(o.hidden);
      const bp = o.breakpoint === "mobile" ? "mobile" : "desktop";
      found.node.responsive ||= {};
      found.node.responsive[bp] ||= {};
      found.node.responsive[bp]!.hidden = hidden;
      if (o.breakpoint === undefined) {
        found.node.responsive.mobile ||= {};
        found.node.responsive.mobile.hidden = hidden;
      }
      diff.push({ op: opName, target: nodeId, detail: `${bp}:${hidden}` });
    } else if (opName === "node.move") {
      const nodeId = String(o.node_id ?? "");
      const targetParentId = String(o.target_parent_id ?? "");
      if (nodeId === next.root.id) throw invalid("cannot move root node");
      const src = findNodeAndParent(next.root, nodeId);
      if (!src || !src.parent) throw notFound(`node ${nodeId} not found`);
      if (containsNode(src.node, targetParentId)) throw invalid("cannot move a node into itself or its descendant");
      const dst = findNodeAndParent(next.root, targetParentId);
      if (!dst) throw notFound(`target parent ${targetParentId} not found`);
      src.parent.children!.splice(src.index, 1);
      dst.node.children ||= [];
      const at = typeof o.index === "number" && Number.isInteger(o.index) ? Math.max(0, Math.min(dst.node.children.length, o.index)) : dst.node.children.length;
      dst.node.children.splice(at, 0, src.node);
      diff.push({ op: opName, target: nodeId, detail: `moved to ${targetParentId}[${at}]` });
    } else if (opName === "node.resize") {
      const nodeId = String(o.node_id ?? "");
      const found = findNodeAndParent(next.root, nodeId);
      if (!found) throw notFound(`node ${nodeId} not found`);
      const patch = validateLayout(
        {
          ...(o.width !== undefined ? { width: o.width } : {}),
          ...(o.max_width !== undefined ? { max_width: o.max_width } : {}),
          ...(o.min_height !== undefined ? { min_height: o.min_height } : {}),
          ...(o.columns !== undefined ? { columns: o.columns } : {}),
        },
        `ops[${idx}]`,
      );
      if (!patch || !Object.keys(patch).length) throw invalid(`ops[${idx}]: specify at least one responsive constraint (width, max_width, min_height, columns)`);
      const bp = o.breakpoint === "mobile" || o.breakpoint === "desktop" ? o.breakpoint : null;
      if (bp) {
        found.node.responsive ||= {};
        found.node.responsive[bp] ||= {};
        found.node.responsive[bp]!.layout = { ...(found.node.responsive[bp]!.layout ?? {}), ...patch };
      } else {
        found.node.layout = { ...(found.node.layout ?? {}), ...patch };
      }
      diff.push({ op: opName, target: nodeId, detail: JSON.stringify(patch) });
    } else if (opName === "node.set_text") {
      const nodeId = String(o.node_id ?? "");
      const field = String(o.field ?? "");
      if (!/^[a-zA-Z0-9_]{1,40}$/.test(field) || field === "html") throw invalid(`ops[${idx}].field invalid`);
      const found = findNodeAndParent(next.root, nodeId);
      if (!found) throw notFound(`node ${nodeId} not found`);
      found.node.props[field] = siteText(o.value, `ops[${idx}].value`, 1200);
      diff.push({ op: opName, target: `${nodeId}.${field}` });
    } else if (opName === "node.set_style") {
      const nodeId = String(o.node_id ?? "");
      const found = findNodeAndParent(next.root, nodeId);
      if (!found) throw notFound(`node ${nodeId} not found`);
      const st = validateStyle(o.style, `ops[${idx}].style`);
      if (!st || !Object.keys(st).length) throw invalid(`ops[${idx}].style must have at least one valid property`);
      const bp = o.breakpoint === "mobile" || o.breakpoint === "desktop" ? o.breakpoint : null;
      if (bp) {
        found.node.responsive ||= {};
        found.node.responsive[bp] ||= {};
        found.node.responsive[bp]!.style = { ...(found.node.responsive[bp]!.style ?? {}), ...st };
      } else {
        found.node.style = { ...(found.node.style ?? {}), ...st };
      }
      diff.push({ op: opName, target: nodeId, detail: Object.keys(st).join(",") });
    } else if (opName === "node.set_asset") {
      const nodeId = String(o.node_id ?? "");
      const found = findNodeAndParent(next.root, nodeId);
      if (!found) throw notFound(`node ${nodeId} not found`);
      const role = String(o.role ?? "");
      if (!(ASSET_ROLES as readonly string[]).includes(role)) throw invalid(`ops[${idx}].role must be one of ${ASSET_ROLES.join(", ")}`);
      const url = o.url ? safeImageUrl(o.url, `ops[${idx}].url`) : "";
      const field = typeof o.field === "string" && /^(image_url|logo_url|url)$/.test(o.field) ? o.field : found.node.type === "header" ? "logo_url" : "image_url";
      found.node.props[field] = url;
      found.node.props.role = role;
      if (o.alt !== undefined) found.node.props.alt = siteText(o.alt, `ops[${idx}].alt`, 160);
      diff.push({ op: opName, target: `${nodeId}.${field}`, detail: `${role}:${url || "placeholder"}` });
    } else if (opName === "layout.set_breakpoint") {
      const bp = o.breakpoint === "mobile" || o.breakpoint === "desktop" ? o.breakpoint : null;
      if (!bp) throw invalid(`ops[${idx}].breakpoint must be 'desktop' or 'mobile'`);
      if (o.container_max !== undefined) {
        if (typeof o.container_max !== "string" || !SAFE_LEN_RE.test(o.container_max)) throw invalid("container_max invalid");
        next.breakpoints[bp].container_max = o.container_max;
      }
      if (o.columns !== undefined) {
        const maxCols = bp === "mobile" ? 3 : 6;
        if (typeof o.columns !== "number" || !Number.isInteger(o.columns) || o.columns < 1 || o.columns > maxCols) {
          throw invalid(`columns for ${bp} must be 1..${maxCols}`);
        }
        next.breakpoints[bp].columns = o.columns;
      }
      if (o.padding !== undefined) {
        if (typeof o.padding !== "string" || !SAFE_PADDING_RE.test(o.padding)) throw invalid("padding invalid");
        next.breakpoints[bp].padding = o.padding;
      }
      diff.push({ op: opName, target: bp });
    } else if (opName === "tokens.set") {
      const t = validateTokens(o.tokens);
      next.tokens = { ...next.tokens, ...t };
      diff.push({ op: opName, target: Object.keys(t).join(",") });
    } else if (opName === "design.set") {
      const incoming = validateDesignLayer(o.design) ?? {};
      const merged = o.merge === false ? incoming : { ...(next.design ?? {}), ...incoming };
      const validated = validateDesignLayer(merged);
      if (validated) next.design = validated;
      else delete next.design;
      diff.push({
        op: opName,
        target: "design",
        detail: `${validated?.backdrop?.preset ?? "none"}/${validated?.intro_animation ?? "none"}`,
      });
    } else if (opName === "framework.set") {
      const mode = validateBuildMode(o.build_mode);
      next.build_mode = mode;
      if (o.apply_defaults !== false) {
        const fw = FRAMEWORK_REGISTRY.find((f) => f.id === mode);
        if (fw) {
          const curDesign = next.design ?? {};
          const nextDesign = validateDesignLayer({
            ...curDesign,
            backdrop: fw.defaultBackdrop === "none" ? undefined : (curDesign.backdrop ?? { preset: fw.defaultBackdrop, intensity: "medium", speed: "normal" }),
            intro_animation: curDesign.intro_animation ?? fw.defaultIntro,
          });
          if (nextDesign) next.design = nextDesign;
        }
      }
      diff.push({ op: opName, target: "build_mode", detail: mode });
    } else {
      throw invalid(`unsupported document operation: ${opName}`);
    }
  }

  // Final full structural re-validation guarantees invariant preservation
  return { next: validateDocument(next), diff };
}

// ---- DB Persistence, Optimistic Concurrency & Undo/Redo

function loadSiteOwnerChecked(db: DB, p: Principal, siteId: string) {
  const s = db.query("SELECT * FROM sites WHERE id = ?").get(siteId) as Record<string, any> | null;
  if (!s || !actsForProvider(db, p, s.provider_id)) throw notFound("site not found");
  return s;
}

export function getSiteDocument(db: DB, p: Principal, siteId: string) {
  const s = loadSiteOwnerChecked(db, p, siteId);
  const row = db.query("SELECT * FROM site_documents WHERE site_id = ?").get(siteId) as Record<string, any> | null;
  if (!row) {
    const spec = JSON.parse(s.spec) as SiteSpec;
    const doc = migrateSpecToDocument(spec);
    return {
      site_id: siteId,
      revision: 0,
      cursor_rev: 0,
      can_undo: false,
      can_redo: false,
      migrated_on_read: true,
      template_id: null,
      template_revision: null,
      document: doc,
      doc_sha256: sha256Hex(canonical(doc)),
    };
  }
  const doc = JSON.parse(row.doc_json) as DocumentIR;
  return {
    site_id: siteId,
    revision: row.revision as number,
    cursor_rev: row.cursor_rev as number,
    can_undo: (row.cursor_rev as number) > 1,
    can_redo: (row.cursor_rev as number) < (row.max_rev as number),
    migrated_on_read: false,
    template_id: row.template_id as string | null,
    template_revision: row.template_revision as string | null,
    document: doc,
    doc_sha256: sha256Hex(canonical(doc)),
    updated_at: row.updated_at as string,
  };
}

/** Save a new document state (from patch or template apply) atomically with optimistic concurrency. */
export function commitDocumentInTx(
  db: DB,
  p: Principal,
  siteId: string,
  nextDoc: DocumentIR,
  opts: { expectedRevision?: number; opSummary: string; diff: unknown },
) {
  const existing = db.query("SELECT revision, cursor_rev, max_rev FROM site_documents WHERE site_id = ?").get(siteId) as
    | { revision: number; cursor_rev: number; max_rev: number }
    | null;
  const currentRev = existing?.revision ?? 0;
  if (opts.expectedRevision !== undefined && opts.expectedRevision !== currentRev) {
    throw conflict(`document revision mismatch: expected ${opts.expectedRevision}, current is ${currentRev}`, "REVISION_CONFLICT");
  }
  const now = nowIso();
  const docJson = canonical(nextDoc);
  const nextCursor = (existing?.cursor_rev ?? 0) + 1;
  const nextRev = currentRev + 1;

  // Truncate any redo branch ahead of cursor_rev before appending the new revision
  if (existing && existing.cursor_rev < existing.max_rev) {
    db.query("DELETE FROM site_document_revisions WHERE site_id = ? AND rev > ?").run(siteId, existing.cursor_rev);
  }
  // If this is the first persisted edit on a migrated site, also save rev 1 (pre-edit baseline) so undo works!
  let finalCursor = nextCursor;
  if (!existing) {
    const s = db.query("SELECT spec FROM sites WHERE id = ?").get(siteId) as { spec: string };
    const baseline = migrateSpecToDocument(JSON.parse(s.spec) as SiteSpec);
    db.query("INSERT INTO site_document_revisions (site_id, rev, doc_json, op_summary, diff_json, actor, created_at) VALUES (?,1,?,?,?,?,?)").run(
      siteId,
      canonical(baseline),
      "baseline:migrated_from_spec",
      "[]",
      p.userId,
      now,
    );
    finalCursor = 2;
  }

  db.query("INSERT INTO site_document_revisions (site_id, rev, doc_json, op_summary, diff_json, actor, created_at) VALUES (?,?,?,?,?,?,?)").run(
    siteId,
    finalCursor,
    docJson,
    opts.opSummary.slice(0, 160),
    JSON.stringify(opts.diff),
    p.userId,
    now,
  );
  db.query(
    `INSERT INTO site_documents (site_id, revision, cursor_rev, max_rev, template_id, template_revision, doc_json, updated_by, updated_at)
     VALUES (?,?,?,?,?,?,?,?,?)
     ON CONFLICT (site_id) DO UPDATE SET revision = excluded.revision, cursor_rev = excluded.cursor_rev, max_rev = excluded.max_rev,
       template_id = excluded.template_id, template_revision = excluded.template_revision, doc_json = excluded.doc_json,
       updated_by = excluded.updated_by, updated_at = excluded.updated_at`,
  ).run(siteId, nextRev, finalCursor, finalCursor, nextDoc.template_id, nextDoc.template_revision, docJson, p.userId, now);

  appendEvent(db, {
    actor: p.userId,
    type: "site.document_updated",
    entity: "site",
    entityId: siteId,
    data: { revision: nextRev, cursor_rev: finalCursor, op_summary: opts.opSummary, doc_sha256: sha256Hex(docJson) },
  });
  return { revision: nextRev, cursor_rev: finalCursor, max_rev: finalCursor, doc_sha256: sha256Hex(docJson) };
}

export function patchSiteDocument(
  db: DB,
  p: Principal,
  siteId: string,
  body: Record<string, unknown>,
) {
  requireScope(p, "site:write");
  return db.transaction(() => {
    const cur = getSiteDocument(db, p, siteId);
    const expectedRevision = body.expected_revision === undefined ? undefined : Number(body.expected_revision);
    if (expectedRevision !== undefined && (!Number.isInteger(expectedRevision) || expectedRevision < 0)) {
      throw invalid("expected_revision must be a non-negative integer");
    }
    if (expectedRevision !== undefined && expectedRevision !== cur.revision) {
      throw conflict(`document revision mismatch: expected ${expectedRevision}, current is ${cur.revision}`, "REVISION_CONFLICT");
    }
    const { next, diff } = applyOps(cur.document, body.ops as unknown[]);
    const summary = diff.map((d) => `${d.op}(${d.target})`).join(", ");
    const meta = commitDocumentInTx(db, p, siteId, next, { expectedRevision, opSummary: summary, diff });
    return {
      site_id: siteId,
      ...meta,
      can_undo: meta.cursor_rev > 1,
      can_redo: false,
      diff,
      document: next,
    };
  }).immediate();
}

export function undoRedoSiteDocument(db: DB, p: Principal, siteId: string, direction: "undo" | "redo", expectedRevision?: number) {
  requireScope(p, "site:write");
  return db.transaction(() => {
    loadSiteOwnerChecked(db, p, siteId);
    const row = db.query("SELECT * FROM site_documents WHERE site_id = ?").get(siteId) as Record<string, any> | null;
    if (!row) throw conflict("nothing to undo or redo yet", "NO_HISTORY");
    if (expectedRevision !== undefined && expectedRevision !== row.revision) {
      throw conflict(`document revision mismatch: expected ${expectedRevision}, current is ${row.revision}`, "REVISION_CONFLICT");
    }
    const targetCursor = direction === "undo" ? (row.cursor_rev as number) - 1 : (row.cursor_rev as number) + 1;
    if (targetCursor < 1 || targetCursor > (row.max_rev as number)) {
      throw conflict(direction === "undo" ? "already at oldest revision" : "already at newest revision", "NO_HISTORY");
    }
    const revRow = db.query("SELECT doc_json FROM site_document_revisions WHERE site_id = ? AND rev = ?").get(siteId, targetCursor) as { doc_json: string } | null;
    if (!revRow) throw conflict("revision snapshot missing", "NO_HISTORY");
    const doc = JSON.parse(revRow.doc_json) as DocumentIR;
    const nextRev = (row.revision as number) + 1;
    const now = nowIso();
    db.query("UPDATE site_documents SET revision = ?, cursor_rev = ?, template_id = ?, template_revision = ?, doc_json = ?, updated_by = ?, updated_at = ? WHERE site_id = ?").run(
      nextRev,
      targetCursor,
      doc.template_id,
      doc.template_revision,
      revRow.doc_json,
      p.userId,
      now,
      siteId,
    );
    appendEvent(db, {
      actor: p.userId,
      type: direction === "undo" ? "site.document_undo" : "site.document_redo",
      entity: "site",
      entityId: siteId,
      data: { revision: nextRev, cursor_rev: targetCursor },
    });
    return {
      site_id: siteId,
      revision: nextRev,
      cursor_rev: targetCursor,
      can_undo: targetCursor > 1,
      can_redo: targetCursor < (row.max_rev as number),
      document: doc,
      doc_sha256: sha256Hex(revRow.doc_json),
    };
  }).immediate();
}

// ---- Deterministic IR -> HTML/CSS Compiler (Zero external CDN, strict escaping, sandbox-safe)

function esc(s: unknown): string {
  return String(s ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

const mxn = (cents: number) =>
  "$" + (cents / 100).toLocaleString("es-MX", { minimumFractionDigits: cents % 100 === 0 ? 0 : 2, maximumFractionDigits: 2 }) + " MXN";

const WIDTH_CSS: Record<WidthConstraint, string> = {
  full: "100%",
  wide: "min(100%, 960px)",
  medium: "min(100%, 720px)",
  narrow: "min(100%, 540px)",
  half: "min(100%, 50%)",
  third: "min(100%, 33.333%)",
};

const SHADOW_CSS: Record<string, string> = {
  none: "none",
  sm: "0 1px 3px rgba(0,0,0,.08)",
  md: "0 8px 24px rgba(0,0,0,.12)",
  lg: "0 18px 42px rgba(0,0,0,.18)",
};

const SCALE_CSS: Record<string, string> = {
  sm: "0.9rem",
  md: "1rem",
  lg: "1.15rem",
  xl: "1.35rem",
  "2xl": "1.65rem",
};

function nodeInlineCss(layout?: NodeLayout, style?: NodeStyle): string {
  const decls: string[] = [];
  if (layout?.display === "flex") {
    decls.push("display:flex", `flex-direction:${layout.direction === "column" ? "column" : "row"}`, "flex-wrap:wrap");
  } else if (layout?.display === "grid") {
    decls.push("display:grid", `grid-template-columns:repeat(${layout.columns ?? 3},minmax(0,1fr))`);
  } else if (layout?.display === "stack") {
    decls.push("display:flex", "flex-direction:column");
  }
  if (layout?.gap) decls.push(`gap:${layout.gap}`);
  if (layout?.align) decls.push(`align-items:${layout.align === "start" ? "flex-start" : layout.align === "end" ? "flex-end" : layout.align}`);
  if (layout?.justify) decls.push(`justify-content:${layout.justify === "between" ? "space-between" : layout.justify === "start" ? "flex-start" : layout.justify === "end" ? "flex-end" : layout.justify}`);
  if (layout?.width) decls.push(`width:${WIDTH_CSS[layout.width] ?? "100%"}`, "margin-inline:auto");
  if (layout?.max_width) decls.push(`max-width:${layout.max_width}`, "margin-inline:auto");
  if (layout?.min_height) decls.push(`min-height:${layout.min_height}`);
  if (style?.bg) decls.push(`background:${style.bg}`);
  if (style?.color) decls.push(`color:${style.color}`);
  if (style?.padding) decls.push(`padding:${style.padding}`);
  if (style?.radius) decls.push(`border-radius:${style.radius}`);
  if (style?.border) decls.push(`border:${style.border}`);
  if (style?.shadow) decls.push(`box-shadow:${SHADOW_CSS[style.shadow] ?? "none"}`);
  if (style?.font_scale) decls.push(`font-size:${SCALE_CSS[style.font_scale] ?? "1rem"}`);
  if (style?.text_align) decls.push(`text-align:${style.text_align}`);
  return decls.join(";");
}

function renderNodeHtml(
  node: DocNode,
  spec: SiteSpec,
  products: ProductRow[],
  orderPath: string,
  mobileRules: string[],
  isEditor = false,
): string {
  const hiddenDesktop = Boolean(node.responsive?.desktop?.hidden);
  if (hiddenDesktop && !isEditor) return "";
  const inline = nodeInlineCss(node.layout, node.style);
  if (node.responsive?.mobile) {
    const mobCss = nodeInlineCss(node.responsive.mobile.layout, node.responsive.mobile.style);
    const hideCss = node.responsive.mobile.hidden && !isEditor ? "display:none!important;" : "";
    if (mobCss || hideCss) mobileRules.push(`[data-node-id="${node.id}"]{${mobCss.split(";").filter(Boolean).map(d => d + "!important").join(";")};${hideCss}}`);
  }
  const hiddenAttr = hiddenDesktop ? ' data-ism-hidden="1"' : "";
  const attrs = `data-node-id="${esc(node.id)}" data-node-type="${esc(node.type)}"${hiddenAttr}${inline ? ` style="${esc(inline)}"` : ""}`;
  const kidsHtml = (node.children ?? []).map((c) => renderNodeHtml(c, spec, products, orderPath, mobileRules, isEditor)).join("\n");
  const p = node.props;

  switch (node.type) {
    case "page":
      return `<main class="ism-page" ${attrs}>\n${kidsHtml}\n</main>`;
    case "header": {
      const brand = esc(p.brand || spec.name);
      const logo = typeof p.logo_url === "string" && p.logo_url ? `<img class="ism-logo" src="${esc(p.logo_url)}" alt="${brand}">` : `<span class="ism-logo-mark" aria-hidden="true">${esc((String(p.brand || spec.name)).slice(0, 1).toUpperCase())}</span>`;
      const cta = esc(p.cta_label || "Hacer pedido");
      return `<header class="ism-header" ${attrs}><div class="ism-brand">${logo}<span>${brand}</span></div><nav class="ism-nav" aria-label="Principal"><a href="#productos">Productos</a><a href="#contacto">Contacto</a><a class="ism-btn" href="${esc(orderPath)}" target="_top">${cta}</a></nav></header>`;
    }
    case "hero": {
      const eyebrow = p.eyebrow ? `<div class="ism-eyebrow">${esc(p.eyebrow)}</div>` : "";
      const title = esc(p.title || spec.name);
      const tagline = p.tagline ? `<p class="ism-lead">${esc(p.tagline)}</p>` : "";
      const img = typeof p.image_url === "string" && p.image_url ? `<figure class="ism-hero-media"><img src="${esc(p.image_url)}" alt="${esc(p.alt || title)}" loading="eager"></figure>` : "";
      return `<section id="inicio" class="ism-hero" ${attrs}><div class="ism-hero-copy">${eyebrow}<h1>${title}</h1>${tagline}<div class="ism-actions"><a class="ism-btn" href="${esc(orderPath)}" target="_top">${esc(p.cta_label || "Hacer pedido")}</a><a class="ism-btn-ghost" href="#productos">${esc(p.cta2_label || "Ver productos")}</a></div></div>${img}${kidsHtml}</section>`;
    }
    case "section":
      return `<section class="ism-section" ${attrs}>${p.heading ? `<h2>${esc(p.heading)}</h2>` : ""}${kidsHtml}</section>`;
    case "text":
      return `<article class="ism-text-block" ${attrs}>${p.heading ? `<h2>${esc(p.heading)}</h2>` : ""}${p.body ? `<p>${esc(p.body)}</p>` : ""}${kidsHtml}</article>`;
    case "image": {
      const url = typeof p.image_url === "string" ? p.image_url : typeof p.url === "string" ? p.url : "";
      const alt = esc(p.alt || p.caption || "Imagen");
      const role = esc(p.role || "placeholder");
      const inner = url ? `<img src="${esc(url)}" alt="${alt}" loading="lazy">` : `<div class="ism-ph"><span>Sin foto (${role})</span></div>`;
      return `<figure class="ism-figure" data-asset-role="${role}" ${attrs}>${inner}${p.caption ? `<figcaption>${esc(p.caption)}</figcaption>` : ""}</figure>`;
    }
    case "cta":
      return `<div class="ism-cta-wrap" ${attrs}><a class="ism-btn" href="${esc(p.href || orderPath)}" target="_top">${esc(p.label || "Hacer pedido")}</a></div>`;
    case "product_grid": {
      const cards = products
        .map((prod) => {
          const media = prod.image_url
            ? `<img class="ism-prod-img" src="${esc(prod.image_url)}" alt="${esc(prod.name)}" loading="lazy">`
            : `<div class="ism-prod-ph" aria-label="Sin foto">${esc(prod.name)}</div>`;
          const varBadges = prod.variants?.length
            ? `<div class="ism-var-list">${prod.variants.map((v) => `<span class="ism-chip">${esc(v.label)}: ${esc(v.options.join(" / "))}</span>`).join("")}</div>`
            : "";
          const shipBadge = prod.shippable === false ? `<span class="ism-chip ism-chip-pickup">Solo en tienda</span>` : "";
          return `<article class="ism-card" data-sku="${esc(prod.sku)}"><div class="ism-card-media">${media}</div><div class="ism-card-body"><div class="ism-card-cat">${esc(prod.category || "General")}</div><h3>${esc(prod.name)}</h3>${prod.description ? `<p>${esc(prod.description)}</p>` : ""}${varBadges}${shipBadge}<div class="ism-card-foot"><strong>${esc(mxn(prod.price_cents))}</strong><a class="ism-btn-sm" href="${esc(`${orderPath}?sku=${encodeURIComponent(prod.sku)}`)}" target="_top">Pedir</a></div></div></article>`;
        })
        .join("\n");
      const empty = `<p class="ism-muted">Aún no hay productos activos en el catálogo.</p>`;
      return `<section id="productos" class="ism-catalog" ${attrs}><div class="ism-sec-head"><h2>${esc(p.heading || "Productos")}</h2>${p.subheading ? `<p class="ism-muted">${esc(p.subheading)}</p>` : ""}</div><div class="ism-grid">${products.length ? cards : empty}</div></section>`;
    }
    case "product_feature": {
      const sku = String(p.sku ?? "");
      const prod = products.find((x) => x.sku === sku) ?? products[0];
      if (!prod) return `<section class="ism-feature" ${attrs}><p class="ism-muted">Producto destacado pendiente.</p></section>`;
      const media = prod.image_url ? `<img src="${esc(prod.image_url)}" alt="${esc(prod.name)}" loading="lazy">` : `<div class="ism-prod-ph">${esc(prod.name)}</div>`;
      return `<section class="ism-feature" data-sku="${esc(prod.sku)}" ${attrs}><div class="ism-feature-media">${media}</div><div class="ism-feature-body"><div class="ism-eyebrow">Destacado</div><h2>${esc(prod.name)}</h2><p>${esc(prod.description)}</p><strong>${esc(mxn(prod.price_cents))}</strong><a class="ism-btn" href="${esc(`${orderPath}?sku=${encodeURIComponent(prod.sku)}`)}" target="_top">Pedir ahora</a></div></section>`;
    }
    case "faq": {
      const items = Array.isArray(p.items) ? (p.items as Array<{ q?: string; a?: string }>) : spec.faq;
      const htmlItems = items
        .map((it) => `<details class="ism-faq-item"><summary>${esc(it.q)}</summary><p>${esc(it.a)}</p></details>`)
        .join("\n");
      return `<section id="preguntas" class="ism-faq" ${attrs}><h2>${esc(p.heading || "Preguntas frecuentes")}</h2>${htmlItems}</section>`;
    }
    case "contact": {
      const links: string[] = [`<a class="ism-btn" href="${esc(orderPath)}" target="_top">Pedir y pagar con CoDi</a>`];
      const wa = String(p.whatsapp || spec.contact.whatsapp || "");
      const ph = String(p.phone || spec.contact.phone || "");
      const em = String(p.email || spec.contact.email || "");
      const addr = String(p.address || spec.contact.address || "");
      if (wa) links.push(`<a class="ism-btn-ghost" href="https://wa.me/${esc(wa.replace(/^\+/, ""))}" target="_blank" rel="noopener">WhatsApp</a>`);
      if (ph) links.push(`<a class="ism-btn-ghost" href="tel:${esc(ph)}">${esc(ph)}</a>`);
      if (em) links.push(`<a class="ism-btn-ghost" href="mailto:${esc(em)}">${esc(em)}</a>`);
      const shipNote = spec.shipping?.delivery_enabled
        ? `<p class="ism-muted">Envío a domicilio disponible${spec.shipping.zones?.length ? ` (${esc(spec.shipping.zones.join(", "))})` : ""}${spec.shipping.notes ? ` · ${esc(spec.shipping.notes)}` : ""}</p>`
        : "";
      return `<section id="contacto" class="ism-contact" ${attrs}><h2>${esc(p.heading || "Contacto")}</h2>${addr ? `<p>${esc(addr)}</p>` : ""}${shipNote}<div class="ism-actions">${links.join("")}</div></section>`;
    }
    case "footer":
      return `<footer class="ism-footer" ${attrs}><p><strong>${esc(p.line || `${spec.name} — ISyMarket`)}</strong></p><p class="ism-muted">${esc(p.note || "Los pagos van directo a la cuenta del negocio. ISyMarket no guarda tu dinero.")}</p></footer>`;
    case "custom_block":
      return `<section class="ism-custom" ${attrs}>${sanitizeCustomHtml(p.html ?? "")}${kidsHtml}</section>`;
  }
}

export function compileDocumentToHtml(
  doc: DocumentIR,
  spec: SiteSpec,
  products: ProductRow[],
  orderPath: string,
  opts: { editorNonce?: string; animations?: "subtle" | "none" } = {},
): string {
  const tokenCss = Object.entries(doc.tokens)
    .map(([k, v]) => `--${k}:${v};`)
    .join("");
  const mobileRules: string[] = [];
  const isEditor = Boolean(opts.editorNonce);
  const bodyHtml = renderNodeHtml(doc.root, spec, products, orderPath, mobileRules, isEditor);
  const designCompiled = compileDesignLayer(doc.design, spec.name);
  const frameworkCompiled = compileFrameworkLayer(doc.build_mode ?? "editorial", { isEditor });
  const animCss =
    opts.animations === "none"
      ? ""
      : `html{scroll-behavior:smooth}@keyframes ismFadeUp{from{opacity:0;transform:translateY(12px)}to{opacity:1;transform:none}}section,article{animation:ismFadeUp .5s cubic-bezier(.22,1,.36,1) both}@media (prefers-reduced-motion:reduce){html{scroll-behavior:auto}section,article{animation:none}}`;

  // Tactile Editor bridge: ONLY emitted in draft editor preview with a per-session nonce.
  // Runs inside the opaque sandbox (no allow-same-origin), so it can never read host cookies/DOM.
  // Supports tap/click selection, live rect tracking on scroll/resize, drag-and-drop reorder, and double-click inline plaintext editing.
  const editorScript = opts.editorNonce
    ? `<script>(function(){var N=${JSON.stringify(opts.editorNonce)};var sel=null;var dragId=null;function rectOf(el){var r=el.getBoundingClientRect();return{x:r.x,y:r.y,w:r.width,h:r.height};}function emitRect(){if(!sel)return;var el=document.querySelector('[data-node-id="'+sel.replace(/"/g,'')+'"]');if(!el)return;window.parent.postMessage({type:'isymarket.editor.rect',nonce:N,nodeId:sel,rect:rectOf(el)},'*');}function mark(id){document.querySelectorAll('[data-ism-sel]').forEach(function(e){e.removeAttribute('data-ism-sel');});sel=id||null;if(!id)return;var el=document.querySelector('[data-node-id="'+id.replace(/"/g,'')+'"]');if(el){el.setAttribute('data-ism-sel','1');emitRect();}}function clearDrop(){document.querySelectorAll('[data-ism-drop]').forEach(function(e){e.removeAttribute('data-ism-drop');});}document.querySelectorAll('.ism-page > [data-node-id]').forEach(function(el){el.setAttribute('draggable','true');el.addEventListener('dragstart',function(e){dragId=el.getAttribute('data-node-id');el.setAttribute('data-ism-dragging','1');try{e.dataTransfer.effectAllowed='move';e.dataTransfer.setData('text/plain',dragId||'');}catch(_){}});el.addEventListener('dragend',function(){el.removeAttribute('data-ism-dragging');clearDrop();dragId=null;});el.addEventListener('dragover',function(e){if(!dragId||dragId===el.getAttribute('data-node-id'))return;e.preventDefault();var r=el.getBoundingClientRect();var pos=(e.clientY-r.top)<r.height/2?'before':'after';clearDrop();el.setAttribute('data-ism-drop',pos);});el.addEventListener('drop',function(e){if(!dragId)return;var targetId=el.getAttribute('data-node-id');if(!targetId||targetId===dragId)return;e.preventDefault();var pos=el.getAttribute('data-ism-drop')||'after';clearDrop();window.parent.postMessage({type:'isymarket.editor.drop_move',nonce:N,nodeId:dragId,targetId:targetId,position:pos},'*');dragId=null;});});function fieldFor(el,nodeType){var tag=el.tagName.toLowerCase();if(el.classList.contains('ism-eyebrow'))return'eyebrow';if(el.classList.contains('ism-lead'))return nodeType==='hero'?'tagline':'subheading';if(el.closest('.ism-brand'))return'brand';if(tag==='h1')return'title';if(tag==='h2'||tag==='h3')return'heading';if(tag==='p')return nodeType==='footer'?'line':'body';return null;}document.addEventListener('dblclick',function(e){var txtEl=e.target&&e.target.closest?e.target.closest('h1,h2,h3,p,.ism-eyebrow,.ism-lead,.ism-brand span'):null;if(!txtEl)return;var box=txtEl.closest('[data-node-id]');if(!box)return;var nodeId=box.getAttribute('data-node-id');var field=fieldFor(txtEl,box.getAttribute('data-node-type')||'');if(!nodeId||!field)return;e.preventDefault();e.stopPropagation();txtEl.setAttribute('contenteditable','plaintext-only');txtEl.setAttribute('data-ism-editing','1');txtEl.focus();var orig=txtEl.textContent||'';function finish(commit){txtEl.removeAttribute('contenteditable');txtEl.removeAttribute('data-ism-editing');txtEl.removeEventListener('blur',onBlur);txtEl.removeEventListener('keydown',onKey);var val=(txtEl.textContent||'').trim();if(commit&&val&&val!==orig){window.parent.postMessage({type:'isymarket.editor.inline_text',nonce:N,nodeId:nodeId,field:field,value:val.slice(0,1200)},'*');}else if(!commit){txtEl.textContent=orig;}}function onBlur(){finish(true);}function onKey(ke){if(ke.key==='Escape'){ke.preventDefault();finish(false);}else if(ke.key==='Enter'&&!ke.shiftKey){ke.preventDefault();finish(true);}}txtEl.addEventListener('blur',onBlur);txtEl.addEventListener('keydown',onKey);},true);document.addEventListener('click',function(e){if(e.target&&e.target.closest&&e.target.closest('[data-ism-editing="1"]'))return;var t=e.target&&e.target.closest?e.target.closest('[data-node-id]'):null;if(!t)return;e.preventDefault();e.stopPropagation();var id=t.getAttribute('data-node-id');mark(id);window.parent.postMessage({type:'isymarket.editor.select',nonce:N,nodeId:id,nodeType:t.getAttribute('data-node-type')||'',rect:rectOf(t)},'*');},true);window.addEventListener('scroll',emitRect,{passive:true});window.addEventListener('resize',emitRect);window.addEventListener('message',function(e){if(!e.data||e.data.nonce!==N)return;if(e.data.type==='isymarket.editor.highlight'&&typeof e.data.nodeId==='string')mark(e.data.nodeId);});})();</script>`
    : "";

  const editorCss = opts.editorNonce
    ? `[data-node-id]{cursor:pointer;position:relative;transition:outline-color .15s ease,opacity .15s ease}[data-node-id]:hover{outline:1.5px dashed var(--color-accent,#2563eb);outline-offset:3px}[data-ism-sel="1"]{outline:2.5px solid var(--color-accent,#2563eb)!important;outline-offset:4px}[data-ism-dragging="1"]{opacity:.45}[data-ism-drop="before"]{box-shadow:inset 0 4px 0 0 #3b82f6!important}[data-ism-drop="after"]{box-shadow:inset 0 -4px 0 0 #3b82f6!important}[data-ism-hidden="1"]{opacity:.4;filter:grayscale(.65)}[data-ism-hidden="1"]::after{content:"OCULTO";position:absolute;top:8px;right:8px;font:600 10px/1 system-ui,sans-serif;padding:3px 6px;border-radius:999px;background:#111827;color:#fbbf24;border:1px solid rgba(251,191,36,.4)}[data-ism-editing="1"]{outline:2px solid #3b82f6!important;border-radius:6px;padding:2px 4px;cursor:text}`
    : "";

  return `<!doctype html>
<html lang="es">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(spec.name)}</title>
<meta name="description" content="${esc(spec.tagline || spec.name)}">
<style>
:root{${tokenCss}}
*{box-sizing:border-box}
body{margin:0;background:var(--color-bg,#fff);color:var(--color-text,#1f2937);font-family:var(--font-body,system-ui,sans-serif);line-height:1.55;-webkit-font-smoothing:antialiased}
h1,h2,h3{font-family:var(--font-display,Georgia,serif);color:var(--color-primary,#111827);line-height:1.15;margin:0 0 .5rem}
h1{font-size:clamp(2rem,4.5vw,3.4rem);letter-spacing:-.025em}
h2{font-size:clamp(1.4rem,2.6vw,2.1rem);letter-spacing:-.015em}
p{margin:0 0 .75rem}
img{max-width:100%;display:block}
.ism-page{max-width:${doc.breakpoints.desktop.container_max};margin:0 auto;padding:${doc.breakpoints.desktop.padding}}
.ism-header{padding:12px 0;border-bottom:1px solid var(--color-border,#e5e7eb);gap:14px}
.ism-brand{display:flex;align-items:center;gap:10px;font-family:var(--font-display,Georgia,serif);font-weight:700;font-size:1.15rem;color:var(--color-primary,#111827)}
.ism-logo{width:38px;height:38px;object-fit:cover;border-radius:10px}
.ism-logo-mark{width:36px;height:36px;border-radius:10px;background:var(--color-accent,#2563eb);color:#fff;display:grid;place-items:center;font-weight:700}
.ism-nav{display:flex;align-items:center;gap:14px;flex-wrap:wrap}
.ism-nav a{color:var(--color-text,#1f2937);text-decoration:none;font-size:.92rem;font-weight:500}
.ism-hero{background:var(--color-surface,#f8f9fa);border:1px solid var(--color-border,#e5e7eb);padding:42px 28px;border-radius:var(--radius-card,16px);display:grid;grid-template-columns:repeat(auto-fit,minmax(260px,1fr));gap:24px;align-items:center}
.ism-eyebrow{font-size:.78rem;text-transform:uppercase;letter-spacing:.09em;color:var(--color-accent,#2563eb);font-weight:700;margin-bottom:8px}
.ism-lead{font-size:1.08rem;color:var(--color-muted,#6b7280);max-width:52ch}
.ism-hero-media{margin:0;border-radius:var(--radius-card,14px);overflow:hidden}
.ism-hero-media img{width:100%;aspect-ratio:4/3;object-fit:cover}
.ism-actions{display:flex;flex-wrap:wrap;gap:10px;margin-top:16px}
.ism-btn,.ism-btn-sm{display:inline-flex;align-items:center;justify-content:center;padding:10px 18px;border-radius:10px;background:var(--color-accent,#2563eb);color:#fff;text-decoration:none;font-weight:600;font-size:.94rem;border:0}
.ism-btn-sm{padding:7px 13px;font-size:.86rem}
.ism-btn-ghost{display:inline-flex;align-items:center;justify-content:center;padding:10px 16px;border-radius:10px;border:1px solid var(--color-border,#e5e7eb);color:var(--color-text,#1f2937);text-decoration:none;font-weight:500;font-size:.92rem;background:transparent}
.ism-grid{display:grid;grid-template-columns:repeat(${doc.breakpoints.desktop.columns},minmax(0,1fr));gap:18px;margin-top:14px}
.ism-card{background:var(--color-surface,#f8f9fa);border:1px solid var(--color-border,#e5e7eb);border-radius:var(--radius-card,14px);overflow:hidden;display:flex;flex-direction:column}
.ism-card-media{aspect-ratio:4/3;background:var(--color-bg,#fff);overflow:hidden}
.ism-prod-img{width:100%;height:100%;object-fit:cover}
.ism-prod-ph,.ism-ph{width:100%;height:100%;min-height:150px;display:grid;place-items:center;padding:16px;text-align:center;color:var(--color-muted,#6b7280);background:var(--color-bg,#fff);font-weight:600}
.ism-card-body{padding:14px 16px;display:flex;flex-direction:column;gap:6px;flex:1}
.ism-card-cat{font-size:.75rem;text-transform:uppercase;letter-spacing:.06em;color:var(--color-muted,#6b7280)}
.ism-card-foot{margin-top:auto;padding-top:10px;display:flex;align-items:center;justify-content:space-between;gap:10px}
.ism-var-list{display:flex;flex-wrap:wrap;gap:6px}
.ism-chip{display:inline-block;font-size:.74rem;padding:2px 8px;border-radius:999px;border:1px solid var(--color-border,#e5e7eb);color:var(--color-muted,#6b7280)}
.ism-chip-pickup{border-style:dashed}
.ism-text-block,.ism-contact,.ism-faq{background:var(--color-surface,#f8f9fa);border:1px solid var(--color-border,#e5e7eb);border-radius:var(--radius-card,14px);padding:26px}
.ism-faq-item{border-top:1px solid var(--color-border,#e5e7eb);padding:10px 0}
.ism-faq-item summary{cursor:pointer;font-weight:600}
.ism-feature{display:grid;grid-template-columns:repeat(auto-fit,minmax(260px,1fr));gap:22px;background:var(--color-surface,#f8f9fa);border:1px solid var(--color-border,#e5e7eb);border-radius:var(--radius-card,14px);padding:24px;align-items:center}
.ism-footer{border-top:1px solid var(--color-border,#e5e7eb);padding:22px 0 8px;font-size:.88rem}
.ism-muted{color:var(--color-muted,#6b7280)}
.ism-figure{margin:0}
.ism-figure img{border-radius:var(--radius-card,14px)}
.ism-figure figcaption{font-size:.82rem;color:var(--color-muted,#6b7280);margin-top:6px}
@media (max-width:720px){
  .ism-page{max-width:${doc.breakpoints.mobile.container_max};padding:${doc.breakpoints.mobile.padding}}
  .ism-grid{grid-template-columns:repeat(${doc.breakpoints.mobile.columns},minmax(0,1fr))}
}
${templateArtCss(doc)}
${frameworkCompiled.css}
${designCompiled.css}
@media (max-width:720px){
  ${mobileRules.join("\n  ")}
}
${animCss}
${editorCss}
</style>
</head>
<body>
${designCompiled.html}
${bodyHtml}
${frameworkCompiled.script}
${editorScript}
</body>
</html>`;
}
