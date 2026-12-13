import { expect, test } from "bun:test";
import { chromium } from "playwright-core";
import { CONSENT_VERSION } from "../src/web/avisos.js";
import { FixturePeyClient } from "../src/payments/fixture_pey";
import { harness } from "./helpers";

const CHROME = process.env.CHROME || (process.platform === "win32" ? "C:/Program Files/Google/Chrome/Application/chrome.exe" : "/usr/bin/google-chrome");

/*
 * E2E en Chromium de «Mejorar foto» y «Fondo blanco» (CoDIA del catálogo):
 * los pasos de canvas de product_photo_enhance.js no corren en Bun, así que
 * se ejercitan aquí de punta a punta con Chrome real y el app.js servido.
 *
 * La foto se genera en memoria (BMP 24 bits, sin fixtures binarios): gris 150
 * con un cuadro gris 90 al centro → el percentil bajo (90 > 16) y el alto
 * (150 < 236) fuerzan el plan de niveles CONSERVADOR, y el borde del cuadro
 * da nitidez real que afilar. El asistente CoDIA (/media/assist) se simula
 * interceptando la ruta: caído (503) para probar la mejora local honesta sin
 * red, y con máscara 320×320 válida para el fondo de estudio con sombra.
 *
 * Se afirma lo que el usuario VE (notas honestas exactas, Antes/Después,
 * barra de cambios) y lo que el servidor RECIBE (JPG opaco al aplicar el
 * fondo blanco, WebP no esperado aquí).
 */

/** BMP 24 bits (aceptado por la ficha: se detecta el formato real). */
function bmpGray(w: number, h: number, valueAt: (x: number, y: number) => number): Buffer {
  const rowSize = Math.ceil((w * 3) / 4) * 4;
  const pixels = rowSize * h;
  const buf = Buffer.alloc(54 + pixels);
  buf.write("BM", 0, "latin1");
  buf.writeUInt32LE(54 + pixels, 2);
  buf.writeUInt32LE(54, 10); // offset de píxeles
  buf.writeUInt32LE(40, 14); // BITMAPINFOHEADER
  buf.writeInt32LE(w, 18);
  buf.writeInt32LE(h, 22); // positivo: filas de abajo hacia arriba
  buf.writeUInt16LE(1, 26); // planos
  buf.writeUInt16LE(24, 28); // 24 bits
  buf.writeUInt32LE(0, 30); // BI_RGB
  buf.writeUInt32LE(pixels, 34);
  for (let y = 0; y < h; y++) {
    const sy = h - 1 - y; // fila sy de la imagen → fila y del archivo
    for (let x = 0; x < w; x++) {
      const o = 54 + y * rowSize + x * 3;
      const v = valueAt(x, sy);
      buf[o] = v; buf[o + 1] = v; buf[o + 2] = v; // BGR iguales: gris
    }
  }
  return buf;
}

/** Foto velada 400×300: fondo 150, cuadro central 90 (borde real que afilar). */
function fotoDePrueba(): Buffer {
  return bmpGray(400, 300, (x, y) => x >= 120 && x < 200 && y >= 90 && y < 180 ? 90 : 150);
}

/** Máscara 320×320 (contrato del servidor): cuadro central 64×64 marcado. */
function mascaraAsist(): { mask_base64: string; bounds: { x: number; y: number; w: number; h: number } } {
  const mask = Buffer.alloc(320 * 320); // cero = fondo por omisión
  for (let y = 128; y < 192; y++) for (let x = 128; x < 192; x++) mask[y * 320 + x] = 255;
  return { mask_base64: mask.toString("base64"), bounds: { x: 0.4, y: 0.4, w: 0.2, h: 0.2 } };
}

async function mundoFoto(handle: string) {
  const h = harness({
    mode: "fixture", client: new FixturePeyClient(), webhookSecret: "whsec_" + Buffer.from(`isymarket-test-secret-${handle}`).toString("base64"),
    accountOwnerHandle: handle, platformAuthorized: false, qrExpirationS: 900,
  }, { webDir: `${import.meta.dir}/../src/web` });
  const merchant = await h.user(handle);
  const provider = await merchant.call("POST", "/v1/providers", { kind: "HUMAN", display_name: "Fotos" });
  const site = await merchant.call("POST", "/v1/sites", { provider_id: provider.json.id, slug: `${handle}-local`, name: "Fotos" });
  await merchant.call("POST", `/v1/sites/${site.json.id}/products`, { products: [{ sku: "FOTO", name: "Producto foto", price_cents: 1500 }] });
  const server = Bun.serve({ hostname: "127.0.0.1", port: 0, fetch: h.app });
  const browser = await chromium.launch({ executablePath: CHROME });
  const page = await browser.newPage();
  page.setDefaultTimeout(10_000);
  await page.addInitScript(({ token, id, current, consentVersion }) => {
    localStorage.setItem("ism.current", current);
    localStorage.setItem("ism.accounts", JSON.stringify({ [current]: { token, id } }));
    localStorage.setItem("ism.consent", JSON.stringify({ version: consentVersion, terms: true, cookies: { essential: true, analytics: false, media: false } }));
  }, { token: merchant.token, id: merchant.id, current: handle, consentVersion: CONSENT_VERSION });
  await page.goto(server.url.href);
  await page.locator('nav.main button[data-view="business"]').click();
  await page.getByRole("button", { name: "Abrir editor" }).click();
  await page.getByRole("tab", { name: /Catálogo/ }).click();
  // La ficha de fotos vive en «Más detalles» de cada fila: abrirla primero.
  await page.getByRole("button", { name: "Más detalles de Producto foto" }).click();
  await page.locator('input.photo-file[accept*="image/jpeg"]').setInputFiles({ name: "producto.bmp", mimeType: "image/bmp", buffer: fotoDePrueba() });
  await page.getByRole("button", { name: "Mejorar foto" }).waitFor();
  return { h, server, browser, page };
}

test("«Mejorar foto»: mejora local honesta con el asistente caído, Antes/Después y guard contra dobles pasadas", async () => {
  const ctx = await mundoFoto("fotomejora");
  const { server, browser, page } = ctx;
  try {
    // El asistente está caído: la mejora es 100 % local y la nota lo dice.
    await page.route("**/media/assist", (route) => route.fulfill({ status: 503, json: { error: { message: "El asistente de fotos está ocupado" } } }));
    await page.getByRole("button", { name: "Mejorar foto" }).click();
    const nota = page.locator("p.meta", { hasText: "Foto mejorada" });
    await nota.waitFor();
    const texto = (await nota.textContent()) ?? "";
    expect(texto).toContain("luz y contraste corregidos");   // percentiles 90/150: plan conservador aplicado
    expect(texto).toContain("nitidez realzada de forma moderada"); // el borde del cuadro se afila
    expect(texto).toContain("no se inventa nada que no estuviera en ella"); // etiqueta honesta: nada de «IA generó»
    expect(texto).toContain("No pudimos pedir el encuadre al servidor: se aplicó la mejora local, sin reencuadre");

    // El original quedó guardado como «antes»: el toggle Antes/Después aparece.
    const antes = page.getByRole("button", { name: "Ver antes" });
    await antes.waitFor();
    await antes.click();
    await page.getByRole("button", { name: "Ver después" }).waitFor();

    // Segunda pasada: guard honesto, la foto no se re-afila (ruido acumulado).
    await page.getByRole("button", { name: "Mejorar foto" }).click();
    await page.locator("p.meta", { hasText: "ya está mejorada" }).waitFor();
  } finally {
    await browser.close();
    server.stop(true);
  }
}, 60_000);

test("«Fondo blanco»: sombra proyectada desde la máscara simulada y horneado JPG opaco al aplicar", async () => {
  const ctx = await mundoFoto("fotostudio");
  const { server, browser, page } = ctx;
  try {
    // Asistente real simulado: máscara 320×320 con sujeto en el centro (contrato del servidor).
    await page.route("**/media/assist", (route) => route.fulfill({ status: 200, json: mascaraAsist() }));
    await page.getByRole("button", { name: "Fondo blanco" }).click();
    const nota = page.locator("p.meta", { hasText: "Fondo blanco de estudio" });
    await nota.waitFor();
    const texto = (await nota.textContent()) ?? "";
    expect(texto).toContain("sombra suave proyectada desde el sujeto"); // hay transparencia que proyectar
    expect(texto).toContain("se hornea al aplicar (JPG)");

    // Aplicar: sube el horneado y la barra cuenta el cambio sin guardar.
    const subida = page.waitForResponse((r) =>
      new URL(r.url()).pathname.match(/\/v1\/sites\/[^/]+\/media$/) !== null && r.request().method() === "POST");
    await page.getByRole("button", { name: "Aplicar" }).click();
    const res = await subida;
    expect(res.ok()).toBe(true);
    const media = (await res.json()) as { url: string };
    const descarga = await fetch(new URL(media.url, server.url));
    expect(descarga.status).toBe(200);
    expect(descarga.headers.get("content-type") ?? "").toMatch(/image\/jpeg/); // opaco: JPG, sin transparencia
    await page.getByText(/Foto aplicada/).waitFor();
    await page.getByText("1 cambio sin guardar").waitFor();
  } finally {
    await browser.close();
    server.stop(true);
  }
}, 60_000);
