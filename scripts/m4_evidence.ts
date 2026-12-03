// M4 Evidence Capture: real Chrome screenshots (desktop, mobile, no-WebGL fallback) of the
// Catalog / Operational Ledger / Licensed Assets tabs in a fresh evidence directory.
// Never overwrites historical evidence folders.
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { chromium } from "playwright-core";
import { openDb } from "../src/core/db";
import { createApp } from "../src/api/server";
import { FixturePeyClient } from "../src/payments/fixture_pey";
import type { PaymentsConfig } from "../src/payments/payments";

const outDir = process.argv[2] || join(import.meta.dir, "..", "evidence", "m4_catalog_accounting_assets");
mkdirSync(outDir, { recursive: true });

const db = openDb(":memory:");
const pey = new FixturePeyClient();
const payments: PaymentsConfig = {
  mode: "fixture",
  client: pey,
  webhookSecret: "m4-evidence-secret",
  accountOwnerHandle: "danny",
  platformAuthorized: false,
  qrExpirationS: 600,
};
const app = createApp(db, {
  devSignup: true,
  webDir: join(import.meta.dir, "..", "src", "web"),
  payments,
});

const server = Bun.serve({ port: 0, hostname: "127.0.0.1", fetch: app });
const base = `http://127.0.0.1:${server.port}`;

async function api(method: string, path: string, token?: string, body?: unknown) {
  const res = await fetch(base + path, {
    method,
    headers: {
      "content-type": "application/json",
      ...(token ? { authorization: `Bearer ${token}` } : {}),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const json = await res.json();
  if (!res.ok) throw new Error(`${method} ${path} -> ${res.status}: ${JSON.stringify(json)}`);
  return json as any;
}

const errors: string[] = [];
try {
  // Seed realistic M1-M3 state: merchant -> site -> CSV import -> licensed asset -> publish -> paid + open order
  const u = await api("POST", "/v1/users", undefined, { handle: "danny" });
  const prov = await api("POST", "/v1/providers", u.token, { kind: "HUMAN", display_name: "Abarrotes La Esquina" });
  const site = await api("POST", "/v1/sites", u.token, {
    provider_id: prov.id,
    slug: "abarrotes-esquina",
    name: "Abarrotes La Esquina",
    tagline: "Bebidas frías y antojitos del barrio",
  });
  const csv = [
    "sku,name,price,cost,gtin,stock_qty,category",
    "PEPSI600,Pepsi Original 600 ml,18.00,12.00,7501031311309,24,Bebidas",
    "TACO-ART,Taco al pastor artesanal,25.00,,,15,Comida",
  ].join("\n");
  await api("POST", `/v1/sites/${site.id}/catalog/import/commit`, u.token, { csv, idempotency_key: "m4-seed-1" });
  await api("POST", `/v1/sites/${site.id}/publish`, u.token, {});

  // Order 1 (PEPSI600 x2 = $36.00) -> paid via fixture (simulated cash)
  const o1 = await api("POST", "/v1/public/stores/abarrotes-esquina/orders", undefined, { items: [{ sku: "PEPSI600", qty: 2 }] });
  await fetch(`${base}/v1/orders/${o1.order.id}/pay`, {
    method: "POST",
    headers: { "content-type": "application/json", "x-order-token": o1.order_token },
    body: JSON.stringify({ method: "QR" }),
  });
  await api("POST", `/v1/dev/fixture/orders/${o1.order.id}/pay`, u.token, {});

  // Order 2 (TACO-ART x1 = $25.00, unknown cost) -> OPEN receivable
  await api("POST", "/v1/public/stores/abarrotes-esquina/orders", undefined, { items: [{ sku: "TACO-ART", qty: 1 }] });

  const runCapture = async (label: string, viewport: { width: number; height: number }, disableWebgl: boolean) => {
    const browser = await chromium.launch({
      executablePath: "/usr/bin/google-chrome",
      headless: true,
      args: disableWebgl ? ["--disable-webgl", "--disable-webgl2", "--use-gl=disabled"] : [],
    });
    const ctx = await browser.newContext({ viewport });
    const page = await ctx.newPage();
    page.on("pageerror", (e) => errors.push(`${label} pageerror: ${e}`));
    page.on("console", (m) => {
      if (m.type() === "error") errors.push(`${label} console.error: ${m.text()}`);
    });
    await page.addInitScript(
      ({ handle, token, id }) => {
        localStorage.setItem("ism.accounts", JSON.stringify({ [handle]: { token, id } }));
        localStorage.setItem("ism.current", handle);
      },
      { handle: u.user.handle, token: u.token, id: u.user.id },
    );
    await page.goto(base + "/", { waitUntil: "networkidle" });
    await page.locator("nav.main").getByRole("button", { name: "Mi negocio" }).click();
    await page.locator(".site-card").first().click();
    await page.getByRole("heading", { name: "Abarrotes La Esquina" }).waitFor();
    await page.waitForTimeout(400);

    const vitMode = await page.locator(".vitrina").getAttribute("data-mode");
    if (disableWebgl) {
      await page.screenshot({ path: join(outDir, `${label}.png`), fullPage: true });
    } else {
      await page.getByRole("tab", { name: "Libro y derechos" }).click();
      await page.getByText("Conciliación OK").waitFor();
      await page.getByLabel("Nombre del producto a buscar").fill("Pepsi Original 600 ml");
      await page.getByLabel("GTIN opcional").fill("7501031311309");
      await page.getByRole("button", { name: "Buscar candidatos con derechos" }).click();
      await page.getByText("Derechos: ALLOWED").first().waitFor();
      await page.waitForTimeout(250);
      await page.screenshot({ path: join(outDir, `${label}.png`), fullPage: true });
    }
    await browser.close();
    return vitMode;
  };

  const desktopMode = await runCapture("desktop_ledger", { width: 1280, height: 1400 }, false);
  const mobileMode = await runCapture("mobile_ledger", { width: 390, height: 844 }, false);
  const noWebglMode = await runCapture("desktop_nowebgl", { width: 1280, height: 1400 }, true);

  const summary = {
    verdict: errors.length === 0 ? "PASS" : "FAIL",
    vitrina_modes: { desktop: desktopMode, mobile: mobileMode, no_webgl: noWebglMode },
    shots: ["desktop_ledger.png", "mobile_ledger.png", "desktop_nowebgl.png"],
    console_errors: errors,
  };
  writeFileSync(join(outDir, "result.json"), JSON.stringify(summary, null, 2) + "\n");
  console.log(JSON.stringify(summary));
  if (errors.length > 0) process.exit(1);
} finally {
  server.stop(true);
}
