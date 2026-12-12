/**
 * Zona por código postal — catálogo congelado de Correos de México (Sepomex),
 * fuente oficial: CodigoPostal_Exportar.aspx (ver scripts/build_cp_catalog.ts).
 *
 * El CP identifica una ZONA (municipio/estado), nunca una dirección exacta:
 * el recorrido de CoDIA guarda una sola zona confirmada por negocio y la
 * cobertura de entregas se configura aparte, en Mi negocio (opt-in).
 * Si un CP no está en el catálogo, se responde honesto: se pide corrección o
 * se ofrece elegir estado y municipio; jamás se inventa un lugar.
 */
import { readFileSync } from "node:fs";
import { invalid, notFound } from "../core/util";
import { ZONAS_MX } from "../web/zonas_mx.js";

export interface ZonaCp { cp: string; municipio: string; estado: string; c_estado: string }

const stateNames = new Map(ZONAS_MX.map((zone) => [zone.id, zone.label]));
let cache: { path: string; rows: Map<string, ZonaCp> } | null = null;

function loadCatalog(): Map<string, ZonaCp> {
  // El catálogo vive junto al repo (src/data). Para entornos congelados se puede
  // apuntar a otro archivo con ISYMARKET_CP_CATALOG.
  const path = process.env.ISYMARKET_CP_CATALOG || `${import.meta.dir}/../../src/data/cp_catalog.txt`;
  if (cache?.path === path) return cache.rows;
  const rows = new Map<string, ZonaCp>();
  let text: string;
  try {
    text = readFileSync(path, "utf8");
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
    return rows; // Una instalación sin catálogo conserva la selección manual.
  }
  for (const line of text.split("\n")) {
    const t = line.trim();
    if (!/^\d{5}\|/.test(t)) continue;
    const [cp, mun, cEdo] = t.split("|");
    if (!cp || !mun || !cEdo) continue;
    // Un CP pertenece a un municipio (rara vez comparte); nos quedamos con el primero.
    if (!rows.has(cp)) rows.set(cp, { cp, municipio: mun, estado: stateNames.get(cEdo) ?? "", c_estado: cEdo });
  }
  cache = { path, rows };
  return rows;
}

/** Resuelve un CP de cinco dígitos (conserva ceros iniciales) o lanza 404 honesto. */
export function lookupCp(cpRaw: string): ZonaCp {
  const cp = String(cpRaw || "").trim();
  if (!/^\d{5}$/.test(cp)) throw invalid("el código postal son cinco dígitos");
  const hit = loadCatalog().get(cp);
  if (!hit || !hit.estado) throw notFound("ese código postal no está en el catálogo oficial; revísalo o elige tu estado y municipio");
  return hit;
}

export interface EstadoZonas { id: string; label: string; municipios: string[] }

/** Estados y municipios para «No sé mi código postal». */
export function listZonas(): EstadoZonas[] {
  return ZONAS_MX;
}

/** Confirma que un par municipio/estado elegido a mano existe en el catálogo (sin CP). */
export function resolveAltZona(estado: string, municipio: string): { municipio: string; estado: string; c_estado: string } {
  const zone = ZONAS_MX.find((item) => item.label === String(estado || "").trim());
  if (!zone) throw notFound("ese estado no está en el catálogo oficial");
  const city = zone.municipios.find((item) => item.toLowerCase() === String(municipio || "").trim().toLowerCase());
  if (!city) throw notFound("ese municipio no está en el catálogo oficial; revísalo");
  return { municipio: city, estado: zone.label, c_estado: zone.id };
}
