import { lookup } from "node:dns/promises";
import { createHash } from "node:crypto";
import { isIP } from "node:net";
import { invalid } from "./util";

/*
 Parser-based HTML/CSS sanitizers, hash-based CSP builder, and DNS-aware SSRF guard.
 Replaces fragile regex denylists so obfuscated payloads (<img/onerror=...>, HTML entities,
 CSS hex escapes like u\72l(...), or DNS rebinding) fail closed.
*/

const ALLOWED_HTML_TAGS = new Set([
  "div", "section", "article", "aside", "header", "footer", "main", "nav",
  "h1", "h2", "h3", "h4", "h5", "h6", "p", "span", "strong", "em", "b", "i", "u", "s", "small", "mark",
  "br", "hr", "ul", "ol", "li", "dl", "dt", "dd", "figure", "figcaption", "blockquote", "pre", "code",
  "table", "thead", "tbody", "tfoot", "tr", "th", "td", "details", "summary", "a", "img", "picture", "source",
]);

const FORBIDDEN_HTML_TAGS = new Set([
  "script", "iframe", "object", "embed", "form", "input", "textarea", "select", "button",
  "meta", "link", "base", "style", "svg", "math", "template", "noscript", "applet", "frame", "frameset", "portal",
]);

const ALLOWED_HTML_ATTRS = new Set([
  "class", "id", "title", "role", "tabindex", "open", "loading", "decoding",
  "alt", "width", "height", "src", "href", "target", "rel", "colspan", "rowspan", "media", "type",
]);

const NAMED_ENTITIES: Record<string, string> = {
  amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", colon: ":", tab: "\t", newline: "\n", nbsp: " ",
};

/** Decode HTML character references (named, decimal, hex) so obfuscated schemes cannot slip past checks. */
export function decodeHtmlEntities(input: string): string {
  return input.replace(/&(#x[0-9a-f]+|#[0-9]+|[a-z][a-z0-9]{1,12});?/gi, (_m, body: string) => {
    const low = body.toLowerCase();
    if (low.startsWith("#x")) {
      const cp = Number.parseInt(low.slice(2), 16);
      return Number.isFinite(cp) && cp > 0 && cp <= 0x10ffff ? String.fromCodePoint(cp) : "";
    }
    if (low.startsWith("#")) {
      const cp = Number.parseInt(low.slice(1), 10);
      return Number.isFinite(cp) && cp > 0 && cp <= 0x10ffff ? String.fromCodePoint(cp) : "";
    }
    return NAMED_ENTITIES[low] ?? "";
  });
}

function validateHtmlUrlAttr(attrName: string, rawValue: string, field: string): string {
  const decoded = decodeHtmlEntities(rawValue).replace(/[\u0000-\u0020\u007f]+/g, "").trim();
  if (!decoded) return "";
  if (/^(javascript|vbscript|data|file|blob):/i.test(decoded)) {
    throw invalid(`${field} must not contain javascript/data URIs`);
  }
  if (attrName === "href") {
    if (decoded.startsWith("#") && /^#[a-zA-Z0-9_-]{1,64}$/.test(decoded)) return decoded;
    if (decoded.startsWith("/tienda/") && /^\/tienda\/[a-z0-9-]+(\?sku=[A-Za-z0-9_%-]+)?$/.test(decoded)) return decoded;
    if (/^(https:\/\/|mailto:|tel:)/i.test(decoded)) {
      try {
        const u = new URL(decoded);
        if (["https:", "mailto:", "tel:"].includes(u.protocol)) return u.toString();
      } catch {}
    }
    throw invalid(`${field} contains an unsafe href URL`);
  }
  // src
  if (/^\/media\/med_[0-9a-z]{26}\.(png|jpg|webp)$/.test(decoded)) return decoded;
  if (/^https:\/\//i.test(decoded)) {
    try {
      const u = new URL(decoded);
      if (u.protocol === "https:") return u.toString();
    } catch {}
  }
  throw invalid(`${field} contains an unsafe src URL`);
}

function escAttr(v: string): string {
  return v.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

/**
 * Parser-based strict allowlist HTML sanitizer for custom_block.html.
 * Tokenizes tags & attributes character-by-character so slash-separated attributes
 * (<img/onerror=1>), entity-encoded URIs (&#x6a;avascript:), and SVG/MathML tags are rejected.
 */
export function sanitizeAllowlistHtml(raw: unknown, field = "custom_block.html", maxLen = 4000): string {
  if (raw === undefined || raw === null) return "";
  if (typeof raw !== "string") throw invalid(`${field} must be a string`);
  const s = raw.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, "").trim();
  if (!s) return "";
  if (s.length > maxLen) throw invalid(`${field} exceeds ${maxLen} chars`);

  let i = 0;
  let out = "";
  const len = s.length;

  while (i < len) {
    const ch = s[i]!;
    if (ch !== "<") {
      out += ch;
      i++;
      continue;
    }

    // HTML comments are stripped cleanly
    if (s.startsWith("<!--", i)) {
      const end = s.indexOf("-->", i + 4);
      if (end === -1) throw invalid(`${field} has an unclosed HTML comment`);
      i = end + 3;
      continue;
    }

    // Reject processing instructions, doctypes, CDATA
    if (s[i + 1] === "?" || s[i + 1] === "!") {
      throw invalid(`${field} contains forbidden HTML declaration`);
    }

    i++; // consume '<'
    const closing = s[i] === "/";
    if (closing) i++;

    const nameStart = i;
    while (i < len && /[a-zA-Z0-9:-]/.test(s[i]!)) i++;
    const tag = s.slice(nameStart, i).toLowerCase();
    if (!tag) throw invalid(`${field} contains malformed HTML tag`);

    if (FORBIDDEN_HTML_TAGS.has(tag)) {
      throw invalid(`${field} contains forbidden active or form HTML tags`);
    }
    if (!ALLOWED_HTML_TAGS.has(tag)) {
      throw invalid(`${field} contains disallowed HTML tag <${tag}>`);
    }

    if (closing) {
      while (i < len && /\s/.test(s[i]!)) i++;
      if (s[i] !== ">") throw invalid(`${field} contains malformed closing tag </${tag}>`);
      i++;
      out += `</${tag}>`;
      continue;
    }

    const attrs: Array<[string, string | null]> = [];
    let selfClosing = false;

    while (i < len) {
      // Skip whitespace AND stray '/' separators between attributes (fixes <img/onerror=1>)
      while (i < len && /[\s/]/.test(s[i]!)) {
        if (s[i] === "/" && s[i + 1] === ">") {
          selfClosing = true;
          i++;
          break;
        }
        i++;
      }
      if (i >= len) throw invalid(`${field} contains unclosed tag <${tag}>`);
      if (s[i] === ">") {
        i++;
        break;
      }

      const aStart = i;
      while (i < len && !/[\s=/>"'<`]/.test(s[i]!)) i++;
      const attrName = s.slice(aStart, i).toLowerCase();
      if (!attrName) throw invalid(`${field} contains malformed attribute in <${tag}>`);

      if (attrName.startsWith("on")) {
        throw invalid(`${field} must not contain inline event handlers`);
      }
      if (attrName === "style" || attrName === "srcdoc" || attrName === "formaction" || attrName === "xlink:href") {
        throw invalid(`${field} contains forbidden attribute ${attrName}`);
      }
      const isAllowedData = attrName.startsWith("data-") && !attrName.startsWith("data-editor") && /^data-[a-z0-9-]{1,32}$/.test(attrName);
      const isAllowedAria = attrName.startsWith("aria-") && /^aria-[a-z0-9-]{1,24}$/.test(attrName);
      if (!ALLOWED_HTML_ATTRS.has(attrName) && !isAllowedData && !isAllowedAria) {
        throw invalid(`${field} contains disallowed attribute ${attrName}`);
      }

      while (i < len && /\s/.test(s[i]!)) i++;
      let attrVal: string | null = null;
      if (s[i] === "=") {
        i++;
        while (i < len && /\s/.test(s[i]!)) i++;
        if (s[i] === '"' || s[i] === "'") {
          const quote = s[i++]!;
          const vStart = i;
          while (i < len && s[i] !== quote) i++;
          if (i >= len) throw invalid(`${field} contains unclosed attribute quote`);
          attrVal = s.slice(vStart, i);
          i++;
        } else {
          const vStart = i;
          while (i < len && !/[\s>]/.test(s[i]!)) i++;
          attrVal = s.slice(vStart, i);
        }
      }

      if (attrName === "href" || attrName === "src") {
        const safeUrl = validateHtmlUrlAttr(attrName, attrVal ?? "", field);
        attrs.push([attrName, safeUrl]);
      } else if (attrName === "target") {
        const cleanTarget = attrVal === "_blank" || attrVal === "_top" ? attrVal : "_self";
        attrs.push([attrName, cleanTarget]);
      } else {
        if (attrVal !== null && /(javascript|vbscript|data)\s*:/i.test(decodeHtmlEntities(attrVal))) {
          throw invalid(`${field} must not contain javascript/data URIs`);
        }
        attrs.push([attrName, attrVal]);
      }
    }

    // Force rel="noopener noreferrer" on target="_blank" anchors
    if (tag === "a" && attrs.some(([k, v]) => k === "target" && v === "_blank")) {
      const relIdx = attrs.findIndex(([k]) => k === "rel");
      if (relIdx >= 0) attrs[relIdx] = ["rel", "noopener noreferrer"];
      else attrs.push(["rel", "noopener noreferrer"]);
    }

    const renderedAttrs = attrs
      .map(([k, v]) => (v === null ? ` ${k}` : ` ${k}="${escAttr(v)}"`))
      .join("");
    out += `<${tag}${renderedAttrs}${selfClosing ? " /" : ""}>`;
  }

  return out;
}

/** Decode CSS backslash escapes (CSS Syntax Level 3) and strip comments before validation. */
export function decodeCssEscapes(css: string): string {
  const noComments = css.replace(/\/\*[\s\S]*?\*\//g, "");
  return noComments.replace(/\\([0-9a-fA-F]{1,6})\s?|\\([\s\S])/g, (_m, hex?: string, ch?: string) => {
    if (hex) {
      const cp = Number.parseInt(hex, 16);
      return Number.isFinite(cp) && cp > 0 && cp <= 0x10ffff ? String.fromCodePoint(cp) : "";
    }
    return ch ?? "";
  });
}

const MAX_SAFE_CSS = 12_000;

/**
 * Fail-closed CSS sanitizer resistant to CSS hex escapes (u\72 l, @\69mport), comments (u/*x*\/rl),
 * and HTML breakout (<style>/<script>).
 */
export function sanitizeSafeCss(raw: unknown, field = "custom_css", maxLen = MAX_SAFE_CSS): string {
  if (raw === undefined || raw === null || raw === "") return "";
  if (typeof raw !== "string") throw invalid(`${field} must be a string`);
  if (raw.length > maxLen) throw invalid(`${field} exceeds ${maxLen} chars`);
  const cleaned = raw.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, "");
  // Reject raw backslashes used for identifier/function obfuscation
  if (/\\[0-9a-fA-F]{1,6}/.test(cleaned)) {
    throw invalid(`${field} must not contain CSS hex escape sequences`);
  }
  const normalized = decodeCssEscapes(cleaned);
  const forbiddenRe = /<\/?style|<script|@import|@charset|@namespace|url\s*\(|image-set\s*\(|expression\s*\(|javascript\s*:|vbscript\s*:|behavior\s*:|-moz-binding|-webkit-binding/i;
  if (forbiddenRe.test(cleaned) || forbiddenRe.test(normalized)) {
    throw invalid(`${field} contains forbidden construct (no <style>, @import, url(), expression(), or javascript:)`);
  }
  return cleaned.trim();
}

/** Compute CSP 'sha256-...' hash for an inline script body. */
export function cspSha256(content: string): string {
  return `'sha256-${createHash("sha256").update(content, "utf8").digest("base64")}'`;
}

/**
 * Build a strict Content-Security-Policy for compiled store HTML.
 * Never emits `script-src 'unsafe-inline'`: only hashes of scripts explicitly marked
 * with `data-isymarket-trusted="1"` (or `'self'` for the editor bridge) are allowed.
 */
export function buildSiteCsp(html: string, opts: { editorMode?: boolean } = {}): string {
  const hashes = new Set<string>();
  const re = /<script\b[^>]*\bdata-isymarket-trusted="1"[^>]*>([\s\S]*?)<\/script>/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(html)) !== null) {
    const body = m[1] ?? "";
    if (body) hashes.add(cspSha256(body));
  }
  let scriptSrc = "'none'";
  if (opts.editorMode) {
    scriptSrc = hashes.size ? `'self' ${[...hashes].join(" ")}` : "'self'";
  } else if (hashes.size) {
    scriptSrc = [...hashes].join(" ");
  }
  return (
    "sandbox allow-scripts allow-popups allow-popups-to-escape-sandbox allow-top-navigation-by-user-activation; " +
    `default-src 'none'; script-src ${scriptSrc}; style-src 'unsafe-inline'; ` +
    "img-src https: http://127.0.0.1:* http://localhost:* data:; font-src data:; " +
    "connect-src 'none'; form-action 'none'; frame-ancestors 'self'; base-uri 'none'"
  );
}

/** True when an IPv4/IPv6 address belongs to loopback, private, link-local, or reserved ranges. */
export function isPrivateOrReservedIp(ipRaw: string): boolean {
  const ip = ipRaw.trim().toLowerCase();
  if (ip === "::1" || ip === "::" || ip.startsWith("fe80:") || ip.startsWith("fc") || ip.startsWith("fd")) return true;
  const v4 = ip.startsWith("::ffff:") ? ip.slice(7) : ip;
  if (isIP(v4) === 4) {
    const parts = v4.split(".").map(Number);
    if (parts.length !== 4 || parts.some((n) => Number.isNaN(n))) return true;
    const [a, b] = parts as [number, number, number, number];
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
    if (a >= 224) return true;
    return false;
  }
  return isIP(ip) !== 6;
}

/** Validate a remote URL including DNS resolution to prevent SSRF / DNS rebinding. */
export async function assertSafeRemoteUrl(rawUrl: string, opts: { allowHttp?: boolean } = {}): Promise<URL> {
  let u: URL;
  try {
    u = new URL(rawUrl);
  } catch {
    throw invalid("remote URL is invalid");
  }
  const allowedProtocols = opts.allowHttp ? ["https:", "http:"] : ["https:"];
  if (!allowedProtocols.includes(u.protocol)) throw invalid(`remote URL protocol ${u.protocol} is forbidden`);
  if (u.username || u.password) throw invalid("remote URL must not embed credentials");
  const host = u.hostname.toLowerCase();
  if (!host || host === "localhost" || host.endsWith(".local") || host.endsWith(".internal")) {
    throw invalid("remote URL host is forbidden");
  }
  if (isIP(host)) {
    if (isPrivateOrReservedIp(host)) throw invalid("remote URL points to a private/reserved IP");
    return u;
  }
  const records = await lookup(host, { all: true });
  if (!records.length) throw invalid("remote URL hostname could not be resolved");
  for (const r of records) {
    if (isPrivateOrReservedIp(r.address)) {
      throw invalid(`remote URL resolved to private/reserved IP (${r.address})`);
    }
  }
  return u;
}

/** SSRF-safe fetch wrapper: validates DNS on initial request and every redirect hop (max 3). */
export async function safeFetch(
  rawUrl: string,
  init: RequestInit = {},
  opts: { allowHttp?: boolean; maxRedirects?: number; fetchImpl?: typeof fetch } = {},
): Promise<Response> {
  const maxRedirects = opts.maxRedirects ?? 3;
  const doFetch = opts.fetchImpl ?? fetch;
  let current = rawUrl;
  for (let hop = 0; hop <= maxRedirects; hop++) {
    await assertSafeRemoteUrl(current, { allowHttp: opts.allowHttp });
    const res = await doFetch(current, { ...init, redirect: "manual" });
    if (res.status >= 300 && res.status < 400) {
      const loc = res.headers.get("location");
      if (!loc) return res;
      current = new URL(loc, current).toString();
      continue;
    }
    return res;
  }
  throw invalid("too many redirects");
}
