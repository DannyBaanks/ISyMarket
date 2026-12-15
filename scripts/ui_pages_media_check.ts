// bun run scripts/ui_pages_media_check.ts [carpeta generada por scripts/build_pages.ts]
import { strict as assert } from "node:assert";
import { join } from "node:path";
import { chromium, type Page } from "playwright-core";
import { previewPages } from "./preview_pages";
import { acceptFirstVisitNotice } from "./ui_accept_notice";

const server = previewPages(process.argv[2] || "dist-pages");
const home = server.url.href;
const fixtures = join(import.meta.dir, "../tests/fixtures");
const browser = await chromium.launch({ executablePath: process.env.CHROME || "/usr/bin/google-chrome" });
try {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  const page = await context.newPage();
  const errors: string[] = [];
  context.on("page", tab => tab.on("pageerror", e => errors.push(e.message)));
  page.on("pageerror", e => errors.push(e.message));
  const button = (name: string) => page.getByRole("button", { name, exact: true });
  const openStore = async (tab: Page) => {
    await tab.goto(home);
    await tab.locator(".im-access").first().click();
    await tab.locator(".store-browse-kind").first().click();
    await tab.locator(".store-directory-link").first().click();
    await tab.locator(".prod").first().waitFor();
  };
  const checkMedia = async (tab: Page) => {
    await tab.locator(".prod img").first().scrollIntoViewIfNeeded();
    await tab.locator(".prod img").first().evaluate(img => (img as HTMLImageElement).decode());
    await tab.getByText("Ver video", { exact: true }).click();
    await tab.waitForFunction(() => (document.querySelector("video")?.videoWidth || 0) > 0);
    assert.ok(await tab.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  };
  await page.goto(home);
  await acceptFirstVisitNotice(page);
  const entry = page.locator("a.im-access.is-create");
  assert.equal(await entry.evaluate(a => (a as HTMLAnchorElement).href), home + "descubre.html");
  for (const path of ["descubre", "descubre/"]) {
    const res = await page.goto(home + path + "?origen=prueba");
    assert.equal(res?.status(), 200);
    assert.equal(page.url(), home + "descubre.html?origen=prueba");
    await page.locator("#dz-app .codia-core").first().waitFor({ timeout: 10000 });
  }
  await page.goto(home);
  // Preparar dos fichas con datos que el editor de imágenes no debe borrar.
  await page.evaluate(() => {
    const key = "ism.pages_demo.v1";
    const state = JSON.parse(localStorage.getItem(key)!);
    const products = state.sites[0].products;
    Object.assign(products[0], { condition: "USED", stock_qty: 5, shippable: false,
      variants: [{ label: "Tamaño", options: ["Normal", "Grande"] }] });
    products[1].kind = "SERVICE";
    localStorage.setItem(key, JSON.stringify(state));
  });
  await page.locator(".im-access").nth(1).click();
  await page.getByText("Abrir su panel y pedidos", { exact: true }).first().click();
  await page.locator(".dash-ops").waitFor();
  assert.equal(await page.getByRole("link", { name: "Perfil", exact: true }).count(), 1);
  assert.equal(await page.locator(".dash-fold").evaluate(x => (x as HTMLDetailsElement).open), false);
  await page.locator(".dash-ops").getByRole("button", { name: "Catálogo" }).click();
  const row = page.locator(".prow").first();
  await row.getByRole("button", { name: /Foto con IA/ }).click();
  await row.locator('input.photo-file[accept*="image/jpeg"]').setInputFiles(join(fixtures, "catalog_photo/whisk.png"));
  await row.getByText("Quitar fondo", { exact: true }).click();
  await row.getByText(/Fondo quitado/).waitFor();
  // Mantener la foto procesada y completar la galería con nueve imágenes distintas.
  const extras = await page.evaluate(() => Array.from({ length: 9 }, (_, n) => {
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 96;
    const ctx = canvas.getContext("2d")!;
    ctx.fillStyle = "hsl(" + n * 35 + ", 60%, 45%)";
    ctx.fillRect(0, 0, 96, 96);
    return canvas.toDataURL().split(",")[1]!;
  }));
  const photos = row.locator('input.photo-file[accept*="image/jpeg"]');
  await photos.setInputFiles(extras.map((base64, i) => ({
    name: "extra-" + i + ".png", mimeType: "image/png", buffer: Buffer.from(base64, "base64"),
  })));
  await row.locator(".pr-thumb").nth(9).waitFor();
  await photos.setInputFiles(join(fixtures, "catalog_photo/whisk.png"));
  await row.getByText(/Ya tienes las 10 fotos/).waitFor();
  assert.equal(await row.locator(".pr-thumb").count(), 10);
  await row.locator(".pr-thumb").nth(4).click();
  await button("Portada").click();
  await row.getByText("Aplicar", { exact: true }).click();
  await row.locator(".photo-room").waitFor({ state: "detached" });
  await row.locator(".pr-entry").click();
  await row.getByRole("button", { name: /Quitar la foto actual/ }).click();
  assert.equal(await row.locator(".pr-thumb").count(), 9);
  await button("Cancelar").click();
  await row.locator('img[src^="blob:"]').first().waitFor();
  await row.locator('input.photo-file[accept*="video"]').setInputFiles(join(fixtures, "sample-bbb-10s.webm"));
  await row.getByText("Quitar video", { exact: true }).waitFor();
  await row.locator(".ce-delivery input").first().check();
  await button("Guardar catálogo").tap();
  await page.getByText(/Catálogo guardado/).waitFor();
  const [product, service] = await page.evaluate(() =>
    JSON.parse(localStorage.getItem("ism.pages_demo.v1")!).sites[0].products);
  assert.equal(product.image_urls.length, 10);
  assert.equal(product.image_urls[0], product.image_url);
  assert.ok(product.delivery_options.includes("HOME"));
  assert.equal(service.kind, "SERVICE");
  assert.equal(product.stock_qty, 5);
  assert.equal(product.shippable, false);
  assert.equal(product.condition, "USED");
  assert.deepEqual(product.variants, [{ label: "Tamaño", options: ["Normal", "Grande"] }]);
  const popup = context.waitForEvent("page");
  await button("Generar vista previa").click();
  const preview = await popup;
  await preview.getByText(/Vista previa · Versión 2/).waitFor();
  await checkMedia(preview);
  assert.equal(await preview.getByRole("button", { name: "Pedir y pagar" }).count(), 0);
  const shopper = await context.newPage();
  await openStore(shopper);
  assert.equal(await shopper.locator(".prod video").count(), 0, "No se debe filtrar el borrador");
  await button("Publicar versión 2").first().click();
  await page.getByRole("dialog").getByRole("button", { name: "Publicar versión 2" }).click();
  await button("Publicar versión 2").first().waitFor({ state: "hidden" });
  await shopper.reload();
  await checkMedia(shopper);
  await shopper.locator(".prod-photo").first().click();
  const thumbs = shopper.locator("dialog.gallery .gallery-thumb");
  assert.equal(await thumbs.count(), 10);
  await thumbs.last().click();
  await shopper.locator("dialog.gallery img").evaluateAll(imgs => Promise.all(imgs.map(img => (img as HTMLImageElement).decode())));
  assert.equal(await shopper.locator(".gallery-count").innerText(), "10 de 10");
  assert.deepEqual(errors, []);
  console.log("OK · Mi negocio, CoDIA local, foto, WebM, borrador privado, publicación explícita y recarga de Comprar");
} finally {
  await browser.close();
  server.stop(true);
}
