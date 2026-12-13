/** «Mejorar foto» y «Fondo blanco» de CoDIA: aritmética de píxeles local, sin IA en el canvas. */

/** Lado máximo de trabajo para mejorar (el horneado final es 1200 px). Nunca re-escala hacia arriba. */
export declare const ENHANCE_WORK_MAX: number;
/** Cuantil bajo del histograma que define sombras (0.5 %). */
export declare const LEVELS_LOW_Q: number;
/** Cuantil alto del histograma que define luces (99.5 %). */
export declare const LEVELS_HIGH_Q: number;

export interface ImageDataLike { width: number; height: number; data: Uint8ClampedArray | Uint8Array | number[]; }
export interface EnhanceCanvasPair { canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D; }
export type EnhanceCanvasPairFactory = (w: number, h: number) => EnhanceCanvasPair;
export type EnhanceImageSource = HTMLImageElement | ImageBitmap | HTMLCanvasElement;

/** Tamaño de trabajo: tapa el lado mayor en `maxSide` (sin subir escala). */
export declare function planWorkingSize(width: number, height: number, maxSide?: number): { width: number; height: number; scaled: boolean };
/** Cuantil de un histograma de luma ponderado → nivel de luma 0–255. Tolerante a null. */
export declare function histogramPercentile(hist: ArrayLike<number> | null, total: number, q: number): number;
/** Media y niveles de sombra/luz (0.5 %/99.5 %) ponderados por alfa. Puro. */
export declare function computeLumaStats(imageData: ImageDataLike): { total: number; mean: number; pLow: number; pHigh: number };

export interface LevelsPlan {
  /** Nivel de luma que entra como sombra (percentil bajo de la foto). */
  inLow: number;
  /** Nivel de luma que entra como luz (percentil alto de la foto). */
  inHigh: number;
  /** A dónde cae la sombra corregida (conservador: mitad de su distancia, tope 40). */
  outLow: number;
  /** A dónde cae la luz corregida (conservador: 40 % de lo que faltaba, piso 208). */
  outHigh: number;
}
/** Corrección conservadora de sombras/luces; null = la foto ya está bien, no se toca. */
export declare function planLevelsCorrection(stats: { total: number; mean: number; pLow: number; pHigh: number } | null): LevelsPlan | null;
/** LUT 0–255 del plan de niveles; identidad si el plan es null. */
export declare function buildLevelsLut(plan: LevelsPlan | null): Uint8Array;
/** Aplica la LUT a los canales de color en el mismo ImageData (el alfa no se toca). LUT null/inválida = no-op. */
export declare function applyLutInPlace(imageData: ImageDataLike, lut: Uint8Array | null): ImageDataLike;

export interface SharpenPlan { amount: number; radius: number; passes: number; }
/** Nitidez moderada (unsharp amount 0.55; radio 2 en fotos ≥ 900 px de lado, 1 en chicas). */
export declare function planSharpen(width: number, height: number): SharpenPlan;
/** Box blur consciente del alfa (premultiplicado + des-premultiplicado). Puro. */
export declare function boxBlurPremultiplied(imageData: ImageDataLike, radius: number, passes?: number): Uint8ClampedArray;
/**
 * Máscara de enfoque real: out = orig + amount·(orig − difuminada). Sólo el interior
 * opaco (a=255); bordes y transparencias quedan como están (sin halos). No muta `data`.
 */
export declare function sharpenImageData(imageData: ImageDataLike, options?: SharpenPlan | { amount?: number; radius?: number; passes?: number }): Uint8ClampedArray;
/** ¿Algún píxel con alfa < 250? (muestreo acotado a `maxSamples`). */
export declare function hasTransparency(imageData: ImageDataLike, maxSamples?: number): boolean;

export interface StudioShadowPlan { blurPx: number; downscale: number; offsetY: number; opacity: number; }
/** Geometría de la sombra suave de estudio, proporcional a la foto. */
export declare function planStudioShadow(width: number, height: number): StudioShadowPlan;

export interface EnhanceCanvasOptions extends SharpenPlan { canvasPair?: EnhanceCanvasPairFactory; maxSide?: number; sharpen?: boolean; }
/** «Mejorar foto»: niveles conservadores + unsharp, en un lienzo nuevo. `levels` null = no hacía falta. */
export declare function enhanceProductPhotoCanvas(source: EnhanceImageSource, options?: EnhanceCanvasOptions): { canvas: HTMLCanvasElement; levels: LevelsPlan | null; sharpened: boolean };
export interface StudioCanvasOptions { canvasPair?: EnhanceCanvasPairFactory; maxSide?: number; }
/**
 * «Fondo blanco»: blanco de estudio + sombra suave desde el alfa del sujeto y sujeto
 * encima. `shadow:false` cuando la foto no tiene transparencia real (sin máscara no
 * hay sombra honesta). Determinista, sin red.
 */
export declare function composeStudioBackdrop(source: EnhanceImageSource, options?: StudioCanvasOptions): { canvas: HTMLCanvasElement; shadow: boolean; plan: StudioShadowPlan };
