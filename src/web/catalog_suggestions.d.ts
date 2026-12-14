// Sugerencias de listado de catálogo SIN modelo generativo: heurística 100%
// local y determinista para el asistente de publicación de productos/servicios.
// JS puro (sin DOM, sin red); el vocabulario es el de las ETIQUETAS EXACTAS de
// taxonomy.js (12 estantes, máx 2 niveles): no se inventan subcategorías.

/** Modo de entrega posible según lo escrito: posible, nunca una promesa. */
export type DeliveryToken = "HOME" | "MEET";

export interface CatalogSuggestionInput {
  /** Nombre del artículo o servicio tal como lo escribió la persona. */
  name?: string;
  /** Descripción libre del artículo. */
  description?: string;
  /** Categoría/subcategoría ya elegidas: también alimentan la clasificación. */
  category?: string;
  subcategory?: string;
  /** "PRODUCT" (por omisión) o "SERVICE". */
  kind?: string;
  /** Contexto del negocio (nombre/lema): sólo indica el estante, casi nunca la sub. */
  storeName?: string;
  tagline?: string;
  /** Fotos que ya tiene el artículo (para el aviso cuando falta). */
  photoCount?: number;
  /** true/false si ya aclaró envíos; undefined si no lo ha dicho. */
  shippable?: boolean;
}

export interface CatalogSuggestion {
  /** Propuesta de título para el buscador, máx 80 caracteres ("" si no hay texto). */
  title: string;
  /** Etiqueta exacta de taxonomy.js (máx 40) o "" si no hay certeza. */
  category: string;
  /** Etiqueta de subcategoría (máx 40) o "" (sólo estante). */
  subcategory: string;
  /** Tokens HOME y/o MEET: modos de entrega posibles según lo escrito. */
  delivery: DeliveryToken[];
  /** Aviso corto sobre la foto o el dato que falta; uno solo, o "". */
  tip: string;
}

/**
 * SIEMPRE devuelve { title, category, subcategory, delivery, tip }. Ante
 * clasificación incierta NO inventa: category/subcategory quedan "".
 * Misma entrada => misma salida (determinista, sin red ni modelo generativo).
 */
export declare function suggestCatalogListing(input?: CatalogSuggestionInput): CatalogSuggestion;
