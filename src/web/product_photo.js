// Fotos de producto del catálogo («Mi negocio» → Catálogo → ficha de un producto o servicio).
// Lógica pura (probable en Bun, sin DOM) + pasos de canvas que sólo corren en el navegador.
// Regla del hackatón: el canvas nunca llama a IA. Aquí sólo hay recorte/escala deterministas.

/** Límite real del servidor: 5 MB por foto (MAX_IMAGE_BYTES en src/api/server.ts). */
export const PHOTO_MAX_BYTES = 5 * 1024 * 1024;

/** La foto de producto se cuadra a 1200 × 1200 (JPEG) como en la Guía para fotos. */
export const PRODUCT_PHOTO_SIZE = 1200;

/** Calidad JPEG de la optimización local al aplicar. */
export const PHOTO_JPEG_QUALITY = 0.86;

/** Tipos que el selector de archivos ofrece. Los formatos reales se describen al momento. */
export const PHOTO_ACCEPT = [
  "image/jpeg", "image/png", "image/webp", "image/heic", "image/heif",
  "image/avif", "image/bmp", "image/gif",
  ".jpg", ".jpeg", ".png", ".webp", ".heic", ".heif", ".avif", ".bmp", ".gif",
].join(",");

/** Mismas rutas que acepta el servidor (safeImageUrl en src/commerce/sitegen.ts). */
export const PHOTO_URL_RE = /^https:\/\/\S+$/;
export const MEDIA_URL_RE = /^\/media\/med_[A-Za-z0-9_-]{8,40}\.(png|jpg|webp)$/;

/** Un enlace https:// o una foto propia servida en /media/…; nada más pasa la validación. */
export function validProductImageUrl(value) {
  const s = String(value ?? "").trim();
  if (!s) return true; // sin foto es válido
  return MEDIA_URL_RE.test(s) || PHOTO_URL_RE.test(s);
}

/** Formatos reales que describe la ficha, tal como los trata la app una vez aplicados. */
export const PHOTO_FORMAT_LABELS = {
  jpeg: "JPG",
  png: "PNG",
  webp: "WebP",
  heic: "HEIC/HEIF",
  heif: "HEIC/HEIF",
  avif: "AVIF",
  bmp: "BMP",
  gif: "GIF",
};

/** Lee la firma real del archivo (magic bytes), no lo que declara el nombre. */
export function sniffPhotoBytes(bytes) {
  const b = bytes ?? new Uint8Array(0);
  if (b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "jpeg";
  if (b.length >= 12 && b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) return "png";
  if (b.length >= 12 && String.fromCharCode(b[0], b[1], b[2], b[3]) === "RIFF" && String.fromCharCode(b[8], b[9], b[10], b[11]) === "WEBP") return "webp";
  if (b.length >= 6 && (String.fromCharCode(b[0], b[1], b[2], b[3]) === "GIF7" || String.fromCharCode(b[0], b[1], b[2], b[3]) === "GIF8")) return "gif";
  if (b.length >= 2 && b[0] === 0x42 && b[1] === 0x4d) return "bmp";
  if (b.length >= 12 && String.fromCharCode(b[4], b[5], b[6], b[7]) === "ftyp") {
    const brand = String.fromCharCode(b[8], b[9], b[10], b[11]).replace(/\0.*$/, "");
    if (["avif", "avis"].includes(brand)) return "avif";
    if (["heic", "heix", "hevc", "hevx", "mif1", "msf1"].includes(brand)) return "heic";
  }
  return null;
}

/**
 * Decide cómo tratar cada foto con formato real:
 * - jpg/png/webp: sube tal cual (el servidor valida la firma).
 * - heic/heif: la sube el servidor y la convierte a JPG antes de guardarla.
 * - avif/bmp/gif: conversión LOCAL a JPG con canvas, sólo si el navegador los decodifica
 *   (del GIF se toma el primer cuadro: queda estático).
 * Toda respuesta describe el formato real detectado; nunca inventa soporte.
 */
export function planProductPhoto({ bytes, size, name, type }) {
  const label = String(name || "foto");
  if (!(size > 0) || !bytes?.length) return { ok: false, error: `No pudimos leer «${label}».` };
  if (size > PHOTO_MAX_BYTES) return { ok: false, error: `«${label}» pesa más de 5 MB: el límite real por foto.` };
  const sniffed = sniffPhotoBytes(bytes) || (/\.jpe?g$/i.test(label) ? "jpeg" : /type\/heic|type\/heif/.test(type || "") ? "heic" : null);
  if (!sniffed) return { ok: false, error: `«${label}» no es una foto: se aceptan JPG, PNG, WebP, HEIC/HEIF, AVIF, BMP y GIF.` };
  const fmt = PHOTO_FORMAT_LABELS[sniffed] || sniffed.toUpperCase();
  if (["avif", "bmp", "gif"].includes(sniffed)) {
    return { ok: true, kind: sniffed, localConvert: true, sniffed,
      note: `${fmt} detectado: se convierte a JPG en tu navegador (si puede abrirlo) y del GIF se toma el primer cuadro.` };
  }
  if (sniffed === "heic") {
    return { ok: true, kind: sniffed, localConvert: false, sniffed,
      note: `${fmt} detectado: se convierte a JPG en el servidor al aplicar.` };
  }
  return { ok: true, kind: sniffed, localConvert: false, sniffed,
    note: `${fmt} detectado: se ajusta a ${PRODUCT_PHOTO_SIZE} × ${PRODUCT_PHOTO_SIZE} JPG.` };
}

/** Encuadre de foto de producto: zoom 1–2.5 y punto visible 0–100 % en cada eje (igual que portada/perfil). */
export function clampPhotoFrame(value) {
  const number = (raw, fallback) => {
    const n = Number(raw);
    return Number.isFinite(n) ? n : fallback;
  };
  return {
    zoom: Math.min(2.5, Math.max(1, number(value?.zoom, 1))),
    x: Math.min(100, Math.max(0, number(value?.x, 50))),
    y: Math.min(100, Math.max(0, number(value?.y, 50))),
  };
}

export function defaultPhotoFrame() {
  return { zoom: 1, x: 50, y: 50 };
}

/**
 * Geometría del recorte aplicado: reproduce object-fit: cover + zoom + object-position
 * sobre un lienzo cuadrado, devuelta como números puros (probable sin canvas).
 * El punto (x, y) % de la foto queda en el centro del lienzo; el zoom multiplica la escala de cubierta.
 */
export function computeBakeDraw(sourceW, sourceH, frame, target = PRODUCT_PHOTO_SIZE) {
  const f = clampPhotoFrame(frame);
  const cover = Math.max(target / Math.max(1, sourceW), target / Math.max(1, sourceH));
  const scale = cover * f.zoom;
  return {
    scale,
    dx: target / 2 - (f.x / 100) * Math.max(1, sourceW) * scale,
    dy: target / 2 - (f.y / 100) * Math.max(1, sourceH) * scale,
    target,
  };
}

/* ============================================================================
 * Punto de extensión (siguiente pasada): «Quitar fondo» y «Encuadre de CoDIA».
 * Un módulo LOCAL se conectará aquí registrando pasos deterministas sobre el lienzo:
 *   { id: "remove-bg", label: "Quitar fondo", apply({ canvas, ctx, frame, meta }) }
 * Reglas del contrato:
 *   - Sin botones muertos: el paso sólo aparece en la ficha cuando está registrado.
 *   - Sin IA en el canvas: ninguna llamada de red ni modelo dentro de apply().
 *   - El pipeline corre justo antes de generar el JPG final (Aplicar), una sola vez.
 * ========================================================================== */
export const productPhotoPipeline = [];

// El punto bajo los dedos sigue en el mismo sitio al ampliar. La posición se
// expresa en las mismas coordenadas de origen que usa el recorte al guardar.
export function movePhotoFrame(stage, side, start, end, factor = 1) {
  const frame = clampPhotoFrame(stage.frame);
  const zoom = clampPhotoFrame({ zoom: frame.zoom * factor }).zoom;
  const { scale } = computeBakeDraw(stage.sw, stage.sh, frame, side);
  const ratio = zoom / frame.zoom;
  const shift = key => (start[key] - side / 2 - (end[key] - side / 2) / ratio) * 100 / scale;
  return clampPhotoFrame({ zoom, x: frame.x + shift("x") / stage.sw, y: frame.y + shift("y") / stage.sh });
}

export function bindPhotoGestures(node, current, apply) {
  const fingers = new Map();
  const point = e => ({ x: e.clientX, y: e.clientY });
  function measure(rect) {
    const [a, b = a] = fingers.values();
    return { x: (a.x + b.x) / 2 - rect.left, y: (a.y + b.y) / 2 - rect.top,
      distance: Math.hypot(a.x - b.x, a.y - b.y) };
  }
  node.addEventListener("pointerdown", e => {
    if (!current() || e.button !== 0 || fingers.size >= 2) return;
    fingers.set(e.pointerId, point(e));
    node.setPointerCapture(e.pointerId);
  });
  node.addEventListener("pointermove", e => {
    const stage = current();
    if (!stage || !fingers.has(e.pointerId)) return;
    const rect = node.getBoundingClientRect();
    const from = measure(rect);
    fingers.set(e.pointerId, point(e));
    const to = measure(rect);
    apply(movePhotoFrame(stage, rect.width, from, to, from.distance > 2 ? to.distance / from.distance : 1));
  });
  for (const event of ["pointerup", "pointercancel", "lostpointercapture"])
    node.addEventListener(event, e => fingers.delete(e.pointerId));
  node.addEventListener("keydown", e => {
    const stage = current();
    if (!stage || e.ctrlKey || e.metaKey || e.altKey) return;
    const frame = { ...stage.frame };
    const delta = e.shiftKey ? 5 : 1;
    switch (e.key) {
      case "ArrowLeft": frame.x += delta; break;
      case "ArrowRight": frame.x -= delta; break;
      case "ArrowUp": frame.y += delta; break;
      case "ArrowDown": frame.y -= delta; break;
      case "+": case "=": frame.zoom += 0.1; break;
      case "-": frame.zoom -= 0.1; break;
      case "Home": apply(defaultPhotoFrame()); e.preventDefault(); return;
      default: return;
    }
    e.preventDefault();
    apply(clampPhotoFrame(frame));
  });
}


/** Corre los pasos registrados, en orden. Siempre devuelve el mismo lienzo. */
export function runProductPhotoPipeline(stage) {
  for (const step of productPhotoPipeline) {
    if (typeof step?.apply === "function") step.apply(stage);
  }
  return stage;
}
