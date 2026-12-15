/**
 * Genera src/web/zonas_mx.js (estados + municipios) a partir del catálogo ya
 * descargado en src/data/cp_catalog.txt — sin volver a consultar la red.
 * Uso: bun run scripts/generate_zonas.ts
 */
const STATE_NAMES: Record<string, string> = {
  "01": "Aguascalientes", "02": "Baja California", "03": "Baja California Sur",
  "04": "Campeche", "05": "Coahuila de Zaragoza", "06": "Colima", "07": "Chiapas",
  "08": "Chihuahua", "09": "Ciudad de México", "10": "Durango", "11": "Guanajuato",
  "12": "Guerrero", "13": "Hidalgo", "14": "Jalisco", "15": "México",
  "16": "Michoacán de Ocampo", "17": "Morelos", "18": "Nayarit", "19": "Nuevo León",
  "20": "Oaxaca", "21": "Puebla", "22": "Querétaro", "23": "Quintana Roo",
  "24": "San Luis Potosí", "25": "Sinaloa", "26": "Sonora", "27": "Tabasco",
  "28": "Tamaulipas", "29": "Tlaxcala", "30": "Veracruz de Ignacio de la Llave",
  "31": "Yucatán", "32": "Zacatecas",
};

const rows = (await Bun.file(new URL("../src/data/cp_catalog.txt", import.meta.url)).text()).trim().split("\n");
const munis = new Map<string, Set<string>>();
for (const row of rows) {
  const [, mun, cEdo] = row.split("|");
  if (!mun || !cEdo) continue;
  if (!munis.has(cEdo)) munis.set(cEdo, new Set());
  munis.get(cEdo)!.add(mun);
}
const states = Object.entries(STATE_NAMES).map(([id, label]) => ({
  id,
  label,
  municipios: [...(munis.get(id) ?? new Set())].sort((a, b) => a.localeCompare(b, "es")),
}));
const body = `// ISyMarket — estados y municipios de México, derivados del Catálogo Nacional de
// Códigos Postales de Correos de México (fuente oficial, ver scripts/build_cp_catalog.ts).
// Generado: no editar a mano. Respaldo sin servidor para «No sé mi código postal».
export const ZONAS_MX = ${JSON.stringify(states)};
`;
const out = new URL("../src/web/zonas_mx.js", import.meta.url);
await Bun.write(out, body);
const n = states.reduce((acc, s) => acc + s.municipios.length, 0);
console.log(`estados: ${states.length} · municipios: ${n} · ${(Bun.file(out).size / 1024).toFixed(0)} KB`);
