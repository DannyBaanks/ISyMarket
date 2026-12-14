// DIAGNÓSTICO TEMPORAL (no es parte del cambio): arranca el mismo mundo que
// tests/product_photo_enhance_browser.test.ts, imprime los errores de consola
// de la página y hasta dónde llega el recorrido editor → Catálogo → ficha.
import { chromium } from "playwright-core";
import { CONSENT_VERSION } from "./src/web/avisos.js";
import { FixturePeyClient } from "./src/payments/fixture_pey";
import { harness } from "./tests/helpers";

const CHROME = process.env.CHROME || "C:/Program Files/Google/Chrome/Application/chrome.exe";

/** BMP 24 bits pequeño y distinto por etiqueta (para lotes). */
function bmpGen(tag: string): Buffer {
  const seed = [...tag].reduce((a, c) => a + c.charCodeAt(0), 100);
  const w = 60, h = 60, rowSize = Math.ceil((w * 3) / 4) * 4, size = 54 + rowSize * h;
  const buf = Buffer.alloc(size);
  buf.write("BM", 0, "latin1"); buf.writeUInt32LE(size, 2); buf.writeUInt32LE(54, 10);
  buf.writeUInt32LE(40, 14); buf.writeInt32LE(w, 18); buf.writeInt32LE(h, 22);
  buf.writeUInt16LE(1, 26); buf.writeUInt16LE(24, 28);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const o = 54 + y * rowSize + x * 3;
    const v = (seed + x + y * 2) % 256;
    buf[o] = v; buf[o + 1] = v; buf[o + 2] = v;
  }
  return buf;
}

const h = harness({
  mode: "fixture", client: new FixturePeyClient(), webhookSecret: "whsec_" + Buffer.from("isymarket-diag-secret").toString("base64"),
  accountOwnerHandle: "diagfoto", platformAuthorized: false, qrExpirationS: 900,
}, { webDir: `${import.meta.dir}/src/web` });
const merchant = await h.user("diagfoto");
const provider = await merchant.call("POST", "/v1/providers", { kind: "HUMAN", display_name: "Fotos" });
const site = await merchant.call("POST", "/v1/sites", { provider_id: provider.json.id, slug: "diagfoto-local", name: "Fotos" });
await merchant.call("POST", `/v1/sites/${site.json.id}/products`, { products: [{ sku: "FOTO", name: "Producto foto", price_cents: 1500 }] });
const server = Bun.serve({ hostname: "127.0.0.1", port: 0, fetch: h.app });
const browser = await chromium.launch({ executablePath: CHROME });
const page = await browser.newPage();
page.setDefaultTimeout(15_000);
page.on("console", (m) => console.log("[console." + m.type() + "]", m.text().slice(0, 600)));
page.on("pageerror", (e) => console.log("[pageerror]", String(e?.stack ?? e).slice(0, 1200)));
await page.addInitScript(({ token, id, current, consentVersion }: any) => {
  localStorage.setItem("ism.current", current);
  localStorage.setItem("ism.accounts", JSON.stringify({ [current]: { token, id } }));
  localStorage.setItem("ism.consent", JSON.stringify({ version: consentVersion, terms: true, cookies: { essential: true, analytics: false, media: false } }));
}, { token: merchant.token, id: merchant.id, current: "diagfoto", consentVersion: CONSENT_VERSION });

try {
  await page.goto(server.url.href);
  console.log("-- goto ok");
  await page.locator('nav.main button[data-view="business"]').click();
  console.log("-- business ok");
  await page.getByRole("button", { name: "Abrir editor" }).click();
  console.log("-- Abrir editor ok");
  await page.waitForTimeout(2500);
  const body1 = await page.textContent("body").catch(() => "sin body");
  console.log("## BODY TRAS ABRIR EDITOR:\n" + (body1 ?? "").replace(/\s+/g, " ").slice(0, 2000));
  const tabs = page.getByRole("tab");
  console.log("-- tabs visibles:", await tabs.allInnerTexts().catch((e) => "ERR " + e.message));
  await page.getByRole("tab", { name: /Catálogo/ }).click();
  console.log("-- Catálogo ok");
  const page1 = page;
  const abrirFicha = async () => {
    const edit = page1.getByRole("button", { name: /Editar Producto foto/ });
    if (await edit.count()) { await edit.first().click(); }
    else { await page1.getByRole("button", { name: "Foto con IA de Producto foto" }).click(); }
  };
  const abrirRoom = () => page1.getByRole("button", { name: "Editar foto" }).click();
  const contador = () => page1.locator(".pr-count").textContent().catch(() => "(ninguno)");
  const bmp = (tag: string) => ({ name: `p-${tag}.bmp`, mimeType: "image/bmp", buffer: bmpGen(tag) });

  // -- 1) Lote de 3 en un sólo change() --
  await abrirFicha();
  await abrirRoom();
  console.log("room título:", await page1.locator(".photo-room h2").textContent());
  console.log("botón subir (sin fotos):", await page1.locator(".photo-room .pr-upload").textContent());
  await page1.locator('input.photo-file[accept*="image/jpeg"]').setInputFiles([bmp("a"), bmp("b"), bmp("c")]);
  await page1.locator(".pr-count").waitFor();
  console.log("tras lote de 3 → contador:", await contador(), "| miniaturas:", await page1.locator(".pr-thumb").count(), "| botón subir:", await page1.locator(".photo-room .pr-upload").textContent());

  // -- 2) Portada: la foto 3 pasa a ser la 1 --
  await page1.getByRole("button", { name: "Portada", exact: true }).click();
  console.log("tras «Portada» → contador:", await contador());
  // -- 3) Quitar la activa: la galería no se vacía --
  await page1.getByRole("button", { name: /Quitar la foto actual/ }).click();
  console.log("tras «Quitar» → contador:", await contador(), "| miniaturas:", await page1.locator(".pr-thumb").count());

  // -- 4) Aplicar: sube sólo lo nuevo y cierra con toast --
  await page1.getByRole("button", { name: "Aplicar", exact: true }).click();
  await page1.getByText(/Fotos aplicadas/).waitFor();
  console.log("tras «Aplicar» → toast ok, room abierto:", await page1.locator("dialog.photo-room").count());
  console.log("barra de guardar:", await page1.locator(".savebar .count").textContent().catch(() => "(oculta)"));
  await page1.getByRole("button", { name: "Guardar catálogo" }).click();
  await page1.getByText("Catálogo guardado").waitFor();
  console.log("-- catálogo guardado");

  // -- 5) Persistencia: recargar y reabrir sin perder la galería --
  await page1.reload();
  await page1.locator('nav.main button[data-view="business"]').click();
  await page1.getByRole("button", { name: "Abrir editor" }).click();
  await page1.getByRole("tab", { name: /Catálogo/ }).click();
  await abrirFicha();
  await abrirRoom();
  await page1.locator(".pr-count").waitFor();
  console.log("tras recargar → contador:", await contador(), "| miniaturas:", await page1.locator(".pr-thumb").count());

  // -- 6) Cancelar conserva la galería guardada (descarta sólo el borrador) --
  await page1.locator('input.photo-file[accept*="image/jpeg"]').setInputFiles([bmp("d")]);
  await page1.locator(".pr-count").waitFor();
  console.log("subí 1 más → contador:", await contador());
  await page1.getByRole("button", { name: "Cancelar", exact: true }).click();
  await abrirRoom();
  await page1.locator(".pr-count").waitFor();
  console.log("tras Cancelar y reabrir → contador:", await contador());

  // -- 7) Tope: 12 de golpe sobre 2 existentes → sólo caben 8, nada se pierde --
  await page1.locator('input.photo-file[accept*="image/jpeg"]').setInputFiles([bmp("e1"), bmp("e2"), bmp("e3"), bmp("e4"), bmp("e5"), bmp("e6"), bmp("e7"), bmp("e8"), bmp("e9"), bmp("e10"), bmp("e11"), bmp("e12")]);
  await page1.getByText(/Sólo agregué 8 de 12/).waitFor();
  console.log("tras lote de 12 → contador:", await contador(), "| miniaturas:", await page1.locator(".pr-thumb").count());
  await page1.getByRole("button", { name: "Cancelar", exact: true }).click();
  console.log("-- FIN DEL RECORRIDO OK");

  // -- 8) CoDIA de ficha: sugerir, usar una a una, entrega --
  if (!(await page1.locator(".ce-edit .ce-codia").count())) await abrirFicha();
  await page1.getByText("Sugerencias para venderlo mejor").click();
  await page1.getByRole("button", { name: "Sugerir", exact: true }).click();
  await page1.locator(".ce-sugg").first().waitFor();
  const suggTexts = await page1.locator(".ce-sugg-t").allInnerTexts();
  console.log("sugerencias:", JSON.stringify(suggTexts));
  const nSugg = await page1.locator(".ce-sugg").count();
  const antes = await page1.locator(".ce-sugg-use").first().textContent();
  console.log("botones Usar:", nSugg, "| primer botón:", antes);
  // Entrega: marcar MEET a mano y ver que la barra de cambios reacciona
  const home = page1.locator(".ce-delivery .ce-check").first();
  console.log("entrega marcas antes:", await page1.locator(".ce-delivery input:checked").count());
  await page1.locator(".ce-delivery .ce-check").nth(1).click();
  console.log("entrega marcas después:", await page1.locator(".ce-delivery input:checked").count());
  console.log("barra de guardar:", (await page1.locator(".savebar:visible").textContent().catch(() => "(oculta)"))?.trim());
  // Usar la primera sugerencia si hay
  if (nSugg) {
    await page1.locator(".ce-sugg-use").first().click();
    const nombreTras = await page1.locator(".ce-grid .name").inputValue().catch(() => "?");
    const catTras = await page1.locator('input[aria-label="Categoría de Producto foto"]').inputValue().catch((e) => "ERR " + e.message.slice(0, 80));
    const entregas = await page1.locator(".ce-delivery input:checked").count();
    console.log("tras «Usar» → nombre:", nombreTras, "| categoría:", catTras, "| entrega marcadas:", entregas);
  }
  console.log("barra de guardar (visible):", (await page1.locator(".savebar:visible").textContent().catch(() => "(oculta)"))?.trim());
} catch (e) {
  console.log("## FALLO EN:", String((e as any)?.message ?? e).slice(0, 600));
  const body = await page.textContent("body").catch(() => "sin body");
  console.log("## BODY(500):", (body ?? "").slice(0, 500));
} finally {
  await browser.close();
  server.stop(true);
}
process.exit(0);
