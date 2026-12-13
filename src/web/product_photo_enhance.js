// Acciones de mejora de foto de CoDIA («Mi negocio» → Catálogo → ficha de foto):
// «Mejorar foto» (nitidez moderada real + corrección conservadora de luz/contraste)
// y «Fondo blanco» (fondo de estudio con sombra suave a partir de la máscara del sujeto).
//
// Lógica pura (probable en Bun, sin DOM) arriba; abajo, pasos de canvas que sólo
// corren en el navegador. Misma regla del hackatón que product_photo_assist.js:
// el canvas nunca llama a IA ni a la red; todo aquí es aritmética de píxeles
// determinista sobre la foto que el comerciante ya subió. No se inventa contenido:
// la nitidez amplifica bordes QUE YA EXISTEN en la foto y los niveles re-mapean
// la luz existente. Las notas de la ficha lo dicen así, sin prometer generación.

/** Lado máximo de trabajo: el horneado final es 1200 px (PRODUCT_PHOTO_SIZE); nunca se re-escala hacia arriba. */
export const ENHANCE_WORK_MAX = 1440;

/** Cuantil bajo/alto de luma que define sombras y luces del histograma (0.5 % en cada extremo). */
export const LEVELS_LOW_Q = 0.005;
export const LEVELS_HIGH_Q = 0.995;

/* ============================================================================
 * Lógica pura: sin DOM, probable en Bun (tests/product_photo_enhance.test.ts).
 * ========================================================================== */

const clampInt = (v, lo, hi) => Math.min(hi, Math.max(lo, Math.round(Number(v) || 0)));

/**
 * Tamaño de trabajo para mejorar: tapa el lado mayor en `maxSide` conservando el
 * aspecto, y NO re-escala fotos pequeñas (scaled:false = dimensiones originales).
 */
export function planWorkingSize(width, height, maxSide = ENHANCE_WORK_MAX) {
  const w = Math.max(1, Math.round(Number(width) || 1));
  const h = Math.max(1, Math.round(Number(height) || 1));
  const max = Math.max(64, Number(maxSide) > 0 ? Number(maxSide) : ENHANCE_WORK_MAX);
  const side = Math.max(w, h);
  if (side <= max) return { width: w, height: h, scaled: false };
  const k = max / side;
  return { width: Math.max(1, Math.round(w * k)), height: Math.max(1, Math.round(h * k)), scaled: true };
}

/** Cuantil de un histograma de luma ponderado; devuelve el NIVEL de luma (0–255). */
export function histogramPercentile(hist, total, q) {
  if (!hist || !(total > 0)) return 0;
  const target = Math.min(Math.max(0, q), 1) * total;
  let acc = 0;
  for (let v = 0; v < hist.length; v++) {
    acc += hist[v];
    if (acc >= target) return v;
  }
  return hist.length - 1;
}

/**
 * Estadísticas de luma de la foto (rec. 601 aprox. a luma digital): histograma
 * ponderado por alfa (los píxeles transparentes de un recorte no cuentan),
 * media y niveles de sombra/luz al 0.5 % / 99.5 %. Puro: sólo lee `data`.
 */
export function computeLumaStats(imageData) {
  const d = imageData?.data;
  const px = d ? d.length >> 2 : 0;
  const hist = new Float64Array(256);
  let total = 0;
  let sum = 0;
  for (let i = 0; i < px; i++) {
    const j = i * 4;
    const a = d[j + 3];
    if (!a) continue;
    const wgt = a / 255;
    const luma = Math.min(255, Math.max(0, Math.round(0.2126 * d[j] + 0.7152 * d[j + 1] + 0.0722 * d[j + 2])));
    hist[luma] += wgt;
    total += wgt;
    sum += luma * wgt;
  }
  return { total, mean: total > 0 ? sum / total : 0, pLow: histogramPercentile(hist, total, LEVELS_LOW_Q), pHigh: histogramPercentile(hist, total, LEVELS_HIGH_Q) };
}

/**
 * Corrección CONSERVADORA de niveles (sólo sombras y luces, sin curvas raras):
 * - Sombras turbias (pLow ≥ 16): bajan a la mitad de su distancia a 0 (tope 40).
 * - Luces lavadas (pHigh ≤ 236): recuperan el 40 % de lo que les falta (piso 208).
 * - Foto con buen rango o rango plano (< 12 niveles): null → no se toca nada.
 * Devuelve el plan { inLow, inHigh, outLow, outHigh } o null.
 */
export function planLevelsCorrection(stats) {
  if (!stats || !(stats.total > 0)) return null; // nada visible (recorte vacío, alfa 0)
  const inLow = stats.pLow;
  const inHigh = stats.pHigh;
  if (!(inHigh - inLow >= 12)) return null; // plano o extremo: amplificar sería ruido
  const lift = inLow >= 16;
  const boost = inHigh <= 236;
  if (!lift && !boost) return null; // ya ocupa el rango sano: no hay nada que corregir
  return {
    inLow,
    inHigh,
    outLow: lift ? Math.min(40, Math.round(inLow * 0.5)) : inLow,
    outHigh: boost ? Math.max(208, Math.round(inHigh + (255 - inHigh) * 0.4)) : inHigh,
  };
}

/** LUT 0–255 del plan de niveles; identidad si el plan es null. Monótona por construcción. */
export function buildLevelsLut(plan) {
  const lut = new Uint8Array(256);
  if (!plan || !(plan.inHigh > plan.inLow)) {
    for (let v = 0; v < 256; v++) lut[v] = v;
    return lut;
  }
  const span = plan.inHigh - plan.inLow;
  for (let v = 0; v < 256; v++) {
    const t = (v - plan.inLow) / span;
    lut[v] = t <= 0 ? plan.outLow : t >= 1 ? plan.outHigh : Math.round(plan.outLow + t * (plan.outHigh - plan.outLow));
  }
  return lut;
}

/** Aplica la LUT a los canales de color EN el mismo ImageData (el alfa no se toca). */
export function applyLutInPlace(imageData, lut) {
  const d = imageData?.data;
  if (!d || !lut || lut.length !== 256) return imageData;
  for (let j = 0; j < d.length; j += 4) {
    d[j] = lut[d[j]];
    d[j + 1] = lut[d[j + 1]];
    d[j + 2] = lut[d[j + 2]];
  }
  return imageData;
}

/**
 * Plan de nitidez MODERADA a la resolución de trabajo: máscara de enfoque
 * (unsharp) con amount 0.55 y radio 2 en fotos grandes, 1 en chicas.
 * Nada de heroicidades: el objetivo es textura de producto, no bordes eléctricos.
 */
export function planSharpen(width, height) {
  const side = Math.min(Math.max(1, Number(width) || 1), Math.max(1, Number(height) || 1));
  return { amount: 0.55, radius: side >= 900 ? 2 : 1, passes: 2 };
}

/** Una pasada de box blur a un plano flotante (fila a fila y luego columna a columna). */
function blurPlanePass(plane, w, h, radius, tmp) {
  const inv = 1 / (radius * 2 + 1);
  // Horizontal: plane → tmp
  for (let y = 0; y < h; y++) {
    const row = y * w;
    let sum = 0;
    for (let k = -radius; k <= radius; k++) sum += plane[row + (k < 0 ? 0 : k > w - 1 ? w - 1 : k)];
    for (let x = 0; x < w; x++) {
      tmp[row + x] = sum * inv;
      const sub = plane[row + (x - radius < 0 ? 0 : x - radius)];
      const add = x + radius + 1 > w - 1 ? w - 1 : x + radius + 1;
      sum += plane[row + add] - sub;
    }
  }
  // Vertical: tmp → plane
  for (let x = 0; x < w; x++) {
    let sum = 0;
    for (let k = -radius; k <= radius; k++) sum += tmp[(k < 0 ? 0 : k > h - 1 ? h - 1 : k) * w + x];
    for (let y = 0; y < h; y++) {
      plane[y * w + x] = sum * inv;
      const sub = tmp[(y - radius < 0 ? 0 : y - radius) * w + x];
      const add = y + radius + 1 > h - 1 ? h - 1 : y + radius + 1;
      sum += tmp[add * w + x] - sub;
    }
  }
}

/**
 * Box blur de un RGBA recto (canvas) CONSCIENTE DEL ALFA, `passes` iteraciones
 * (2 pasadas ≈ gaussiana suave): difumina los canales pre-multiplicados y el
 * alfa por separado y des-premultiplica al final. Así los píxeles transparentes
 * de un recorte no «tiñen» el borde del sujeto. Puro y probable en Bun.
 */
export function boxBlurPremultiplied(imageData, radius, passes = 2) {
  const w = imageData?.width || 0;
  const h = imageData?.height || 0;
  const d = imageData?.data;
  const n = w * h;
  if (!d || !(n > 0) || !(radius >= 1)) return d ? new Uint8ClampedArray(d) : new Uint8ClampedArray(0);
  const planes = [new Float32Array(n), new Float32Array(n), new Float32Array(n), new Float32Array(n)];
  for (let i = 0; i < n; i++) {
    const j = i * 4;
    const a = d[j + 3];
    planes[0][i] = (d[j] * a) / 255;
    planes[1][i] = (d[j + 1] * a) / 255;
    planes[2][i] = (d[j + 2] * a) / 255;
    planes[3][i] = a;
  }
  const tmp = new Float32Array(n);
  const times = Math.max(1, Math.round(passes) || 1);
  for (let p = 0; p < times; p++) for (const plane of planes) blurPlanePass(plane, w, h, radius, tmp);
  const out = new Uint8ClampedArray(n * 4);
  for (let i = 0; i < n; i++) {
    const j = i * 4;
    const a = planes[3][i];
    out[j + 3] = Math.round(a);
    if (a > 0.5) {
      // Des-premultiplicar: el color difuminado vuelve a escala 0–255 completa.
      const k = 255 / a;
      out[j] = Math.round(planes[0][i] * k);
      out[j + 1] = Math.round(planes[1][i] * k);
      out[j + 2] = Math.round(planes[2][i] * k);
    }
  }
  return out;
}

/**
 * Máscara de enfoque real sobre los píxeles: out = orig + amount·(orig − difuminada).
 * Consciente del alfa:
 *   - píxeles transparentes (a=0) y semitransparentes (a<255, bordes de un recorte):
 *     quedan como están → nada de halos ni flecos en el contorno;
 *   - píxeles casi aislados sobre transparencia (alfa difuminado < 4): sin retoque.
 * No muta `data`: devuelve una copia nueva (o la misma si no hay nada que hacer).
 */
export function sharpenImageData(imageData, options = {}) {
  const w = imageData?.width || 0;
  const h = imageData?.height || 0;
  const d = imageData?.data;
  const out = d ? new Uint8ClampedArray(d) : new Uint8ClampedArray(0);
  const amount = Number(options?.amount);
  if (!d || !(amount > 0)) return out; // amount 0/nulo: copia idéntica
  const radius = Math.max(1, Math.round(Number(options?.radius) || 1));
  if (w <= radius * 4 + 2 || h <= radius * 4 + 2) return out; // lienzo diminuto: no hay dónde difuminar
  const blurred = boxBlurPremultiplied(imageData, radius, options?.passes);
  for (let i = 0; i < w * h; i++) {
    const j = i * 4;
    if (d[j + 3] !== 255) continue; // sólo el interior opaco del sujeto
    const ba = blurred[j + 3];
    if (ba < 4) continue; // aislado sobre transparencia: nitidez = halo
    for (let c = 0; c < 3; c++) {
      // boxBlurPremultiplied ya devuelve colores des-premultiplicados: se usan tal
      // cual (des-premultiplicar otra vez inflaría el delta junto a transparencias).
      const soft = blurred[j + c];
      out[j + c] = Math.round(d[j + c] + amount * (d[j + c] - soft));
    }
  }
  return out;
}

/** ¿Hay transparencia real? true si algún píxel muestreado tiene alfa < 250. */
export function hasTransparency(imageData, maxSamples = 65536) {
  const d = imageData?.data;
  const px = d ? d.length >> 2 : 0;
  if (!px) return false;
  const step = Math.max(1, Math.ceil(px / Math.max(1, maxSamples)));
  for (let i = 0; i < px; i += step) if (d[i * 4 + 3] < 250) return true;
  return false;
}

/**
 * Sombra suave «de estudio»: geometría proporcional a la foto (a 1200 px de lado:
 * blur ≈ 14 px, caída ≈ 17 px), opacidad fija 0.22 y `downscale` = factor de
 * reducción del lienzo-silueta para difuminar re-escalando (rápido en canvas).
 */
export function planStudioShadow(width, height) {
  const side = Math.max(1, Math.min(Number(width) || 1, Number(height) || 1));
  const blurPx = clampInt(side * 0.012, 4, 30);
  return {
    blurPx,
    downscale: Math.max(2, Math.min(blurPx, Math.floor(side / 4))),
    offsetY: clampInt(side * 0.014, 3, 40),
    opacity: 0.22,
  };
}

/* ============================================================================
 * Pasos de canvas: sólo corren en el navegador (no se prueban en Bun). Ninguno
 * muta `source`: siempre se dibuja en lienzos propios y el original se conserva.
 * ========================================================================== */

function defaultCanvasPair(w, h) {
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) throw new Error("No pudimos preparar el lienzo en este navegador.");
  return { canvas, ctx };
}

const sourceSize = (source) => ({
  w: Number(source?.naturalWidth || source?.width) || 0,
  h: Number(source?.naturalHeight || source?.height) || 0,
});

function smooth(ctx) {
  ctx.imageSmoothingEnabled = true;
  if (ctx.imageSmoothingQuality) ctx.imageSmoothingQuality = "high";
}

/**
 * «Mejorar foto» sobre un lienzo propio (el original no se toca):
 *   1. baja a resolución de trabajo (≤ ENHANCE_WORK_MAX, sin subir escala);
 *   2. corrige sombras/luces con la LUT conservadora (sólo si hace falta);
 *   3. nitidez moderada real (máscara de enfoque), consciente del alfa.
 * Devuelve { canvas, levels, sharpened }: la ficha arma su nota honesta con eso.
 * Determinista, sin red, sin IA: aritmética de píxeles de la propia foto.
 */
export function enhanceProductPhotoCanvas(source, options = {}) {
  const { w: sw, h: sh } = sourceSize(source);
  if (!(sw > 0) || !(sh > 0)) throw new Error("Abre y decodifica la foto antes de mejorarla.");
  const work = planWorkingSize(sw, sh, options.maxSide);
  const pair = options.canvasPair || defaultCanvasPair;
  const { canvas, ctx } = pair(work.width, work.height);
  smooth(ctx);
  ctx.drawImage(source, 0, 0, work.width, work.height);
  const image = ctx.getImageData(0, 0, work.width, work.height);
  const levels = planLevelsCorrection(computeLumaStats(image));
  if (levels) applyLutInPlace(image, buildLevelsLut(levels));
  let sharpened = false;
  if (options.sharpen !== false) {
    const plan = planSharpen(work.width, work.height);
    // Misma guarda de tamaño que sharpenImageData: en lienzos diminutos la nitidez
    // no corre (no hay dónde difuminar) y la bandera lo dice honesto.
    sharpened = plan.amount > 0 && work.width > plan.radius * 4 + 2 && work.height > plan.radius * 4 + 2;
    const data = sharpenImageData(image, plan);
    ctx.putImageData(new ImageData(data, work.width, work.height), 0, 0);
  } else {
    ctx.putImageData(image, 0, 0);
  }
  return { canvas, levels, sharpened };
}

/**
 * «Fondo blanco» de estudio: silueta del sujeto (su alfa) difuminada y proyectada
 * hacia abajo como sombra suave, sobre blanco, con el sujeto dibujado encima.
 * Sólo con transparencia real (fondo quitado por máscara) hay sombra; si la foto
 * es opaca se limita a asfaltarla en blanco y lo reporta (shadow:false) para que
 * la ficha no mienta. Devuelve { canvas, shadow, plan }. Determinista, sin red.
 */
export function composeStudioBackdrop(source, options = {}) {
  const { w: sw, h: sh } = sourceSize(source);
  if (!(sw > 0) || !(sh > 0)) throw new Error("Abre y decodifica la foto antes de preparar el fondo.");
  const pair = options.canvasPair || defaultCanvasPair;
  // Componer a tamaño de trabajo (≤ ENHANCE_WORK_MAX): el bake final es 1200, y
  // construir 4 lienzos de 4000 px sería tirar memoria. Nunca se re-escala hacia arriba.
  const work = planWorkingSize(sw, sh, options.maxSide);
  const w = work.width;
  const h = work.height;
  const plan = planStudioShadow(w, h); // geometría relativa al LIENZO de salida
  const { canvas: bottom, ctx: base } = pair(w, h);
  base.fillStyle = "#ffffff"; // el estudio: blanco puro
  base.fillRect(0, 0, w, h);
  // Copia de inspección: el alfa del sujeto decide si hay sombra que proyectar.
  const probe = pair(w, h);
  probe.ctx.drawImage(source, 0, 0, w, h);
  const transparent = hasTransparency(probe.ctx.getImageData(0, 0, w, h));
  if (!transparent) {
    base.drawImage(source, 0, 0, w, h);
    return { canvas: bottom, shadow: false, plan };
  }
  // Silueta negra = sujeto (source-in conserva sólo donde hay alfa).
  const sil = pair(w, h);
  sil.ctx.drawImage(source, 0, 0, w, h);
  sil.ctx.globalCompositeOperation = "source-in";
  sil.ctx.fillStyle = "#000000";
  sil.ctx.fillRect(0, 0, w, h);
  // Difuminado barato y suave: bajar `downscale` veces y volver a subir.
  const dw = Math.max(1, Math.round(w / plan.downscale));
  const dh = Math.max(1, Math.round(h / plan.downscale));
  const small = pair(dw, dh);
  smooth(small.ctx);
  small.ctx.drawImage(sil.canvas, 0, 0, dw, dh);
  const soft = pair(w, h);
  smooth(soft.ctx);
  soft.ctx.drawImage(small.canvas, 0, 0, w, h);
  // Sombra (desplazada hacia abajo, tenue) y sujeto encima: el orden es la magia.
  base.globalAlpha = plan.opacity;
  base.drawImage(soft.canvas, 0, plan.offsetY, w, h);
  base.globalAlpha = 1;
  base.drawImage(source, 0, 0, w, h);
  return { canvas: bottom, shadow: true, plan };
}
