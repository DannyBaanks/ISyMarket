// bun --no-env-file scripts/ui_cafe_canela.ts [new screenshot directory]
import { strict as assert } from "node:assert";
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { chromium } from "playwright-core";
import { harness } from "../tests/helpers";
import { acceptFirstVisitNotice } from "./ui_accept_notice";

const out = process.argv[2];
if (out) mkdirSync(out);
const h = harness(undefined, { webDir: join(import.meta.dir, "../src/web") });
const server = Bun.serve({ hostname: "127.0.0.1", port: 0, fetch: req => h.app(req) });
const browser = await chromium.launch({ executablePath: process.env.CHROME || "/usr/bin/google-chrome",
  args: ["--enable-unsafe-swiftshader"] });
try {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, hasTouch: true,
    deviceScaleFactor: 2, isMobile: true, reducedMotion: "reduce" });
  page.setDefaultTimeout(12000);
  const models: string[] = [], errors: string[] = [];
  page.on("pageerror", error => errors.push(error.message));
  page.on("request", req => {
    const path = new URL(req.url()).pathname;
    if (path.endsWith(".glb")) models.push(path);
  });
  const gallery = page.locator(".im-exhibit");
  const button = (name: string) => gallery.getByRole("button", { name, exact: true });
  const title = gallery.locator(".cafe-caption strong");
  const canvas = gallery.locator("canvas");
  await page.goto(server.url.href);
  await acceptFirstVisitNotice(page);
  await button("Ver catálogo 3D").waitFor();
  assert.equal(models.length, 0);
  await button("Ver catálogo 3D").tap();
  await title.waitFor();
  assert.deepEqual(models.sort(), ["/modelos/cafe-de-olla.glb", "/modelos/concha.glb", "/modelos/vinilo.glb"]);
  assert.equal(await title.textContent(), "Concha · 24.00 MXN");
  if (out) await gallery.screenshot({ path: join(out, "movil.png") });
  for (const name of ["Disco de vinilo · 45.00 MXN", "Café de olla · 38.00 MXN", "Concha · 24.00 MXN"]) {
    await button("Producto siguiente").tap();
    await title.getByText(name, { exact: true }).waitFor();
  }
  await button("Producto anterior").press("Enter");
  await title.getByText("Café de olla · 38.00 MXN", { exact: true }).waitFor();
  await page.setViewportSize({ width: 320, height: 690 });
  assert(await gallery.evaluate(el => el.scrollWidth <= el.clientWidth));
  await button("Flores").tap();
  await gallery.locator(".vitrina.ready").waitFor();
  assert.equal(await title.count(), 0);
  assert.equal(models.length, 3);
  await button("Ver ilustración").tap();
  await page.setViewportSize({ width: 1360, height: 900 });
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await button("Cafetería").click();
  await button("Ver catálogo 3D").click();
  await title.waitFor();
  await gallery.evaluate(el => el.scrollIntoView({ block: "center", behavior: "instant" }));
  if (out) await gallery.screenshot({ path: join(out, "escritorio.png") });
  const box = (await canvas.boundingBox())!;
  const drag = (x: number) => page.mouse.move(box.x + box.width * x, box.y + box.height / 2);
  await drag(.75);
  await page.mouse.down();
  await drag(.25);
  await page.mouse.up();
  await title.getByText("Disco de vinilo · 45.00 MXN", { exact: true }).waitFor();
  await button("Ver ilustración").click();
  await page.route("**/modelos/vinilo.glb", route => route.fulfill({ status: 404 }));
  await button("Ver catálogo 3D").click();
  await gallery.locator(".vitrina.ready").waitFor();
  await page.waitForLoadState("networkidle");
  assert.equal(models.length, 9);
  assert.equal(await title.count(), 0);
  assert.equal(await gallery.locator(".flat .tag").count(), 3);
  assert.deepEqual(errors, []);
  console.log("OK Café Canela, carga diferida, móvil, teclado, arrastre, cambio de tienda y respaldo sin vinilo");
} finally {
  await browser.close();
  server.stop(true);
  h.db.close();
}
