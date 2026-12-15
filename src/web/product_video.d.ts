/** Límite real del servidor: 7 MiB por video. */
export declare const VIDEO_MAX_BYTES: number;
/** Tipos que ofrece el selector de archivos (MP4, WebM). */
export declare const VIDEO_ACCEPT: string;
/** Sólo clips propios /media/med_<id>.mp4|.webm: nada externo. */
export declare const PRODUCT_VIDEO_URL_RE: RegExp;
/** Sin video (null o vacío) es válido; con video, sólo URL propia /media/…mp4|webm. */
export declare function validProductVideoUrl(value: unknown): boolean;
export declare const VIDEO_FORMAT_LABELS: Record<string, string>;
/** Firma real del archivo (magic bytes): mp4|webm|null. */
export declare function sniffVideoBytes(bytes: Uint8Array): string | null;

export interface VideoPlan {
  ok: boolean;
  error?: string;
  sniffed?: "mp4" | "webm";
  mime?: string;
  note?: string;
}
export declare function planProductVideo(info: { bytes: Uint8Array; size: number; name?: string; type?: string }): VideoPlan;
/** "" = el navegador no puede reproducir el contenedor. */
export declare function canPlayVideoType(mime: string | undefined): string;
/** Carga sólo metadatos: true si este navegador puede reproducir el clip ya subido. */
export declare function videoPlayable(url: string, timeoutMs?: number): Promise<boolean>;
