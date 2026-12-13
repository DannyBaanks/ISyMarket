/** Nombre fijo del archivo de plantilla CSV (no cambia: los QA lo usan). */
export declare const TEMPLATE_FILENAME: string;
/** Plantilla CSV UTF-8 con los encabezados que el servidor reconoce. */
export declare function buildImportTemplateCsv(): string;
/** Excel necesita el BOM UTF-8 para no romper acentos/ñ. */
export declare const withUtf8Bom: (text: unknown) => string;
/** Al leer un archivo: quita el BOM y acepta «;» de Excel en español (sólo sin comas/comillas). */
export declare function normalizeUploadedCsv(raw: unknown): string;

export interface PreviewRow {
  sku?: string;
  name?: string;
  price_cents?: number;
  gtin?: string | null;
  isNew?: boolean;
  [k: string]: unknown;
}
/** Divide las filas válidas del preview en nuevas/actualizadas según las claves existentes. */
export declare function splitPreviewRows(validPreview: PreviewRow[] | unknown, knownSkus: Set<string> | string[]): { rows: PreviewRow[]; nuevos: number; actualizados: number };
/** Renglones aproximados (incluye encabezado); el número que manda es el del servidor. */
export declare const countCsvRows: (csv: string) => number;

export interface NormalizedImport {
  csv: string;
  convertidas: number;
  imagenes: number;
}
/** ¿Línea de la lista vieja con plecas? Trae «|», sin comas ni comillas (eso es CSV). */
export declare function isPipeLine(line: unknown): boolean;
/** Acepta CSV y/o líneas viejas de plecas; devuelve el CSV listo para el servidor,
 *  cuántas líneas se convirtieron y cuántas traían imagen (el CSV no la guarda). */
export declare function normalizeImportText(raw: unknown): NormalizedImport;

/** { msg, tech }: msg en español sencillo (null si no hay regla) y el texto crudo. */
export declare function explainCsvError(raw: unknown): { msg: string | null; tech: string };
/** El bloque de «Cargar varios» que catalogTab incrusta (único camino de importación). */
export declare function catalogImportBlock(deps: Record<string, any>): HTMLElement;
