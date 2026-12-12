import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { fileURLToPath } from "node:url";
import { mintToken } from "../src/core/auth";
import { harness } from "./helpers";
import { listZonas, lookupCp } from "../src/market/cp";

// Zona por código postal: catálogo oficial de Correos de México congelado en
// src/data/cp_catalog.txt. El CP es zona (municipio/estado), nunca dirección.

describe("catálogo de códigos postales (fuente oficial)", () => {
  const originalCatalog = process.env.ISYMARKET_CP_CATALOG;
  beforeAll(() => { process.env.ISYMARKET_CP_CATALOG = fileURLToPath(new URL("./fixtures/cp-zonas.txt", import.meta.url)); });
  afterAll(() => {
    if (originalCatalog === undefined) delete process.env.ISYMARKET_CP_CATALOG;
    else process.env.ISYMARKET_CP_CATALOG = originalCatalog;
  });
  test("CP válido resuelve municipio y estado", () => {
    const z = lookupCp("28000");
    expect(z.cp).toBe("28000");
    expect(z.municipio).toBe("Colima");
    expect(z.estado).toBe("Colima");
  });

  test("CP con cero inicial se conserva como cadena", () => {
    const z = lookupCp("06000");
    expect(z.cp).toBe("06000"); // NO 6000
    expect(z.municipio).toBe("Cuauhtémoc");
    expect(z.estado).toBe("Ciudad de México");
    const centro = lookupCp("01000");
    expect(centro.municipio).toBe("Álvaro Obregón"); // acentos intactos (UTF-8)
  });

  test("CP inválido o inexistente: error honesto, nada inventado", () => {
    expect(() => lookupCp("6000")).toThrow(); // cuatro dígitos
    expect(() => lookupCp("99999")).toThrow(); // no existe
    expect(() => lookupCp("abcde")).toThrow();
  });

  test("zonas para «No sé mi código postal»: 32 estados con municipios reales", () => {
    const estados = listZonas();
    expect(estados).toHaveLength(32);
    const cdmx = estados.find((e) => e.id === "09")!;
    expect(cdmx.label).toBe("Ciudad de México");
    expect(cdmx.municipios).toContain("Coyoacán");
    expect(cdmx.municipios).toContain("Cuauhtémoc");
    const edomex = estados.find((e) => e.id === "15")!;
    expect(edomex.label).toBe("México");
    expect(edomex.municipios.length).toBeGreaterThan(100);
  });
});

// Cola de giros: dos roles (comerciante dueño de la tienda y equipo con giro:review),
// agrupación por giro normalizado y decisión reutilizable. Sin correos reales.
describe("cola de giros sin clasificación clara", () => {
  const h = harness();
  let siteId = "";

  test("el comerciante registra el giro pendiente de su tienda", async () => {
    const merchant = await h.user("giro_dueno");
    const prov = await merchant.call("POST", "/v1/providers", { kind: "HUMAN", display_name: "Expografic", capabilities: ["commerce"] });
    const site = await merchant.call("POST", "/v1/sites", { provider_id: prov.json.id, slug: `expografic-${Math.random().toString(36).slice(2, 8)}`, name: "Expografic", tagline: "Impresos" });
    expect(site.status).toBe(201);
    siteId = site.json.id;

    const r = await merchant.call("POST", `/v1/sites/${siteId}/giro-request`, { giro: "Productos y servicios para las Artes Gráficas" });
    expect(r.status).toBe(201);
    expect(r.json.status).toBe("PENDIENTE");
    expect(r.json.giro_norm).toBe("productos y servicios para las artes graficas");

    // Reintento con el mismo giro: no duplica.
    const again = await merchant.call("POST", `/v1/sites/${siteId}/giro-request`, { giro: "productos y servicios para las artes graficas" });
    expect(again.json.reused).toBe(true);

    // La tienda ve su propia solicitud.
    const mine = await merchant.call("GET", `/v1/sites/${siteId}/giro-request`);
    expect(mine.json.status).toBe("PENDIENTE");

    // Un ajeno no ve ni registra (404, sin fuga).
    const other = await h.user("giro_ajeno");
    const sneaky = await other.call("POST", `/v1/sites/${siteId}/giro-request`, { giro: "otra cosa" });
    expect(sneaky.status).toBe(404);
  });

  test("el equipo revisa agrupado y decide una vez por giro", async () => {
    const user = await h.user("equipo_revision");
    expect((await user.call("GET", "/v1/giro-requests")).status).toBe(403);
    expect((await user.call("POST", "/v1/giro-requests/decision", { giro: "prueba" })).status).toBe(403);
    const reviewer = h.client(mintToken(h.db, user.id, ["giro:review"], null, "Equipo de clasificación").token);
    const listed = await reviewer.call("GET", "/v1/giro-requests?status=PENDIENTE");
    expect(listed.status).toBe(200);
    const grupo = listed.json.grupos.find((g: any) => g.giro_norm === "productos y servicios para las artes graficas");
    expect(grupo).toBeTruthy();
    expect(grupo.sites).toContain(siteId);

    // Un token de agente NO puede revisar (HUMAN_ONLY); la defensa vive en requireScope.

    const decision = await reviewer.call("POST", "/v1/giro-requests/decision", { giro: "Productos y servicios para las Artes Gráficas", category_id: "servicios", subcategory_id: "diseno" });
    expect(decision.status).toBe(201);
    expect(decision.json.resueltas).toBe(1);
  });

  test("decisión reutilizable: la consulta pública del resumen la encuentra", async () => {
    const pub = await h.anon.call("GET", `/v1/giro-resoluciones?giro=${encodeURIComponent("productos y servicios para las artes graficas")}`);
    expect(pub.status).toBe(200);
    expect(pub.json.category_id).toBe("servicios");
    expect(pub.json.subcategory_id).toBe("diseno");

    // Otro giro sin decisión: null honesto.
    const none = await h.anon.call("GET", `/v1/giro-resoluciones?giro=${encodeURIComponent("algo sin decision")}`);
    expect(none.json).toBeNull();

    // Un giro parecido NO reutiliza la decisión del otro (sin parecidos como confirmados).
    const parecido = await h.anon.call("GET", `/v1/giro-resoluciones?giro=${encodeURIComponent("artes graficas digitales")}`);
    expect(parecido.json).toBeNull();
  });

  test("el dueño consulta el estado final de su solicitud", async () => {
    // Re-crear contexto: el dueño original salió del scope del test anterior; verificamos
    // con una tienda nueva + mismo giro: la decisión previa se reutiliza (no se re-encola).
    const dueno = await h.user("giro_dueno2");
    const prov = await dueno.call("POST", "/v1/providers", { kind: "HUMAN", display_name: "Grafica Dos", capabilities: ["commerce"] });
    const site = await dueno.call("POST", "/v1/sites", { provider_id: prov.json.id, slug: `grafica-dos-${Math.random().toString(36).slice(2, 8)}`, name: "Gráfica Dos", tagline: "Impresos" });
    const r = await dueno.call("POST", `/v1/sites/${site.json.id}/giro-request`, { giro: "productos y servicios para las artes graficas" });
    expect(r.json.status).toBe("RESUELTA"); // decisión del equipo reutilizada
    const mine = await dueno.call("GET", `/v1/sites/${site.json.id}/giro-request`);
    expect(mine.json.category_id).toBe("servicios");
  });

  test("decisión con categoría inexistente se rechaza", async () => {
    const user = await h.user("equipo_revision2");
    const reviewer = h.client(mintToken(h.db, user.id, ["giro:review"], null, "Equipo de clasificación").token);
    const bad = await reviewer.call("POST", "/v1/giro-requests/decision", { giro: "giro sin pendientes xyz", category_id: "no-existe" });
    expect(bad.status).toBe(400);
  });
});
