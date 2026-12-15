import { lookup } from "node:dns/promises";
import { createHash } from "node:crypto";
import { isIP } from "node:net";
import { checkServerIdentity } from "node:tls";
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
  "table", "thead", "tbody", "tfoot", "tr", "th", "td", "details", "summary", "a", "img", "picture", "source", "video",
]);

const FORBIDDEN_HTML_TAGS = new Set([
  "script", "iframe", "object", "embed", "form", "input", "textarea", "select", "button",
  "meta", "link", "base", "style", "svg", "math", "template", "noscript", "applet", "frame", "frameset", "portal",
]);

const ALLOWED_HTML_ATTRS = new Set([
  "class", "id", "title", "role", "tabindex", "open", "loading", "decoding",
  "alt", "width", "height", "src", "href", "target", "rel", "colspan", "rowspan", "media", "type",
  // <video>: native controls only, no autoplay, no event handlers. preload limited to none|metadata.
  "controls", "playsinline", "preload", "poster",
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

/** Allow remote storefront images only over HTTPS and never from local/private literal hosts. */
export function safeRemoteImageUrl(rawValue: string, field: string): string {
  let u: URL;
  try {
    u = new URL(rawValue);
  } catch {
    throw invalid(`${field} must be an absolute https URL or /media/ upload path`);
  }
  if (u.protocol !== "https:") throw invalid(`${field} must use https or a /media/ upload path`);
  if (u.username || u.password) throw invalid(`${field} must not contain credentials`);

  const host = u.hostname.toLowerCase().replace(/\.+$/, "");
  const ipHost = host.startsWith("[") && host.endsWith("]") ? host.slice(1, -1) : host;
  const ipVersion = isIP(ipHost);
  const localName =
    ipVersion === 0 &&
    (!host.includes(".") ||
      host === "localhost" ||
      host.endsWith(".localhost") ||
      host === "localhost.localdomain" ||
      host.endsWith(".localhost.localdomain") ||
      host.endsWith(".local") ||
      host.endsWith(".internal"));
  if (!host || localName || (ipVersion !== 0 && isPrivateOrReservedIp(ipHost))) {
    throw invalid(`${field} must not target a local or private host`);
  }
  return u.toString();
}

/** Self-only uploaded video: /media/<id>.mp4|.webm. Remote video URLs are never allowed in rendered HTML. */
const LOCAL_VIDEO_RE = /^\/media\/med_[A-Za-z0-9_-]{8,40}\.(mp4|webm)$/;
const VIDEO_PRELOAD_RE = /^(none|metadata)$/;

function validateHtmlUrlAttr(tag: string, attrName: string, rawValue: string, field: string): string {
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
  // <video src>: only this site's own /media/ uploads; remote/embedded video sources are refused on purpose.
  if (attrName === "src" && tag === "video") {
    if (LOCAL_VIDEO_RE.test(decoded)) return decoded;
    throw invalid(`${field} contains an unsafe video src URL (only /media/<id>.mp4|.webm is allowed)`);
  }
  // src / poster: images
  if (/^\/media\/med_[0-9a-z]{26}\.(png|jpg|webp)$/.test(decoded)) return decoded;
  if (/^https:\/\//i.test(decoded)) {
    return safeRemoteImageUrl(decoded, field);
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

      if (attrName === "href" || attrName === "src" || attrName === "poster") {
        const safeUrl = validateHtmlUrlAttr(tag, attrName, attrVal ?? "", field);
        attrs.push([attrName, safeUrl]);
      } else if (attrName === "preload") {
        // Compact storefront: never preload bytes the buyer didn't ask for (never "auto"/"metadata" abuse).
        attrs.push([attrName, attrVal && VIDEO_PRELOAD_RE.test(attrVal) ? attrVal : "metadata"]);
      } else if (attrName === "controls" || attrName === "playsinline") {
        attrs.push([attrName, null]);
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
    "img-src 'self' https: data:; media-src 'self'; font-src data:; " +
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
    const [a, b, c] = parts as [number, number, number, number];
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
    if (a === 192 && ((b === 0 && (c === 0 || c === 2)) || (b === 88 && c === 99))) return true;
    if (a === 198 && (b === 18 || b === 19 || (b === 51 && c === 100))) return true;
    if (a === 203 && b === 0 && c === 113) return true;
    if (a >= 224) return true;
    return false;
  }
  if (isIP(ip) !== 6) return true;
  // Normalize long and compressed spellings before classifying IPv6.
  if (ip.includes("%")) return true;
  const normalized = new URL("http://[" + ip + "]/").hostname.slice(1, -1);
  if (normalized !== ip) return isPrivateOrReservedIp(normalized);
  const mappedHex = /^::ffff:([0-9a-f]{1,4}):([0-9a-f]{1,4})$/.exec(ip);
  if (mappedHex) {
    const hi = Number.parseInt(mappedHex[1]!, 16);
    const lo = Number.parseInt(mappedHex[2]!, 16);
    return isPrivateOrReservedIp(`${hi >>> 8}.${hi & 0xff}.${lo >>> 8}.${lo & 0xff}`);
  }
  // Only global unicast, excluding transitional and documentation networks.
  return !/^[23][0-9a-f]{3}:/.test(ip) || /^(2001:(?:[0-9a-f]{0,2}|1[0-9a-f]{2}|db8):|2002:|3fff:)/.test(ip);
}

async function resolveDestination(rawUrl: string, opts: { allowHttp?: boolean }) {
  let u: URL;
  try {
    u = new URL(rawUrl);
  } catch {
    throw invalid("remote URL is invalid");
  }
  const allowedProtocols = opts.allowHttp ? ["https:", "http:"] : ["https:"];
  if (!allowedProtocols.includes(u.protocol)) throw invalid(`remote URL protocol ${u.protocol} is forbidden`);
  if (u.username || u.password) throw invalid("remote URL must not embed credentials");
  const host = u.hostname.toLowerCase().replace(/^\[|\]$/g, "");
  if (!host || host === "localhost" || host.endsWith(".local") || host.endsWith(".internal")) {
    throw invalid("remote URL host is forbidden");
  }
  if (isIP(host)) {
    if (isPrivateOrReservedIp(host)) throw invalid("remote URL points to a private/reserved IP");
    return { u, host, address: host };
  }
  const records = await lookup(host, { all: true });
  if (!records.length) throw invalid("remote URL hostname could not be resolved");
  for (const r of records) {
    if (isPrivateOrReservedIp(r.address)) {
      throw invalid(`remote URL resolved to private/reserved IP (${r.address})`);
    }
  }
  return { u, host, address: records[0]!.address };
}

/** Validation alone does not pin a subsequent connection. Use safeFetch for I/O. */
export async function assertSafeRemoteUrl(rawUrl: string, opts: { allowHttp?: boolean } = {}): Promise<URL> {
  return (await resolveDestination(rawUrl, opts)).u;
}

/** SSRF-safe fetch wrapper: validates DNS on initial request and every redirect hop (max 3). */
export async function safeFetch(
  rawUrl: string,
  init: RequestInit = {},
  opts: { allowHttp?: boolean; maxRedirects?: number; fetchImpl?: (url: string, options: BunFetchRequestInit) => Promise<Response> } = {},
): Promise<Response> {
  const maxRedirects = opts.maxRedirects ?? 3;
  if (!Number.isSafeInteger(maxRedirects) || maxRedirects < 0 || maxRedirects > 20) throw invalid("invalid redirect limit");
  const doFetch = opts.fetchImpl ?? fetch;
  let headers = new Headers(init.headers);
  let current = rawUrl;
  for (let hop = 0; hop <= maxRedirects; hop++) {
    const { u, host, address } = await resolveDestination(current, opts);
    // Pin the socket to the checked address. Keep the original HTTP and TLS
    // identity. A fresh direct connection cannot inherit another origin's pool.
    const target = new URL(u);
    target.hostname = isIP(address) === 6 ? "[" + address + "]" : address;
    if (isIP(target.hostname.replace(/^\[|\]$/g, "")) === 0) throw invalid("unresolved remote destination");
    headers.set("host", u.host);
    const options: BunFetchRequestInit = {
      method: init.method, body: init.body, signal: init.signal, headers: new Headers(headers),
      redirect: "manual", proxy: false, keepalive: false,
      tls: u.protocol === "https:" ? {
        serverName: host, rejectUnauthorized: true,
        checkServerIdentity: (_, cert) => checkServerIdentity(host, cert),
      } : undefined,
    };
    const res = await doFetch(target.href, options);
    if (res.status >= 300 && res.status < 400) {
      const loc = res.headers.get("location");
      if (!loc) return res;
      await res.body?.cancel();
      const next = new URL(loc, u);
      if (next.origin !== u.origin) {
        // Drop custom authorization headers too, not just the standard names.
        headers = new Headers();
        if (init.body != null) throw invalid("cross-origin redirect with request body");
      }
      current = next.href;
      continue;
    }
    return res;
  }
  throw invalid("too many redirects");
}
