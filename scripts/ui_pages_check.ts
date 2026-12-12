// bun run scripts/build_pages.ts && bun run scripts/ui_pages_check.ts [dist-pages]
// Replay the static project site under its real subpath, with no Bun API or external requests.
import { strict as assert } from "node:assert";
import { join, resolve } from "node:path";
import { chromium } from "playwright-core";
import { acceptFirstVisitNotice } from "./ui_accept_notice";

const root = resolve(process.argv[2] || "dist-pages");
const prefix = "/ISyMarket/";
const files = new Set(new Bun.Glob("**/*").scanSync({ cwd: root, onlyFiles: true }));
assert(files.has("index.html") && files.has("pages_demo_shim.js"), "Build Pages before testing");
const server = Bun.serve({
  hostname: "127.0.0.1", port: 0,
  fetch(req) {
    const path = new URL(req.url).pathname;
    const rel = path.slice(prefix.length) + (path.endsWith("/") ? "index.html" : "");
    if (path.startsWith(prefix) && files.has(rel)) return new Response(Bun.file(join(root, rel)));
    return new Response(null, { status: 404 });
  },
});
const home = new URL(prefix, server.url).href;
const browser = await chromium.launch({ executablePath: process.env.CHROME || "/usr/bin/google-chrome" });
try {
  const ctx = await browser.newContext({ viewport: { width: 360, height: 780 }, reducedMotion: "reduce" });
  ctx.setDefaultTimeout(12000);
  const errors: string[] = [];
  ctx.on("page", p => p.on("pageerror", e => errors.push(e.message)));
  ctx.on("response", res => { if (res.status() >= 400) errors.push(res.status() + " " + new URL(res.url()).pathname); });
  await ctx.route("**/*", route => {
    const url = new URL(route.request().url());
    if (url.origin === server.url.origin) return route.continue();
    errors.push("External request " + url.origin);
    return route.abort();
  });
  const page = await ctx.newPage();
  await page.goto(home);
  await page.locator(".consent-kicker", { hasText: "Modo prueba" }).waitFor();
  await page.getByRole("button", { name: "Aviso de privacidad", exact: true }).click();
  await page.locator(".consent-doc").getByText("En corto", { exact: true }).waitFor();
  await page.locator(".consent-doc-back").click();
  await acceptFirstVisitNotice(page);
  await page.locator("a.im-access.is-create").click();
  await page.waitForURL(home + "descubre.html");
  console.log("OK home, consent and CoDIA entry");

  // A current draft must win over v1 without shifting the question index.
  await page.evaluate(() => {
    localStorage.setItem("ism.descubre.progress.v1", JSON.stringify({ qIndex: 1, answers: { what: "Viejo" } }));
    localStorage.setItem("ism.descubre.progress.v2", JSON.stringify({ qIndex: 3, answers: { what: "Pan dulce" } }));
  });
  await page.reload();
  const cp = page.getByPlaceholder(/Cinco dígitos/);
  await cp.fill("06000");
  await cp.press("Enter");
  await page.getByLabel("Estado", { exact: true }).selectOption({ index: 1 });
  assert(await page.getByLabel("Municipio o alcaldía").isEnabled());
  console.log("OK v2 draft and municipality fallback");

  await page.evaluate(() => localStorage.setItem("ism.descubre.progress.v2", JSON.stringify({
    qIndex: 6, answers: { what: "Pan dulce", name: "Pan del Barrio", goals: ["vender"], payments: ["efectivo"] },
  })));
  await page.reload();
  await page.locator("#dz-email").fill("tienda@example.test");
  await page.locator("#dz-phone").fill("5500000000");
  await page.locator("#dz-create").click();
  await page.locator("#dz-publish").click();
  assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem("ism.studio.v1")!).account.name), "Pan del Barrio");
  const link = page.getByRole("link", { name: "Ver mi tienda", exact: true });
  const [shop] = await Promise.all([page.waitForEvent("popup"), link.click()]);
  await shop.locator("#site-link", { hasText: "Pan del Barrio" }).waitFor();
  assert(shop.url().startsWith(home + "tienda.html?slug=pan-del-barrio"));
  assert.equal(await shop.locator("#back-link").evaluate(a => (a as HTMLAnchorElement).href), home);
  await shop.close();
  await page.getByRole("link", { name: "Editar tienda" }).click();
  await page.locator("#edit-publish-btn").waitFor();
  assert(page.url().startsWith(home + "facil.html?site="));
  console.log("OK create, publish, reopen and edit a browser-only store");

  await page.goto(home + "tienda.html?slug=tacos-lupe");
  await page.getByRole("button", { name: "Agregar Taco al pastor" }).click();
  await page.getByRole("button", { name: "Pedir y pagar" }).click();
  await page.waitForURL(/tienda\.html\?order=/);
  const orderUrl = page.url();
  await page.getByRole("button", { name: /Pagar con CoDi/ }).click();
  await page.locator('img[alt^="Código QR CoDi"]').waitFor();
  await page.locator("#back-link").click();
  await page.getByRole("link", { name: /Volver al pedido/ }).click();
  await page.waitForURL(orderUrl);
  await page.getByRole("button", { name: "Simular pago (modo prueba)" }).click();
  await page.getByText("Pago simulado · modo prueba", { exact: true }).first().waitFor();
  for (const ext of ["PNG", "JSON"]) {
    const [download] = await Promise.all([
      page.waitForEvent("download"),
      page.getByRole("button", { name: new RegExp(ext) }).click(),
    ]);
    assert(download.suggestedFilename().endsWith("." + ext.toLowerCase()));
    assert.equal(await download.failure(), null);
  }
  assert.deepEqual(errors, []);
  console.log("OK order, return, simulated CoDi and both receipt formats");
} finally {
  await browser.close();
  server.stop(true);
}
