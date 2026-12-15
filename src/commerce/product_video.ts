import { requireScope, type Principal } from "../core/auth";
import { appendEvent } from "../core/audit";
import type { DB } from "../core/db";
import { invalid, newId, notFound, nowIso, sha256Hex } from "../core/util";
import { actsForProvider } from "../market/catalog";
import { siteText } from "./sitegen";

/*
 Product clips (MP4/WebM): same ownership and tenancy model as merchant photos (site_media),
 but their own table (site_product_videos) so the photo pipeline stays untouched. Only
 magic-byte-verified containers are accepted — MP4 needs an ftyp box with a known major
 brand AND a real video track (hdlr 'vide' / codec sample entry), WebM needs the EBML
 signature plus a "webm" DocType. Never trusts the file extension or declared mime.
 Clips are capped at 7 MiB, which fits under the 8 MiB request cap with multipart overhead.
 Bytes are stored and served from this database (/media/<id>.mp4|webm): nothing is ever
 uploaded to third parties. GET honors single-range requests (206 partial content,
 416 unsatisfiable) with explicit Content-Length. Ids keep the shared `med_` prefix: every
 validator (sitegen safeVideoUrl, document PRODUCT_VIDEO_RE, sanitize LOCAL_VIDEO_RE,
 web/tienda.js) only accepts /media/med_*.mp4|.webm, while the bytes stay in their own table.
*/

export const MAX_VIDEO_BYTES = 7 * 1024 * 1024;

export const VIDEO_MIME_TO_EXT: Record<string, "mp4" | "webm"> = {
  "video/mp4": "mp4",
  "video/webm": "webm",
};

// MP4 major (ftyp) brands produced by real encoders/cameras.
const MP4_BRANDS = new Set(["isom", "iso2", "iso3", "iso4", "mp41", "mp42", "avc1", "dash", "msdh", "qt  ", "M4V ", "3gp4", "3gp5", "3g2a"]);

// Handled video track markers: hdlr 'vide' or a known codec sample entry inside a trak box.
const MP4_VIDEO_TRACK_TAGS = ["vide", "avc1", "hvc1", "hev1", "mp4v", "vp09", "av01"];

/** Reject anything that is not a real MP4 (ftyp + known brand + video track) or WebM (EBML + "webm" DocType). */
export function validateVideoBinary(bytes: Uint8Array): { mime: "video/mp4" | "video/webm"; sha256: string; bytes: number } {
  if (bytes.byteLength === 0) throw invalid("empty video payload");
  if (bytes.byteLength > MAX_VIDEO_BYTES) throw invalid("video exceeds 7 MB limit");
  const whole = Buffer.from(bytes);
  const ascii = (from: number, to: number) => whole.subarray(from, Math.min(to, bytes.byteLength)).toString("latin1");
  let mime: "video/mp4" | "video/webm";
  if (bytes.byteLength >= 32 && ascii(4, 8) === "ftyp") {
    const brand = ascii(8, 12);
    if (!MP4_BRANDS.has(brand)) throw invalid("unsupported MP4 brand in ftyp box");
    const hasVideoTrack = MP4_VIDEO_TRACK_TAGS.some((tag) => whole.indexOf(tag, 8) !== -1);
    if (!hasVideoTrack) throw invalid("MP4 has no video track");
    mime = "video/mp4";
  } else if (
    bytes.byteLength >= 16 &&
    bytes[0] === 0x1a && bytes[1] === 0x45 && bytes[2] === 0xdf && bytes[3] === 0xa3 &&
    whole.subarray(0, 64).indexOf("webm") !== -1
  ) {
    mime = "video/webm";
  } else {
    throw invalid("unsupported video binary (magic bytes must be MP4 or WebM)");
  }
  return { mime, sha256: sha256Hex(bytes), bytes: bytes.byteLength };
}

/** Upload a merchant-owned product clip bound to this site. Same owner rule as photos. */
export function uploadProductVideo(db: DB, p: Principal, siteId: string, input: { bytes: Uint8Array; filename?: string; declaredMime?: string }) {
  requireScope(p, "site:write");
  const s = db.query("SELECT id, provider_id, slug FROM sites WHERE id = ?").get(siteId) as
    | { id: string; provider_id: string }
    | null;
  if (!s || !actsForProvider(db, p, s.provider_id)) throw notFound("site not found");
  const info = validateVideoBinary(input.bytes);
  const ext = VIDEO_MIME_TO_EXT[info.mime]!;
  const cleanName = siteText(input.filename ?? `clip.${ext}`, "filename", 120) || `clip.${ext}`;
  return db.transaction(() => {
    // med_ prefix (not vid_): sitegen/document/sanitize/tienda.js validators only accept
    // /media/med_<id>.mp4|.webm, and setProducts cross-checks this id against site_product_videos.
    const id = newId("med");
    const now = nowIso();
    db.query(
      `INSERT INTO site_product_videos (id, site_id, filename, mime, bytes, sha256, content, uploaded_by, created_at)
       VALUES (?,?,?,?,?,?,?,?,?)`,
    ).run(id, siteId, cleanName, info.mime, info.bytes, info.sha256, input.bytes, p.userId, now);
    appendEvent(db, {
      actor: p.userId,
      type: "site.video_uploaded",
      entity: "site",
      entityId: siteId,
      data: { video_id: id, mime: info.mime, bytes: info.bytes, sha256: info.sha256 },
    });
    return { id, url: `/media/${id}.${ext}`, filename: cleanName, role: "product_video", mime: info.mime, bytes: info.bytes, sha256: info.sha256, created_at: now };
  }).immediate();
}

type ParsedRange = "unsatisfiable" | null | { start: number; end: number };

/** Single-range parser per RFC 9110 §14.2. Malformed/multi-range headers are ignored (serve 200 full). */
function parseRange(header: string | null, total: number): ParsedRange {
  if (!header) return null;
  const h = header.trim();
  if (h.includes(",")) return null;
  const m = /^bytes=(\d*)-(\d*)$/.exec(h);
  if (!m || (m[1] === "" && m[2] === "")) return null;
  if (m[1] !== "") {
    const start = Number(m[1]);
    if (!Number.isSafeInteger(start) || start >= total) return "unsatisfiable";
    let end = m[2] !== "" ? Number(m[2]) : total - 1;
    if (!Number.isSafeInteger(end) || end >= total) end = total - 1;
    if (start > end) return "unsatisfiable";
    return { start, end };
  }
  const suffix = Number(m[2]);
  if (!Number.isSafeInteger(suffix)) return null;
  if (suffix === 0) return "unsatisfiable";
  return { start: Math.max(0, total - suffix), end: total - 1 };
}

/**
 * Serve stored media bytes with the real Content-Type, explicit Content-Length and
 * single-range support: 206 + Content-Range for satisfiable ranges, 416 + `bytes * / total`
 * for unsatisfiable ones, 200 full otherwise. Shared by photos and product clips.
 */
export function mediaResponse(content: Uint8Array, mime: string, sha256: string, rangeHeader: string | null): Response {
  const total = content.byteLength;
  const base: Record<string, string> = {
    "content-type": mime,
    "x-content-type-options": "nosniff",
    "referrer-policy": "no-referrer",
    "cache-control": "public, max-age=31536000, immutable",
    etag: `"${sha256.slice(0, 32)}"`,
    "accept-ranges": "bytes",
  };
  const range = parseRange(rangeHeader, total);
  if (range === "unsatisfiable") {
    return new Response(null, { status: 416, headers: { ...base, "content-range": `bytes */${total}` } });
  }
  if (!range) {
    return new Response(Buffer.from(content), { status: 200, headers: { ...base, "content-length": String(total) } });
  }
  const len = range.end - range.start + 1;
  return new Response(Buffer.from(content.subarray(range.start, range.end + 1)), {
    status: 206,
    headers: { ...base, "content-length": String(len), "content-range": `bytes ${range.start}-${range.end}/${total}` },
  });
}

/** GET /media/<vid>.mp4|.webm — serve a stored product clip (Range aware). Returns null when id/ext mismatch. */
export function serveProductVideo(db: DB, videoId: string, ext: string, rangeHeader: string | null): Response | null {
  const row = db.query("SELECT mime, content, sha256 FROM site_product_videos WHERE id = ?").get(videoId) as
    | { mime: string; content: Uint8Array; sha256: string }
    | null;
  if (!row || VIDEO_MIME_TO_EXT[row.mime] !== ext) return null;
  return mediaResponse(row.content, row.mime, row.sha256, rangeHeader);
}
