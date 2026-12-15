/** Ayudante de CoDIA para fotos de producto (encuadre sugerido + recorte por máscara). */
import type { PhotoFrame } from "./product_photo.js";

/** Lado del lienzo asistido que espera CoDIA (RGB 320 × 320, octet-stream). */
export declare const ASSIST_SIZE: number;
/** Margen por lado alrededor del sujeto (fracción del lienzo final). */
export declare const ASSIST_MARGIN: number;
/** Un píxel de máscara cuenta como sujeto a partir de este valor (0–255). */
export declare const ASSIST_MASK_THRESHOLD: number;
/** Menos píxeles de sujeto que esto es ruido: no hay sujeto. */
export declare const ASSIST_MIN_SUBJECT_PX: number;
/** Tope de zoom de la convención de encuadre (clampPhotoFrame). */
export declare const ASSIST_MAX_ZOOM: number;

export interface AssistBox { x: number; y: number; w: number; h: number; }
export interface AssistMask { width: number; height: number; data: Uint8Array; }

/** Base64 estándar → bytes; null si no decodifica. */
export declare function decodeBase64Bytes(text: unknown): Uint8Array | null;
/** Máscara de 1/3/4 bytes por píxel → 1 canal; null si el largo no calza. */
export declare function maskToSingleChannel(bytes: Uint8Array | null, size: number): Uint8Array | null;
/** Caja del sujeto en píxeles del lienzo asistido; null si no hay sujeto. */
export declare function maskSubjectBounds(mask: Uint8Array | null, size: number, threshold?: number, minPx?: number): AssistBox | null;
/** Fracción de píxeles marcados como sujeto (0–1). */
export declare function maskCoverage(mask: Uint8Array | null, threshold?: number): number;
/** bounds del servidor —fracciones [0..1] del marco asistido (caso real: CatalogPhotoBounds) o píxeles crudos si algún valor > 1— → caja en px del lienzo asistido; null si inválidos. */
export declare function normalizeAssistBounds(raw: unknown, size: number): AssistBox | null;
/** Reescala una caja entre lienzos con ejes independientes. */
export declare function scaleBox(box: AssistBox, fromW: number, fromH: number, toW: number, toH: number): AssistBox;

export interface PhotoFrameSuggestion {
  frame: PhotoFrame;
  /** true si el sujeto cabe completo en el lienzo con margen. */
  fitsFully: boolean;
  /** true si el zoom ideal superó el tope 2.5× (sujeto pequeño). */
  capped: boolean;
  /** true si el resultado coincide con el encuadre por omisión y se ajustó a él. */
  snapped: boolean;
}
/** Encuadre sugerido con la convención de product_photo.js; `box` en px de la foto original. */
export declare function suggestPhotoFrame(sourceW: number, sourceH: number, box: AssistBox, margin?: number): PhotoFrameSuggestion;

export interface AssistResult {
  /** false = la foto no tenía un sujeto claro y `frame` es el encuadre centrado por omisión. */
  detected: boolean;
  /** Encuadre sugerido (zoom 1–2.5, x/y 0–100 %): compatible con clampPhotoFrame/computeBakeDraw. */
  frame: PhotoFrame;
  fitsFully: boolean;
  capped: boolean;
  snapped: boolean;
  /** Caja normalizada del sujeto: fracciones 0–1 de la foto original. */
  bounds: AssistBox | null;
  /** Caja en píxeles del lienzo asistido (size×size). */
  boundsAssist: AssistBox | null;
  /** Caja en píxeles de la foto original. */
  boundsSource: AssistBox | null;
  /** Máscara de 1 canal (0–255) al tamaño asistido; null si el servidor no trajo una válida. */
  mask: AssistMask | null;
  /** Fracción de píxeles de sujeto en la máscara (0–1). */
  coverage: number;
  /** Mensaje listo para mostrar en la ficha. */
  note: string;
}
/** Resultado útil cuando no hay sujeto: encuadre por omisión + nota honesta. */
export declare function assistFallback(note?: string): AssistResult;

export interface AssistPlanInfo { size?: number; sourceW: number; sourceH: number; margin?: number; }
/** Valida la respuesta del servidor y arma la sugerencia (puro; nunca lanza por «sin sujeto»). */
export declare function planAssistFromResponse(json: unknown, info: AssistPlanInfo): AssistResult;

export interface AssistCanvasPair { canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D; }
export type AssistCanvasPairFactory = (w: number, h: number) => AssistCanvasPair;
export type AssistImageSource = HTMLImageElement | ImageBitmap | HTMLCanvasElement;
export interface ImageDataLike { width: number; height: number; data: Uint8Array | Uint8ClampedArray | number[]; }

/** ImageData RGBA → bytes RGB crudos (octet-stream que recibe CoDIA). */
export declare function imageDataToRgbBytes(imageData: ImageDataLike): Uint8Array;
export interface ExtractAssistOptions { size?: number; canvasPair?: AssistCanvasPairFactory; }
/** Reescala la foto al cuadro asistido RGB size×size (estirada al cuadro). No muta el original. */
export declare function extractAssistRgb(source: AssistImageSource, options?: ExtractAssistOptions): { rgb: Uint8Array; width: number; height: number };

export interface AssistPhotoOptions extends ExtractAssistOptions {
  siteId: string | number;
  /** Inyección del llamador con la auth (la app inyecta el Bearer como api()). Por omisión, fetch mismo-origin. */
  authFetch?: (path: string, init?: RequestInit) => Promise<Response>;
  margin?: number;
}
/**
 * Pide el encuadre a CoDIA (POST octet-stream RGB 320×320). Sin sujeto devuelve el
 * fallback; errores de red/respuesta lanzan. Nunca muta el original ni el pipeline.
 */
export declare function assistProductPhoto(source: AssistImageSource, options: AssistPhotoOptions): Promise<AssistResult>;

export interface ApplyMaskOptions { smoothing?: boolean; canvasPair?: AssistCanvasPairFactory; }
/**
 * Aplica la máscara a una copia con la resolución original conservando el alfa
 * (alfa final = alfa original × máscara). Devuelve un canvas nuevo para vista
 * previa o export PNG/WebP; determinista y sin red.
 */
export declare function applyAssistMaskToCanvas(source: AssistImageSource, mask: AssistMask, options?: ApplyMaskOptions): HTMLCanvasElement;

export interface PreviewOptions { max?: number; type?: string; }
/** Vista previa CSP-segura: data: URL (nunca blob:) reducida a `max` px por lado. */
export declare function previewDataUrl(canvas: HTMLCanvasElement, options?: PreviewOptions): string;
/** Blob listo para subir/descargar: PNG o WebP (conservan el alfa). */
export declare function canvasBlob(canvas: HTMLCanvasElement, type?: string, quality?: number): Promise<Blob>;
