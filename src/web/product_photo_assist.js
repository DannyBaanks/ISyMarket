// Ayudante de CoDIA para fotos de producto (punto de extensión «Encuadre de CoDIA» de
// product_photo.js). Lógica pura (probable en Bun, sin DOM) arriba; abajo, pasos de
// canvas que sólo corren en el navegador.
//
// Regla del hackatón respetada: el canvas nunca llama a IA. La única llamada de red
// (assistProductPhoto) la dispara el clic del comerciante, fuera del pipeline de
// product_photo.js; la máscara ya obtenida se aplica de forma determinista
// (applyAssistMaskToCanvas), sin red dentro de apply(). Este módulo NO se registra
// solo en productPhotoPipeline: la ficha lo integra cuando toque (sin botones muertos).
//
// Contrato real del servidor CoDIA (src/api/server.ts → analyzeSiteMediaAssist en
// src/commerce/sites.ts → src/commerce/catalog_photo_ai.ts): POST
// /v1/sites/:siteId/media/assist recibe application/octet-stream con RGB crudo
// 320×320 (307200 bytes exactos, sin alfa) y responde JSON
// { mask_base64, bounds: null | {x,y,w,h} }: máscara de 1 byte por píxel
// (alfa 0–255 del sujeto, fila a fila) y bounds del sujeto NORMALIZADOS [0..1]
// dentro del marco de 320 (null si la máscara no supera el umbral). Como hoy el
// servidor envía fracciones (todo ≤ 1), normalizeAssistBounds las detecta y de
// paso tolera píxeles crudos si el contrato cambia.

import { clampPhotoFrame, defaultPhotoFrame } from "./product_photo.js";

/** Lado del lienzo asistido que espera CoDIA (RGB 320 × 320, octet-stream). */
export const ASSIST_SIZE = 320;

/** Margen por lado que dejamos alrededor del sujeto (fracción del lienzo final). */
export const ASSIST_MARGIN = 0.08;

/** Un píxel de máscara cuenta como sujeto a partir de este valor (0–255). El
 * servidor usa el mismo umbral al derivar sus bounds (a >= 128 en src/commerce/catalog_photo_ai.ts). */
export const ASSIST_MASK_THRESHOLD = 128;

/** Menos píxeles de sujeto que esto se considera ruido: no hay sujeto. */
export const ASSIST_MIN_SUBJECT_PX = 16;

/** Tope de zoom de la convención de encuadre de product_photo.js (clampPhotoFrame). */
export const ASSIST_MAX_ZOOM = 2.5;

/* ============================================================================
 * Lógica pura: sin DOM, probable en Bun (tests/product_photo_assist.test.ts).
 * ========================================================================== */

/** Base64 estándar → bytes; null si no decodifica (nunca lanza). */
export function decodeBase64Bytes(text) {
  const s = String(text ?? "").replace(/\s+/g, "");
  if (!s || s.length % 4 !== 0 || !/^[A-Za-z0-9+/]+={0,2}$/.test(s)) return null;
  let bin;
  try { bin = atob(s); } catch { return null; }
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

/**
 * Reduce una máscara de 1, 3 o 4 bytes por píxel (gris, RGB o RGBA) a 1 canal:
 * se queda con el primer canal de cada píxel. null si el largo no calza con el
 * lienzo asistido (validación de máscara: se descarta, no se adivina).
 */
export function maskToSingleChannel(bytes, size) {
  if (!bytes?.length || !(size > 0)) return null;
  const px = size * size;
  const per = bytes.length === px ? 1 : bytes.length === px * 3 ? 3 : bytes.length === px * 4 ? 4 : 0;
  if (!per) return null;
  const out = new Uint8Array(px);
  for (let i = 0; i < px; i++) out[i] = bytes[i * per];
  return out;
}

/** Caja del sujeto en píxeles del lienzo asistido; null si la máscara no marca sujeto. */
export function maskSubjectBounds(mask, size, threshold = ASSIST_MASK_THRESHOLD, minPx = ASSIST_MIN_SUBJECT_PX) {
  if (!mask?.length || mask.length !== size * size) return null;
  let minX = size, minY = size, maxX = -1, maxY = -1, count = 0;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      if (mask[y * size + x] >= threshold) {
        count++;
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }
  if (count < minPx || maxX < 0) return null;
  return { x: minX, y: minY, w: maxX - minX + 1, h: maxY - minY + 1 };
}

/** Fracción de píxeles marcados como sujeto (0–1). */
export function maskCoverage(mask, threshold = ASSIST_MASK_THRESHOLD) {
  if (!mask?.length) return 0;
  let on = 0;
  for (let i = 0; i < mask.length; i++) if (mask[i] >= threshold) on++;
  return on / mask.length;
}

/**
 * bounds del servidor: {x,y,w,h} NORMALIZADOS [0..1] dentro del marco asistido
 * (CatalogPhotoBounds, el caso real); también calza píxeles crudos si algún día
 * cambia (si algún valor > 1, se leen como píxeles). Redondea y recorta al lienzo;
 * null si inválidos.
 */
export function normalizeAssistBounds(raw, size) {
  if (!raw || typeof raw !== "object") return null;
  const x = Number(raw.x), y = Number(raw.y), w = Number(raw.w), h = Number(raw.h);
  if (![x, y, w, h].every(Number.isFinite) || w <= 0 || h <= 0) return null;
  let bx = x, by = y, bw = w, bh = h;
  if (bx <= 1 && by <= 1 && bw <= 1 && bh <= 1) { bx *= size; by *= size; bw *= size; bh *= size; }
  bx = Math.min(Math.max(0, Math.round(bx)), size - 1);
  by = Math.min(Math.max(0, Math.round(by)), size - 1);
  bw = Math.max(1, Math.min(Math.round(bw), size - bx));
  bh = Math.max(1, Math.min(Math.round(bh), size - by));
  return { x: bx, y: by, w: bw, h: bh };
}

/** Reescala una caja entre lienzos con ejes independientes (des-estira el cuadro asistido). */
export function scaleBox(box, fromW, fromH, toW, toH) {
  return {
    x: (box.x / fromW) * toW,
    y: (box.y / fromH) * toH,
    w: (box.w / fromW) * toW,
    h: (box.h / fromH) * toH,
  };
}

/**
 * Sugerencia de encuadre con la MISMA convención de product_photo.js:
 * clampPhotoFrame (zoom 1–2.5, x/y 0–100 % que caen en el centro del lienzo al
 * hornear; ver computeBakeDraw). `box` es el sujeto en píxeles de la foto original.
 * El sujeto queda completo ocupando como máximo la fracción (1 − 2·margin) del
 * lienzo; si ni a zoom 1 cabe, se centra (recorte simétrico) y se reporta.
 * Si el resultado coincide con el encuadre por omisión, se ajusta a él (snapped).
 */
export function suggestPhotoFrame(sourceW, sourceH, box, margin = ASSIST_MARGIN) {
  const sw = Math.max(1, Math.round(Number(sourceW) || 1));
  const sh = Math.max(1, Math.round(Number(sourceH) || 1));
  const m = Math.min(0.45, Math.max(0.01, Number(margin) > 0 ? Number(margin) : ASSIST_MARGIN));
  const k = 1 - 2 * m;
  const bx = Number(box?.x) > 0 ? Number(box.x) : 0;
  const by = Number(box?.y) > 0 ? Number(box.y) : 0;
  const bw = Number(box?.w) > 0 ? Number(box.w) : sw;
  const bh = Number(box?.h) > 0 ? Number(box.h) : sh;
  const raw = (k * Math.max(sw, sh)) / Math.max(bw, bh); // zoom ideal: sujeto completo + margen
  const fitsFully = raw >= 1;          // cabe dentro del lienzo con margen…
  const capped = raw > ASSIST_MAX_ZOOM; // …pero el sujeto quedó pequeño y el zoom se topa
  const frame = clampPhotoFrame({
    zoom: raw,
    x: ((bx + bw / 2) / sw) * 100, // el centro del sujeto cae en el centro del lienzo
    y: ((by + bh / 2) / sh) * 100,
  });
  const snapped = Math.abs(frame.zoom - 1) < 0.05 && Math.abs(frame.x - 50) < 2 && Math.abs(frame.y - 50) < 2;
  return { frame: snapped ? defaultPhotoFrame() : frame, fitsFully, capped, snapped };
}

/**
 * Resultado útil cuando CoDIA no detecta sujeto (o la respuesta no trae ni bounds ni
 * máscara con sujeto): el encuadre por omisión de product_photo.js y una nota honesta
 * para la ficha. Los errores de red/respuesta NO usan esto: esos sí interrumpen.
 */
export function assistFallback(note) {
  return {
    detected: false,
    frame: defaultPhotoFrame(),
    fitsFully: true,
    capped: false,
    snapped: false,
    bounds: null,
    boundsAssist: null,
    boundsSource: null,
    mask: null,
    coverage: 0,
    note: note || "No detectamos un sujeto claro en la foto: te sugerimos el encuadre centrado.",
  };
}

/**
 * Toda la decisión a partir de la respuesta del servidor (puro): valida máscara y
 * bounds, normaliza la caja a la foto original (píxeles y fracciones 0–1) y sugiere
 * el encuadre. Nunca lanza por «sin sujeto»: devuelve assistFallback(). Una máscara
 * inválida se descarta para el recorte, pero unos bounds válidos bastan para sugerir.
 */
export function planAssistFromResponse(json, info) {
  if (!json || typeof json !== "object") throw new Error("La respuesta del servidor no trae el encuadre.");
  const size = Math.max(16, Number(info?.size) > 0 ? Number(info.size) : ASSIST_SIZE);
  const sw = Math.max(1, Math.round(Number(info?.sourceW) || 1));
  const sh = Math.max(1, Math.round(Number(info?.sourceH) || 1));
  const maskBytes = decodeBase64Bytes(json.mask_base64);
  const mask = maskBytes ? maskToSingleChannel(maskBytes, size) : null;
  const maskNote = maskBytes && !mask ? " La máscara devuelta no es válida y se descartó para el recorte." : "";
  const boundsAssist = normalizeAssistBounds(json.bounds, size) ?? (mask ? maskSubjectBounds(mask, size) : null);
  if (!boundsAssist) return assistFallback();
  const boundsSource = scaleBox(boundsAssist, size, size, sw, sh);
  const { frame, fitsFully, capped, snapped } = suggestPhotoFrame(sw, sh, boundsSource, info?.margin);
  const note = snapped
    ? "El sujeto ya queda completo y centrado con el encuadre por omisión."
    : capped
      ? "El sujeto quedó pequeño en la foto: aplicamos el zoom máximo (2.5×) y queda completo."
      : fitsFully
        ? "Encuadre sugerido: el sujeto queda completo con margen."
        : "El sujeto es más grande que el encuadre permitido: se centra y puede recortarse un poco.";
  return {
    detected: true,
    frame,
    fitsFully,
    capped,
    snapped,
    bounds: { x: boundsSource.x / sw, y: boundsSource.y / sh, w: boundsSource.w / sw, h: boundsSource.h / sh },
    boundsAssist,
    boundsSource,
    mask: mask ? { width: size, height: size, data: mask } : null,
    coverage: maskCoverage(mask),
    note: note + maskNote,
  };
}

/* ============================================================================
 * Pasos de canvas: sólo corren en el navegador (no se prueban en Bun). Ninguno
 * muta `source`: siempre se dibuja en lienzos propios y el original se conserva.
 * ========================================================================== */

/** Lienzo nuevo listo para leer píxeles (`willReadFrequently`). */
function defaultCanvasPair(w, h) {
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) throw new Error("No pudimos preparar el lienzo en este navegador.");
  return { canvas, ctx };
}

/** Puro: ImageData RGBA → bytes RGB crudos (el octet-stream que espera CoDIA). */
export function imageDataToRgbBytes(imageData) {
  const { width, height, data } = imageData;
  const out = new Uint8Array(width * height * 3);
  for (let px = 0, src = 0, dst = 0; px < width * height; px++, src += 4, dst += 3) {
    out[dst] = data[src];
    out[dst + 1] = data[src + 1];
    out[dst + 2] = data[src + 2];
  }
  return out;
}

/**
 * Reescala la foto decodificada (HTMLImageElement/ImageBitmap/canvas) al cuadro
 * asistido RGB size×size: se estira al cuadro completo (los bounds se des-estiran
 * después eje por eje con scaleBox). Devuelve { rgb, width, height } con las
 * medidas originales.
 */
export function extractAssistRgb(source, options = {}) {
  const sw = Number(source?.naturalWidth || source?.width) || 0;
  const sh = Number(source?.naturalHeight || source?.height) || 0;
  if (!(sw > 0) || !(sh > 0)) throw new Error("Abre y decodifica la foto antes de pedir el encuadre.");
  const size = Math.max(16, Number(options.size) > 0 ? Number(options.size) : ASSIST_SIZE);
  const { canvas, ctx } = (options.canvasPair || defaultCanvasPair)(size, size);
  ctx.imageSmoothingEnabled = true;
  if (ctx.imageSmoothingQuality) ctx.imageSmoothingQuality = "high";
  ctx.drawImage(source, 0, 0, size, size);
  const rgb = imageDataToRgbBytes(ctx.getImageData(0, 0, size, size));
  return { rgb, width: sw, height: sh };
}

/**
 * Pide el encuadre a CoDIA: reescala la foto a RGB 320×320, la envía como
 * octet-stream a POST /v1/sites/:siteId/media/assist usando `authFetch` (la app
 * inyecta el Bearer igual que api(); por omisión, fetch mismo-origin), valida la
 * respuesta y devuelve la sugerencia con la convención de product_photo.js.
 * - Sin sujeto detectado: NO lanza; devuelve el fallback centrado (detected:false).
 * - Sin red, respuesta ilegible o de error: SÍ lanza (run() de la app lo tuestea).
 * - El original jamás se toca; el orden del pipeline de la ficha tampoco: esto
 *   ocurre antes de hornear y no se registra nada en productPhotoPipeline.
 */
export async function assistProductPhoto(source, options = {}) {
  const siteId = String(options.siteId ?? "").trim();
  if (!siteId) throw new Error("Falta el sitio para pedir el encuadre.");
  const post = options.authFetch || globalThis.fetch;
  if (typeof post !== "function") throw new Error("No hay forma de llamar al servidor (authFetch).");
  const { rgb, width, height } = extractAssistRgb(source, options);
  let response;
  try {
    response = await post(`/v1/sites/${encodeURIComponent(siteId)}/media/assist`, {
      method: "POST",
      headers: { "content-type": "application/octet-stream", accept: "application/json" },
      body: rgb,
    });
  } catch (err) {
    throw new Error(`No pudimos pedir el encuadre al servidor: ${err?.message || "sin conexión"}`);
  }
  const json = await response.json().catch(() => null);
  if (!response.ok) {
    const err = new Error(json?.error?.message || `El servidor del encuadre respondió ${response.status}`);
    err.status = response.status;
    throw err;
  }
  return planAssistFromResponse(json, { size: options.size, sourceW: width, sourceH: height, margin: options.margin });
}

/**
 * Aplica la máscara a una COPIA con la resolución original conservando el alfa:
 * alfa final = alfa original × máscara (la máscara se des-estira al aspect real).
 * Devuelve un canvas nuevo; `source` nunca se muta. Determinista, sin red: la
 * máscara ya llegó antes por assistProductPhoto. Para la vista previa y para
 * exportar PNG/WebP con fondo transparente (el JPG final de la ficha sigue siendo
 * el pipeline normal de product_photo.js, con fondo blanco).
 */
export function applyAssistMaskToCanvas(source, mask, options = {}) {
  const sw = Number(source?.naturalWidth || source?.width) || 0;
  const sh = Number(source?.naturalHeight || source?.height) || 0;
  if (!(sw > 0) || !(sh > 0)) throw new Error("Abre y decodifica la foto antes de recortarla.");
  if (!mask?.data?.length || !(mask.width > 0) || !(mask.height > 0) || mask.data.length !== mask.width * mask.height) {
    throw new Error("La máscara del recorte no es válida.");
  }
  const pair = options.canvasPair || defaultCanvasPair;
  // 1) Copia de la foto a resolución original.
  const { canvas, ctx } = pair(sw, sh);
  ctx.drawImage(source, 0, 0, sw, sh);
  const image = ctx.getImageData(0, 0, sw, sh);
  // 2) Máscara → canal alfa en su lienzo pequeño y se des-estira al tamaño real.
  const small = pair(mask.width, mask.height);
  const maskPixels = new Uint8ClampedArray(mask.width * mask.height * 4);
  for (let i = 0, j = 0; i < mask.data.length; i++, j += 4) {
    maskPixels[j] = 255;
    maskPixels[j + 1] = 255;
    maskPixels[j + 2] = 255;
    maskPixels[j + 3] = mask.data[i];
  }
  small.ctx.putImageData(new ImageData(maskPixels, mask.width, mask.height), 0, 0);
  const scaled = pair(sw, sh);
  scaled.ctx.imageSmoothingEnabled = options.smoothing !== false;
  if (scaled.ctx.imageSmoothingQuality) scaled.ctx.imageSmoothingQuality = "high";
  scaled.ctx.drawImage(small.canvas, 0, 0, sw, sh);
  const maskAlpha = scaled.ctx.getImageData(0, 0, sw, sh).data;
  // 3) Alfa final = alfa original × máscara: conserva la transparencia previa.
  const px = image.data;
  for (let i = 3; i < px.length; i += 4) px[i] = Math.round((px[i] * maskAlpha[i]) / 255);
  ctx.putImageData(image, 0, 0);
  return canvas;
}

/**
 * Vista previa segura para CSP: data: URL (nunca blob:) reducida a `max` px por
 * lado para no inflar la ficha. Alternativa igual de válida: insertar el canvas
 * directo en el DOM. Ambas vías evitan blob: en <img src>.
 */
export function previewDataUrl(canvas, options = {}) {
  let c = canvas;
  const max = Number(options.max) > 0 ? Number(options.max) : 1200;
  if (Math.max(canvas.width, canvas.height) > max) {
    const k = max / Math.max(canvas.width, canvas.height);
    const w = Math.max(1, Math.round(canvas.width * k));
    const h = Math.max(1, Math.round(canvas.height * k));
    const { canvas: small, ctx } = defaultCanvasPair(w, h);
    ctx.imageSmoothingEnabled = true;
    if (ctx.imageSmoothingQuality) ctx.imageSmoothingQuality = "high";
    ctx.drawImage(canvas, 0, 0, w, h);
    c = small;
  }
  return c.toDataURL(options.type || "image/png");
}

/** Blob listo para subir o descargar: PNG o WebP (los formatos que conservan el alfa). */
export function canvasBlob(canvas, type = "image/png", quality = 0.9) {
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error("No pudimos generar la imagen recortada"))), type, quality);
  });
}
