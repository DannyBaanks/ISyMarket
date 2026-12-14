// Sugerencias de listado de catálogo SIN modelo generativo: catalog_suggestions.js
// es 100% local y determinista (misma entrada => misma salida). Este test fija su
// contrato: títulos de máx 80, vocabulario EXACTO de taxonomy.js (nada inventado),
// honestidad ante lo incierto ("" en vez de adivinar), tokens de entrega posibles
// (HOME|MEET, nunca promesas) y avisos de foto/dato faltante.
import { describe, expect, test } from "bun:test";
import { suggestCatalogListing, type CatalogSuggestion } from "../src/web/catalog_suggestions.js";
import { CATEGORIES } from "../src/web/taxonomy.js";

// El estante y la subcategoría propuestas DEBEN existir en la taxonomía real.
const shelves = new Map(CATEGORIES.map((c) => [c.label, new Set(c.subcategories.map((s) => s.label))]));
const inTaxonomy = (category: string, subcategory: string) =>
  shelves.has(category) && (subcategory === "" || (shelves.get(category) as Set<string>).has(subcategory));

const DELIVERY_SHAPES = ["", "MEET", "HOME", "MEET,HOME", "HOME,MEET"];
const validDelivery = (s: CatalogSuggestion) => DELIVERY_SHAPES.includes(s.delivery.join(",")) && s.delivery.every((t) => t === "HOME" || t === "MEET");

describe("catalog_suggestions: contrato de suggestCatalogListing", () => {
  test("sin datos: no inventa nada; clasificación vacía, entrega vacía, aviso honesto", () => {
    const s = suggestCatalogListing();
    expect(s.title).toBe("");
    expect(s.category).toBe("");
    expect(s.subcategory).toBe("");
    expect(s.delivery).toEqual([]);
    expect(s.tip).toBe("No logré clasificarlo: elige tú la categoría y subcategoría.");
  });

  test("artículo claro: estante y subcategoría exactos; MEET por omisión y aviso de envíos", () => {
    const s = suggestCatalogListing({ name: "Tacos de birria", description: "Orden de 5 tacos con consomé", photoCount: 2 });
    expect(s.category).toBe("Comida y bebidas");
    expect(s.subcategory).toBe("Antojitos y tacos");
    expect(inTaxonomy(s.category, s.subcategory)).toBe(true);
    expect(s.delivery).toEqual(["MEET"]);
    expect(s.tip).toBe("Aclara si haces envíos o solo entrega en mano.");
  });

  test("servicio (kind SERVICE) a domicilio: HOME y aviso de foto", () => {
    const s = suggestCatalogListing({
      kind: "SERVICE",
      name: "Plomería a domicilio",
      description: "Destape de fugas y reparación de baños",
      photoCount: 0,
    });
    expect(s.category).toBe("Servicios locales");
    expect(s.subcategory).toBe("Reparaciones del hogar");
    expect(s.delivery).toEqual(["HOME"]);
    expect(s.tip).toBe("Sube una foto de tu trabajo: es lo primero que miran.");
  });

  test("la palabra «servicio» en el texto manda sobre las reglas de artículo", () => {
    const s = suggestCatalogListing({ name: "Servicio de limpieza de colchones", description: "Lavado profundo a domicilio", photoCount: 2 });
    expect(s.category).toBe("Servicios locales");
    expect(s.subcategory).toBe("Limpieza");
    expect(s.delivery).toEqual(["HOME"]);
    expect(s.tip).toBe("");
  });

  test("producto con envío aclarado: MEET+HOME y sin aviso pendiente", () => {
    const s = suggestCatalogListing({
      name: "Perfume importado de 100ml",
      description: "Envío a domicilio el mismo día",
      photoCount: 3,
      shippable: true,
    });
    expect(s.category).toBe("Belleza y cuidado");
    expect(s.subcategory).toBe("Perfumes y aromas");
    expect(s.delivery).toEqual(["MEET", "HOME"]);
    expect(s.tip).toBe("");
  });

  test("título de máx 80 cortado en palabra; papelería escolar nunca es imprenta", () => {
    const s = suggestCatalogListing({
      name: "Plumas gel de 0.7 milímetros tinta negra extra fina para escribir suave " + "x".repeat(60),
      photoCount: 1,
    });
    expect(s.title.length).toBeLessThanOrEqual(80);
    expect(s.title).toBe("Plumas gel de 0.7 milímetros tinta negra extra fina para escribir suave");
    expect(s.category).toBe("Papelería, arte y regalos");
    expect(s.subcategory).toBe("Escolar y oficina");
  });

  test("etiquetas de imprenta explícitas sí proponen Impresiones y copias", () => {
    const s = suggestCatalogListing({ name: "Invitaciones para boda", photoCount: 1 });
    expect(s.category).toBe("Papelería, arte y regalos");
    expect(s.subcategory).toBe("Impresiones y copias");
  });

  test("ropa se afina por género; sin género queda sólo el estante", () => {
    const mujer = suggestCatalogListing({ name: "Playera de algodón para mujer", photoCount: 1 });
    expect(mujer.category).toBe("Moda y accesorios");
    expect(mujer.subcategory).toBe("Ropa de mujer");
    expect(mujer.tip).toBe("Agrega una segunda foto: otro ángulo o un detalle cercano.");

    const nina = suggestCatalogListing({ name: "Vestido para niña", photoCount: 2 });
    expect(nina.subcategory).toBe("Ropa de niños");
    expect(nina.tip).toBe("Describe color, medida, sabor o modelo: ayuda a venderlo.");

    const sinGenero = suggestCatalogListing({ name: "Chamarra de cuero", photoCount: 2 });
    expect(sinGenero.category).toBe("Moda y accesorios");
    expect(sinGenero.subcategory).toBe("");
  });

  test("palabras clave con eñe casan (piñata => Artesanía) porque se normalizan igual que el texto", () => {
    const s = suggestCatalogListing({ name: "Piñatas artesanales de cartón", photoCount: 0 });
    expect(s.category).toBe("Papelería, arte y regalos");
    expect(s.subcategory).toBe("Artesanía");
    expect(s.tip).toBe("Falta la foto: sube una real del producto con buena luz.");
  });

  test("ante clasificación incierta: propuesta vacía, entrega MEET y aviso de clasificar", () => {
    const s = suggestCatalogListing({ name: "Pedacería surtida variada", description: "Varios objetos diferentes en color y tamaño", photoCount: 2 });
    expect(s.title).toBe("Pedacería surtida variada");
    expect(s.category).toBe("");
    expect(s.subcategory).toBe("");
    expect(s.delivery).toEqual(["MEET"]);
    expect(s.tip).toBe("No logré clasificarlo: elige tú la categoría y subcategoría.");
  });

  test("el contexto del negocio sólo da el estante, no la subcategoría del artículo", () => {
    const s = suggestCatalogListing({ storeName: "Papelería El Sótano", photoCount: 0 });
    expect(s.category).toBe("Papelería, arte y regalos");
    expect(s.subcategory).toBe("");
    expect(s.delivery).toEqual(["MEET"]);
    expect(s.tip).toBe("Falta la foto: sube una real del producto con buena luz.");
  });

  test("todo estante/subcategoría propuesto existe en la taxonomía y entrega es válida", () => {
    const samples: Array<[string, string, string]> = [
      ["Quesadillas de flor de calabaza", "Comida y bebidas", "Antojitos y tacos"],
      ["Tres leches de tres pisos", "Comida y bebidas", "Pan dulce y pasteles"],
      ["Huevos por docena", "Abarrotes y despensa", "Lácteos y huevo"],
      ["Funda con mica para celular", "Tecnología y accesorios", "Accesorios para celular"],
      ["Bocina portátil bluetooth", "Tecnología y accesorios", "Audio"],
      ["Laptop reacondicionada 8GB", "Tecnología y accesorios", "Cómputo y periféricos"],
      ["Tenis de piel talla 28", "Moda y accesorios", "Calzado"],
      ["Mochila impermeable", "Moda y accesorios", "Bolsos y mochilas"],
      ["Bicicleta de montaña rodada 26", "Deportes y aire libre", "Bicicletas"],
      ["Mancuernas hexagonales de 10 kilos", "Deportes y aire libre", "Accesorios de ejercicio"],
      ["Libretas de cuadrito", "Papelería, arte y regalos", "Escolar y oficina"],
      ["Arreglo floral para aniversario", "Papelería, arte y regalos", "Flores y arreglos"],
      ["Croquetas para perro chico", "Mascotas", "Alimento y snacks"],
      ["Shampoo sin sal de 400ml", "Belleza y cuidado", "Higiene personal"],
      ["Detergente en polvo", "Hogar y muebles", "Limpieza y lavandería"],
      ["Cobija tejida individual", "Hogar y muebles", "Decoración y textiles"],
      ["Cambio de pantalla de celular", "Tecnología y accesorios", "Reparación de equipos"],
      ["Clases de guitarra para principiantes", "Servicios locales", "Clases y tutorías"],
    ];
    for (const [name, category, subcategory] of samples) {
      const s: CatalogSuggestion = suggestCatalogListing({ name, photoCount: 1 });
      expect(s.category).toBe(category);
      expect(s.subcategory).toBe(subcategory);
      expect(inTaxonomy(s.category, s.subcategory)).toBe(true);
      expect(validDelivery(s)).toBe(true);
    }
  });

  test("determinista: la misma entrada siempre da la misma salida", () => {
    const input = { name: "Tacos de birria", description: "Orden de 5", storeName: "Birriería", tagline: "Comida", photoCount: 1, shippable: false };
    expect(suggestCatalogListing(input)).toEqual(suggestCatalogListing(input));
  });
});
