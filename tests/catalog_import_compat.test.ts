// Compatibilidad del importador ÚNICO de catálogo (src/web/catalog_import.js) con los
// formatos ANTERIORES, según el historial (git show f6dfad6 y 8fe3101 de src/web/app.js):
//  · plecas (importador viejo, ya retirado de la UI): una línea por producto
//    «CLAVE | nombre | precio | categoría | imagen https», campos opcionales salvo la
//    clave (sin clave se derivaba del nombre);
//  · CSV con MENOS columnas (8fe3101): encabezado sku,name,price,cost,gtin,stock_qty,category.
// El único camino CSV acepta ambos: las plecas se convierten (normalizeImportText) y el
// CSV anterior sigue pasando la validación de encabezados del servidor REAL
// (evaluateCsvRows: exige renglón de encabezados y, por fila, sku y precio).
// La imagen del formato viejo NO es importable por CSV (commitCsvImport escribe
// image_url ''); por eso se cuenta (imagenes) y jamás se inventa columna silenciosa.
// Aquí: helpers puros sin DOM + validación contra el servidor real vía harness().

import { describe, expect, test } from "bun:test";
import { isPipeLine, normalizeImportText } from "../src/web/catalog_import.js";
import { harness } from "./helpers";

// Misma spec que usa tests/commerce.test.ts para crear sitios válidos.
const SPEC = {
  name: "Abarrotes Doña Lupe",
  tagline: "Despensa y pan dulce",
  about: "Desde 1990 en la colonia.",
  theme: "clean-commerce",
  accent: "#e85d04",
  contact: { whatsapp: "5512345678", email: "lupe@example.mx", address: "Calle 5 #12" },
  faq: [],
};

/** Comerciante con tienda y 2 productos ya en catálogo (CONCHA y REF-600), como
 *  estaría la cuenta de quien usaba el importador viejo. */
async function tienda() {
  const h = harness();
  const u = await h.user("compat" + Math.random().toString(36).slice(2, 8));
  const prov = await u.call("POST", "/v1/providers", { kind: "HUMAN", display_name: "Doña Lupe", capabilities: ["abarrotes"] });
  expect(prov.status).toBe(201);
  const site = await u.call("POST", "/v1/sites", { provider_id: prov.json.id, slug: "compat-" + Math.random().toString(36).slice(2, 8), ...SPEC });
  expect(site.status).toBe(201);
  const cat = await u.call("POST", `/v1/sites/${site.json.id}/products`, {
    products: [
      { sku: "CONCHA", name: "Concha de coco", price_cents: 1600, category: "Pan dulce" },
      { sku: "REF-600", name: "Refresco original 600 ml", price_cents: 1850, category: "Bebidas" },
    ],
  });
  expect(cat.status).toBe(201);
  return { h, u, siteId: site.json.id as string };
}

const skus = (json: any) => new Map<string, any>((json.valid_preview || []).map((o: any) => [o.sku as string, o]));

describe("catalog_import compat: helpers puros (sin DOM)", () => {
  test("isPipeLine: plecas sí; coma, comilla o vacía no (eso es CSV y se respeta)", () => {
    expect(isPipeLine("CONCHA | Concha | 14.00 | Pan dulce")).toBe(true);
    expect(isPipeLine("sku,nombre,precio")).toBe(false);
    expect(isPipeLine('"CLAVE | raro",12.00')).toBe(false); // con comilla es CSV
    expect(isPipeLine("   ")).toBe(false);
    expect(isPipeLine("sin plecas")).toBe(false);
  });

  test("una línea de plecas → CSV equivalente; la imagen NO se cuela como columna", () => {
    const r = normalizeImportText("CONCHA | Concha de coco | 16.00 | Pan dulce | https://ejemplo.mx/foto.jpg");
    expect(r.convertidas).toBe(1);
    expect(r.imagenes).toBe(1); // se cuenta para avisar en la UI; el servidor no la guarda
    expect(r.csv).toBe("sku,nombre,precio,categoria\nCONCHA,Concha de coco,16.00,Pan dulce");
    expect(r.csv).not.toContain("https://");
    expect(r.csv).not.toContain("imagen");
  });

  test("plecas sin categoría ni imagen; sin clave se deriva del nombre (como el importador viejo)", () => {
    const r = normalizeImportText(" | Concha amarilla | 14.50");
    expect(r.convertidas).toBe(1);
    expect(r.imagenes).toBe(0);
    const rows = r.csv.split("\n");
    expect(rows[0]).toBe("sku,nombre,precio,categoria");
    expect(rows[1]).toBe("CONCHA-AMARILLA,Concha amarilla,14.50,");
  });

  test("CSV puro (sin plecas) se respeta byte a byte: la conversión es no-op", () => {
    const csv = ["sku,name,price,cost,gtin,stock_qty,category", "PASTOR,Taco al pastor,18.00,9.00,7501031311309,50,Tacos"].join("\n");
    const r = normalizeImportText(csv);
    expect(r.csv).toBe(csv);
    expect(r.convertidas).toBe(0);
    expect(r.imagenes).toBe(0);
  });

  test("mezclas: CSV con encabezado + línea de plecas; la fila CSV queda intacta y la pleca aterriza en las columnas del servidor", () => {
    const r = normalizeImportText([
      "sku,nombre,precio,categoria",
      "CONCHA,Concha de coco,16.00,Pan dulce",
      "REF-600 | Refresco original 600 ml | 18.50 | Bebidas | https://ejemplo.mx/ref.jpg",
    ].join("\n"));
    expect(r.convertidas).toBe(1);
    expect(r.imagenes).toBe(1);
    const out = r.csv.split("\n");
    expect(out[0]).toBe("sku,nombre,precio,categoria"); // encabezado sin cambios
    expect(out[1]).toBe("CONCHA,Concha de coco,16.00,Pan dulce"); // fila CSV intacta
    expect(out[2]).toBe("REF-600,Refresco original 600 ml,18.50,Bebidas"); // plecas convertidas
  });

  test("pegado de sólo plecas (sin encabezado) recibe el de 4 columnas; el BOM no rompe", () => {
    const r = normalizeImportText("\uFEFFCONCHA | Concha | 14.00 | Pan dulce\nAGUA | Agua de jamaica | 12.00");
    expect(r.convertidas).toBe(2);
    expect(r.csv).toBe("sku,nombre,precio,categoria\nCONCHA,Concha,14.00,Pan dulce\nAGUA,Agua de jamaica,12.00,");
  });

  test("encabezado del CSV mezclado con menos columnas (sólo sku,nombre): se completa al final sin tocar las filas CSV", () => {
    const r = normalizeImportText(["sku,nombre", "CONCHA,Concha de coco", "CHOCO | Concha de chocolate | 16.50"].join("\n"));
    expect(r.csv).toBe("sku,nombre,precio,categoria\nCONCHA,Concha de coco\nCHOCO,Concha de chocolate,16.50,");
  });
});

describe("catalog_import compat: contra el servidor real (/catalog/import/preview)", () => {
  test("pegado de plecas convertido pasa la validación: actualiza existente y agrega nuevos", async () => {
    const { u, siteId } = await tienda();
    const pegado = [
      "CONCHA | Concha de coco grande | 18.00 | Pan dulce | https://ejemplo.mx/concha.jpg", // existente → actualiza
      "CHOCO-PAN | Concha de chocolate | 16.50 | Pan dulce", // nuevo
      "AGUA-600 | Agua de frutas 600 ml | 12.00", // nuevo, sin categoría
    ].join("\n");
    const norm = normalizeImportText(pegado);
    expect(norm.convertidas).toBe(3);
    const r = await u.call("POST", `/v1/sites/${siteId}/catalog/import/preview`, { csv: norm.csv });
    expect(r.status).toBeLessThan(300);
    expect(r.json.valid_count).toBe(3);
    expect(r.json.exception_count).toBe(0);
    const bySku = skus(r.json);
    expect(bySku.get("CONCHA")!.price_cents).toBe(1800); // precio de la pleca, convertido
    expect(bySku.get("CONCHA")!.category).toBe("Pan dulce");
    expect(bySku.get("CHOCO-PAN")!.name).toBe("Concha de chocolate");
    expect(bySku.get("AGUA-600")!.category ?? "").toBe("");
  });

  test("CSV ANTERIOR con menos columnas (sku,name,price,cost,gtin,stock_qty,category) sigue pasando encabezados y filas", async () => {
    const { u, siteId } = await tienda();
    const csvViejo = [
      "sku,name,price,cost,gtin,stock_qty,category",
      "PASTOR,Taco al pastor,18.00,9.00,7501031311309,50,Tacos", // nuevo
      "REF-600,Refresco original 600 ml,19.00,,,24,Bebidas", // ya existía (1850): pasa igual
    ].join("\n");
    const r = await u.call("POST", `/v1/sites/${siteId}/catalog/import/preview`, { csv: csvViejo });
    expect(r.status).toBeLessThan(300);
    expect(r.json.valid_count).toBe(2);
    expect(r.json.exception_count).toBe(0); // sin «sku is missing» ni «csv must include a header row»
    const bySku = skus(r.json);
    expect(bySku.get("REF-600")!.price_cents).toBe(1900);
    expect(bySku.get("PASTOR")!.gtin).toBe("7501031311309");
  });

  test("mezcla plecas + CSV válida ante el servidor; los errores por fila siguen honestos (precio inválido, sku faltante)", async () => {
    const { u, siteId } = await tienda();
    const norm = normalizeImportText([
      "sku,nombre,precio,categoria",
      "REF-600 | Refresco sabor natural | 20.00 | Bebidas", // pleca: actualiza
      "PASTOR,Taco al pastor,18.00,Tacos", // CSV: nuevo
      "BUNUELO,Buñuelo de viento,abc,Pan dulce", // CSV: precio inválido
      ",Sin clave,12.00,Pan dulce", // CSV: sku faltante
    ].join("\n"));
    expect(norm.convertidas).toBe(1);
    const r = await u.call("POST", `/v1/sites/${siteId}/catalog/import/preview`, { csv: norm.csv });
    expect(r.status).toBeLessThan(300);
    expect(r.json.valid_count).toBe(2); // pleca + fila CSV buena
    expect(r.json.exception_count).toBe(2); // las dos malas, por fila
    const errores = (r.json.exceptions || []).map((e: any) => String(e.error)) as string[];
    expect(errores.some((e: string) => /^price must be a non-negative MXN amount/.test(e))).toBe(true);
    expect(errores.some((e: string) => /^sku is missing$/.test(e))).toBe(true);
    const bySku = skus(r.json);
    expect(bySku.get("REF-600")!.price_cents).toBe(2000); // pleca aterrizó en la columna precio
    expect(bySku.get("PASTOR")!.name).toBe("Taco al pastor"); // fila CSV no se corrompió
  });
});
