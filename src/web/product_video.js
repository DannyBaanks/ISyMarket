// Videos de producto del catálogo («Mi negocio» → Catálogo → ficha de un producto).
// Lógica pura probable en Bun (límite y firma del contenedor) + pasos que sólo corren
// en el navegador (compatibilidad de reproducción). El backend decides al final: aquí
// sólo fallamos rápido, sin gastar la subida de archivos que no pueden servir.

/** Límite real del servidor: 7 MiB por clip (MAX_VIDEO_BYTES en src/commerce/product_video.ts). */
export const VIDEO_MAX_BYTES = 7 * 1024 * 1024;

/** Tipos que ofrece el selector de archivos: sólo MP4 y WebM, lo que acepta el servidor. */
export const VIDEO_ACCEPT = ["video/mp4", "video/webm", ".mp4", ".webm"].join(",");

/** Mismas URL que acepta el servidor (safeVideoUrl → LOCAL_VIDEO_RE en sitegen.ts):
 *  nada de enlaces externos, sólo clips subidos a este sitio en /media/med_<id>.mp4|.webm. */
export const PRODUCT_VIDEO_URL_RE = /^\/media\/med_[A-Za-z0-9_-]{8,40}\.(mp4|webm)$/;

/** Sin video (null o vacío) es válido; con video, sólo una URL propia /media/…mp4|webm. */
export function validProductVideoUrl(value) {
  const s = String(value ?? "").trim();
  if (!s) return true;
  return PRODUCT_VIDEO_URL_RE.test(s);
}

export const VIDEO_FORMAT_LABELS = { mp4: "MP4", webm: "WebM" };

/** Lee la firma real del archivo (magic bytes), no lo que declara el nombre. */
export function sniffVideoBytes(bytes) {
  const b = bytes ?? new Uint8Array(0);
  const ascii = (from, to) => String.fromCharCode(...b.subarray(from, Math.min(to, b.length)));
  if (b.length >= 12 && ascii(4, 8) === "ftyp") return "mp4";
  if (b.length >= 16 && b[0] === 0x1a && b[1] === 0x45 && b[2] === 0xdf && b[3] === 0xa3 && ascii(0, 64).includes("webm")) return "webm";
  return null;
}

/**
 * Decide si el clip puede subirse: 7 MiB máximo y contenedor MP4 o WebM (firma real).
 * La validación fina (marca ftyp conocida, pista de video real) es del servidor; aquí
 * fallamos rápido con mensaje claro antes de mover 7 MiB por la red.
 */
export function planProductVideo({ bytes, size, name, type }) {
  const label = String(name || "video");
  if (!(size > 0) || !bytes?.length) return { ok: false, error: `No pudimos leer «${label}».` };
  if (size > VIDEO_MAX_BYTES) return { ok: false, error: `«${label}» pesa más de 7 MB: el límite real por video.` };
  const sniffed = sniffVideoBytes(bytes) || (/\.mp4$/i.test(label) ? "mp4" : /\.webm$/i.test(label) ? "webm" : null);
  if (!sniffed) return { ok: false, error: `«${label}» no es un video de los aceptados: MP4 o WebM.` };
  const fmt = VIDEO_FORMAT_LABELS[sniffed] || sniffed.toUpperCase();
  return {
    ok: true, sniffed, mime: sniffed === "webm" ? "video/webm" : "video/mp4",
    note: `${fmt} listo: se sube tal cual y el servidor revisa que sea un video real.`,
  };
}

/** Compatibilidad del navegador con el contenedor: "" = seguro que no puede reproducir. */
export function canPlayVideoType(mime) {
  if (typeof document === "undefined") return "probably";
  const v = document.createElement("video");
  return typeof v.canPlayType === "function" ? v.canPlayType(String(mime || "")) : "";
}

/**
 * Comprueba que ESTE navegador pueda reproducir el clip ya subido: carga sólo los
 * metadatos (preload=metadata, silenciado) y resuelve false si no decodifica el
 * contenedor o el códec. Nunca reproduce ni suena (la ficha no tiene autoplay).
 */
export function videoPlayable(url, timeoutMs = 15000) {
  return new Promise((resolve) => {
    if (typeof document === "undefined") return resolve(true);
    const v = document.createElement("video");
    const done = (ok) => {
      clearTimeout(timer);
      v.removeAttribute("src");
      try { v.load(); } catch {}
      resolve(ok);
    };
    const timer = setTimeout(() => done(false), timeoutMs);
    v.preload = "metadata";
    v.muted = true;
    v.addEventListener("loadedmetadata", () => done(true), { once: true });
    v.addEventListener("error", () => done(false), { once: true });
    v.src = url;
  });
}
