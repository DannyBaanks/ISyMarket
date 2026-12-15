/** Límite real del servidor: 5 MB por foto. */
export declare const PHOTO_MAX_BYTES: number;
/** La foto de producto se cuadra a 1200 × 1200 JPG. */
export declare const PRODUCT_PHOTO_SIZE: number;
/** Calidad JPEG de la optimización local al aplicar. */
export declare const PHOTO_JPEG_QUALITY: number;
/** Tipos que ofrece el selector de archivos. */
export declare const PHOTO_ACCEPT: string;
export declare const PHOTO_URL_RE: RegExp;
export declare const MEDIA_URL_RE: RegExp;
export declare const PHOTO_FORMAT_LABELS: Record<string, string>;

export declare function validProductImageUrl(value: unknown): boolean;
/** Firma real del archivo (magic bytes): jpeg|png|webp|gif|bmp|avif|heic|null. */
export declare function sniffPhotoBytes(bytes: Uint8Array): string | null;

export interface PhotoPlan {
  ok: boolean;
  error?: string;
  kind?: string;
  sniffed?: string;
  localConvert?: boolean;
  note?: string;
}
export declare function planProductPhoto(info: { bytes: Uint8Array; size: number; name?: string; type?: string }): PhotoPlan;

export interface PhotoFrame {
  zoom: number;
  x: number;
  y: number;
}
export declare function clampPhotoFrame(value: unknown): PhotoFrame;
export declare function defaultPhotoFrame(): PhotoFrame;

export interface BakeDraw {
  scale: number;
  dx: number;
  dy: number;
  target: number;
}
export declare function computeBakeDraw(sourceW: number, sourceH: number, frame: unknown, target?: number): BakeDraw;

export interface PipelineStage {
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
  frame: PhotoFrame;
  meta: Record<string, unknown>;
}
export interface PipelineStep {
  id: string;
  label: string;
  apply: (stage: PipelineStage) => void;
}
/** Punto de extensión para «Quitar fondo» y «Encuadre de CoDIA» (módulo local, sin IA en canvas). */
export declare const productPhotoPipeline: PipelineStep[];
export declare function runProductPhotoPipeline(stage: PipelineStage): PipelineStage;
