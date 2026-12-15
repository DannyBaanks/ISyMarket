import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { invalid } from "../core/util";
import type { InferenceSession } from "onnxruntime-node";

/*
 Núcleo local de IA de foto de catálogo (CoDIA) — segmentación del sujeto.

 Modelo: U²-Net (variante pequeña u2netp), licencia Apache-2.0.
   - Fuente del modelo y pesos: https://github.com/xuebinqin/U-2-Net
   - Export ONNX usado: https://github.com/danielgatis/rembg/releases/download/v0.0.0/u2netp.onnx
   - SHA-256 verificado abajo; véase assets/models/README.md.

 Invariantes de seguridad y privacidad:
   - 100% local: la foto (bytes RGB) se procesa en este proceso con
     onnxruntime-node (CPU). Ningún byte de imagen sale por red ni se loguea.
   - El SHA-256 del modelo se verifica ANTES de crear la sesión: si el archivo
     fue alterado o sustituido, la inferencia se niega. Nunca se ejecuta un
     modelo no verificado.
   - La sesión ONNX se carga de forma diferida (perezosa) en la primera llamada
     y se reutiliza; `releaseCatalogPhotoModel()` la libera.
   - Las inferencias se serializan en una cola para no saturar el runtime
     nativo con peticiones concurrentes.

 Contrato:
   - Entrada: `rgb: Uint8Array` de exactamente 320×320×3 bytes (RGB, fila a
     fila, sin alfa). El llamador es responsable de decodificar y remuestrear
     la foto original a este tamaño (el módulo no decodifica JPEG/PNG).
   - Salida: máscara alfa 320×320 (0–255) del sujeto + bounds normalizados
     [0..1] del sujeto en el marco analizado de 320×320, pensados para
     sugerir zoom/posición al encuadrar la foto del producto.
*/

/** Lado del cuadrado de análisis del modelo. */
export const CATALOG_PHOTO_SIZE = 320;
/** Bytes exactos de entrada: 320×320×3 (RGB, sin canal alfa). */
export const CATALOG_PHOTO_INPUT_BYTES = CATALOG_PHOTO_SIZE * CATALOG_PHOTO_SIZE * 3;

/** SHA-256 oficial del export u2netp.onnx usado por rembg. */
const EXPECTED_SHA256 = "309c8469258dda742793dce0ebea8e6dd393174f89934733ecc8b14c76f4ddd8";

/** Metadatos públicos del modelo (para evidencia y créditos en UI futura). */
export const CATALOG_PHOTO_MODEL = {
  id: "u2netp",
  file: "assets/models/u2netp.onnx",
  sha256: EXPECTED_SHA256,
  license: "Apache-2.0",
  source: "https://github.com/xuebinqin/U-2-Net",
  onnx: "https://github.com/danielgatis/rembg/releases/download/v0.0.0/u2netp.onnx",
} as const;

/** Bounds del sujeto, normalizados a [0..1] dentro del marco analizado. */
export interface CatalogPhotoBounds {
  /** Borde izquierdo del sujeto (0 = borde izquierdo del marco). */
  x: number;
  /** Borde superior del sujeto (0 = borde superior del marco). */
  y: number;
  /** Ancho del sujeto en fracción del marco. */
  w: number;
  /** Alto del sujeto en fracción del marco. */
  h: number;
}

/** Resultado de analizar una foto de catálogo. */
export interface CatalogPhotoAnalysis {
  model: "u2netp";
  /** Máscara alfa 320×320, un byte por píxel (0–255), fila a fila. */
  mask: Uint8Array;
  /** Bounds del sujeto o `null` si la máscara no supera el umbral en ningún píxel. */
  bounds: CatalogPhotoBounds | null;
  /** Fracción de píxeles que pertenece al sujeto (0..1). */
  coverage: number;
  /** Tiempo de inferencia en ms (sin incluir la carga del modelo). */
  elapsedMs: number;
}

/** Resolución del archivo del modelo, relativa a este módulo. */
function modelPath(): string {
  return fileURLToPath(new URL("../../assets/models/u2netp.onnx", import.meta.url));
}

interface LoadedModel {
  session: InferenceSession;
  inputName: string;
  outputName: string;
  /** Constructor de tensores del runtime ya cargado (evita re-importar por inferencia). */
  tensor: typeof import("onnxruntime-node").Tensor;
}

/** Único estado compartido: sesión cargada (perezosa) + cola de inferencia. */
let sessionP: Promise<LoadedModel> | null = null;
let queue: Promise<unknown> = Promise.resolve();

async function loadModel(): Promise<LoadedModel> {
  const path = modelPath();
  let bytes: Buffer;
  try {
    bytes = await readFile(path);
  } catch {
    throw new Error(`IA local: falta el modelo u2netp en ${path}. Véase assets/models/README.md.`);
  }
  const sha = createHash("sha256").update(bytes).digest("hex");
  if (sha !== EXPECTED_SHA256) {
    // Nunca ejecutar un modelo alterado: parar en seco.
    throw new Error(`IA local: u2netp.onnx tiene SHA-256 ${sha}, se esperaba ${EXPECTED_SHA256}. Modelo no verificado, inferencia rechazada.`);
  }
  const ort = await import("onnxruntime-node").catch((err) => {
    throw new Error(
      `IA local: onnxruntime-node no se pudo cargar (${String(err)}). ` +
        `En win32/x64 el binario CPU va incluido en el paquete; no se requiere red.`,
    );
  });
  // El binding nativo de onnxruntime-node exige el nivel de log numérico (3 = solo errores).
  const session = await ort.InferenceSession.create(path, { logSeverityLevel: 3 as unknown as never });
  const inputName = session.inputNames[0];
  const outputName = session.outputNames[0];
  if (!inputName || !outputName) throw new Error("IA local: el modelo u2netp no expone entradas/salidas con la forma esperada.");
  return { session, inputName, outputName, tensor: ort.Tensor };
}

function getModel(): Promise<LoadedModel> {
  if (!sessionP) {
    // Si la carga falla, se descarta para reintentar en la siguiente llamada.
    sessionP = loadModel().catch((err) => {
      sessionP = null;
      throw err;
    });
  }
  return sessionP;
}

/** Serializa las inferencias: una a la vez por proceso. */
function runExclusive<T>(fn: () => Promise<T>): Promise<T> {
  const result = queue.then(fn);
  queue = result.then(
    () => undefined,
    () => undefined,
  );
  return result;
}

/** ¿Hay una sesión del modelo cargada en este proceso? */
export function isCatalogPhotoModelLoaded(): boolean {
  return sessionP !== null;
}

/** Libera la sesión ONNX y sus recursos nativos. Idempotente y segura: pasa
 *  por la cola de inferencia, así nunca compite con una ejecución en vuelo. */
export function releaseCatalogPhotoModel(): Promise<void> {
  const pending = sessionP;
  sessionP = null;
  if (!pending) return Promise.resolve();
  return runExclusive(async () => {
    const loaded = await pending.then(
      (m) => m,
      () => null,
    );
    try {
      loaded?.session.release();
    } catch {
      // Ya liberado o en fallo: no hay nada más que hacer.
    }
  });
}

/**
 * Analiza una foto de producto de 320×320 y devuelve la máscara alfa del
 * sujeto más sus bounds normalizados. Todo el procesamiento es local.
 *
 * @param rgb Uint8Array de exactamente 320×320×3 bytes (RGB, fila a fila).
 * @throws MarketError 400 si `rgb` no es un Uint8Array del tamaño exacto.
 * @throws Error si el modelo falta, no verifica su SHA o el runtime falla.
 */
export async function analyzeCatalogPhoto(rgb: Uint8Array): Promise<CatalogPhotoAnalysis> {
  if (!(rgb instanceof Uint8Array)) throw invalid("analyzeCatalogPhoto espera un Uint8Array RGB de 320×320×3 bytes.");
  if (rgb.byteLength !== CATALOG_PHOTO_INPUT_BYTES) {
    throw invalid(
      `analyzeCatalogPhoto espera exactamente ${CATALOG_PHOTO_INPUT_BYTES} bytes (RGB 320×320×3), recibidos ${rgb.byteLength}.`,
    );
  }
  return runExclusive(async () => {
    const model = await getModel();
    const N = CATALOG_PHOTO_SIZE;
    const area = N * N;

    // Preproceso: RGB → float32 CHW con normalización ImageNet (como U-2-Net).
    const input = new Float32Array(3 * area);
    const plane = area;
    for (let i = 0; i < plane; i++) {
      // Media/std por canal: 0.485/0.229 (R), 0.456/0.224 (G), 0.406/0.225 (B).
      input[i] = (rgb[i * 3]! / 255 - 0.485) / 0.229;
      input[plane + i] = (rgb[i * 3 + 1]! / 255 - 0.456) / 0.224;
      input[2 * plane + i] = (rgb[i * 3 + 2]! / 255 - 0.406) / 0.225;
    }

    const started = performance.now();
    const results = await model.session.run({
      [model.inputName]: new model.tensor("float32", input, [1, 3, N, N]),
    });
    const raw = results[model.outputName];
    if (!raw || !(raw.data instanceof Float32Array)) throw new Error("IA local: la salida del modelo no tiene la forma esperada.");
    if (raw.dims.length !== 4 || raw.dims[2] !== N || raw.dims[3] !== N) {
      throw new Error(`IA local: salida del modelo inesperada ${JSON.stringify(raw.dims)}, se esperaba 1×1×${N}×${N}.`);
    }
    const elapsedMs = performance.now() - started;

    // Postproceso (paridad con rembg): min-max de la máscara → alfa 0..255.
    const src = raw.data;
    let min = Infinity;
    let max = -Infinity;
    for (let i = 0; i < src.length; i++) {
      const v = src[i]!;
      if (v < min) min = v;
      if (v > max) max = v;
    }
    const mask = new Uint8Array(area);
    const range = max - min;
    let x0 = N;
    let y0 = N;
    let x1 = -1;
    let y1 = -1;
    let subjectPixels = 0;
    if (range > 0) {
      for (let y = 0; y < N; y++) {
        for (let x = 0; x < N; x++) {
          const a = Math.round(((src[y * N + x]! - min) / range) * 255);
          const px = y * N + x;
          mask[px] = a;
          if (a >= 128) {
            subjectPixels++;
            if (x < x0) x0 = x;
            if (x > x1) x1 = x;
            if (y < y0) y0 = y;
            if (y > y1) y1 = y;
          }
        }
      }
    }

    const bounds: CatalogPhotoBounds | null =
      x1 >= x0 && y1 >= y0
        ? {
            x: x0 / N,
            y: y0 / N,
            w: (x1 - x0 + 1) / N,
            h: (y1 - y0 + 1) / N,
          }
        : null;

    return {
      model: "u2netp",
      mask,
      bounds,
      coverage: subjectPixels / area,
      elapsedMs,
    };
  });
}
