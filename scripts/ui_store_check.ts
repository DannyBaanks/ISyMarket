// Drives a published store in Chrome (playwright-core + system Chrome) through the FIXTURE flow:
//   /s/<slug>/ (materialized by the vendored webbench, in the real bwrap sandbox)
//   -> click a buy link -> /tienda/<slug> -> order -> /pedido/<id> -> QR CoDi -> fixture pays -> PAID.
// Also checks that the site's scripts run in an opaque origin (no access to ISyMarket storage).
// Setup (merchant, site, products, publish) goes through the API; the buyer only clicks.
//   bun run scripts/ui_store_check.ts [outDir]
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { chromium } from "playwright-core";
import { acceptFirstVisitNotice } from "./ui_accept_notice";
import { openDb } from "../src/core/db";
import { createApp } from "../src/api/server";
import { FixturePeyClient } from "../src/payments/fixture_pey";
import { pinPaymentsMode, type PaymentsConfig } from "../src/payments/payments";

const out = process.argv[2] ?? join(import.meta.dir, "../evidence/phase4_ui");
mkdirSync(out, { recursive: true });
const payments: PaymentsConfig = { mode: "fixture", client: new FixturePeyClient(), webhookSecret: "whsec_" + Buffer.from("ui-store-secret-0123456789abc").toString("base64"), accountOwnerHandle: "lupe_tacos", platformAuthorized: false, qrExpirationS: 900 };
const db = openDb(":memory:");
pinPaymentsMode(db, "fixture");
const server = Bun.serve({ port: 0, hostname: "127.0.0.1", fetch: createApp(db, { devSignup: true, payments, webDir: join(import.meta.dir, "../src/web") }) });
const base = `http://127.0.0.1:${server.port}`;
const api = async (method: string, path: string, token?: string, body?: unknown) => {
  const r = await fetch(base + path, { method, headers: { "content-type": "application/json", ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: body ? JSON.stringify(body) : undefined });
  return { status: r.status, json: (await r.json()) as any };
};

const slug = "tacos-lupe";
const browser = await chromium.launch({ executablePath: process.env.CHROME ?? "/usr/bin/google-chrome", headless: true });
const errors: string[] = [];
const checks: Record<string, unknown> = {};
try {
  const lupe = (await api("POST", "/v1/users", undefined, { handle: "lupe_tacos" })).json;
  const prov = (await api("POST", "/v1/providers", lupe.token, { kind: "HUMAN", display_name: "Tacos Doña Lupe" })).json;
  const site = (await api("POST", "/v1/sites", lupe.token, {
    provider_id: prov.id, slug, name: "Tacos Doña Lupe <b>", tagline: "Pastor, suadero y campechanos", about: "Desde 1990 en la colonia.",
    theme: "clean-commerce", accent: "#e85d04", contact: { whatsapp: "5512345678", address: "Calle 5 #12" }, faq: [{ q: "¿Hacen envíos?", a: "Sí, en la colonia." }],
  })).json;
  await api("POST", `/v1/sites/${site.id}/products`, lupe.token, { products: [
    { sku: "PASTOR", name: "Taco al pastor", price_cents: 2500, category: "Tacos", description: "Con piña" },
    { sku: "AGUA", name: "Agua de horchata", price_cents: 3500, category: "Bebidas" },
  ] });
  const pub = await api("POST", `/v1/sites/${site.id}/publish`, lupe.token);
  checks.publish = { status: pub.status, build_sha256: pub.json.build_sha256 };
  if (pub.status !== 201) throw new Error("publish failed: " + JSON.stringify(pub.json));

  const page = await browser.newPage({ viewport: { width: 1100, height: 900 } });
  page.on("pageerror", (e) => errors.push(String(e)));
  page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
  page.on("response", (r) => r.status() >= 400 && errors.push(`${r.status()} ${new URL(r.url()).pathname}`));

  // 1. the materialized site
  const res = await page.goto(base + `/s/${slug}/`);
  checks.site_csp_sandbox = (res?.headers()["content-security-policy"] ?? "").startsWith("sandbox ");
  checks.site_title = await page.title();
  checks.site_opaque_origin = await page.evaluate(() => {
    try {
      localStorage.getItem("x");
      return false;
    } catch {
      return origin === "null";
    }
  });
  // sections reveal on scroll (IntersectionObserver): walk the page so the capture shows them
  for (let y = 0; y < (await page.evaluate(() => document.body.scrollHeight)); y += 400) {
    await page.evaluate((v) => scrollTo(0, v), y);
    await page.waitForTimeout(120);
  }
  await page.evaluate(() => scrollTo(0, 0));
  await page.waitForTimeout(800);
  checks.site_products_visible = await page.getByText("Taco al pastor").first().isVisible();
  await page.screenshot({ path: join(out, "1_site.png"), fullPage: true });
  const buy = page.locator(`a[href*="/tienda/${slug}"]`).first();
  checks.site_buy_links = await page.locator(`a[href*="/tienda/${slug}"]`).count();

  // 2. buy link (top navigation by user activation) -> store page
  await buy.click();
  await page.waitForURL(new RegExp(`/tienda/${slug}`));
  await acceptFirstVisitNotice(page);
  await page.getByText("Taco al pastor").waitFor();
  await page.getByRole("button", { name: "Agregar Taco al pastor" }).click();
  await page.getByRole("button", { name: "Agregar Taco al pastor" }).click();
  await page.getByRole("button", { name: "Agregar Agua de horchata" }).click();
  await page.screenshot({ path: join(out, "2_store.png"), fullPage: true });
  await page.getByRole("button", { name: "Pedir y pagar" }).click();
  await page.waitForURL(/\/pedido\//);
  const orderId = page.url().split("/pedido/")[1]!;

  // 3. pay with CoDi QR, fixture simulates the bank
  await page.getByRole("button", { name: /Pagar con CoDi/ }).click();
  await page.locator('img[alt^="Código QR CoDi"]').waitFor();
  await page.screenshot({ path: join(out, "3_qr.png"), fullPage: true });
  await page.getByRole("button", { name: "Simular pago (modo prueba)" }).click();
  await page.getByText("Pago simulado · modo prueba", { exact: true }).first().waitFor();
  await page.screenshot({ path: join(out, "4_paid.png"), fullPage: true });

  const orders = (await api("GET", `/v1/sites/${site.id}/orders`, lupe.token)).json;
  const o = (Array.isArray(orders) ? orders : orders.orders ?? []).find((x: any) => x.id === orderId);
  checks.order = { status: o?.status, total_cents: o?.total_cents };
  // the console/4xx list must be empty; the expected 404 of a favicon is not served by sites
  const ok = checks.site_csp_sandbox === true && checks.site_products_visible === true && checks.site_opaque_origin === true && (checks.site_buy_links as number) > 0 && o?.status === "PAID" && o?.total_cents === 8500 && errors.length === 0;
  const result = ok ? "PASS" : "FAIL";
  writeFileSync(join(out, "result.json"), JSON.stringify({ run: "phase4_store_ui_fixture", at: new Date().toISOString(), result, checks, console_errors: errors }, null, 2) + "\n");
  console.log(`${result} ${JSON.stringify(checks)} console_errors=${errors.length} -> ${out}`);
  if (!ok) process.exitCode = 1;
} finally {
  await browser.close();
  server.stop(true);
}
