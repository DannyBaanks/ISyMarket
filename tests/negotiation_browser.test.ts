import { expect, test } from "bun:test";
import { chromium } from "playwright-core";
import { CONSENT_VERSION } from "../src/web/avisos.js";
import { FixturePeyClient } from "../src/payments/fixture_pey";
import { harness } from "./helpers";

for (const tracked of [false, true]) test(`el comprador recibe y acepta una propuesta en la pestaña abierta antes de pedir QR (${tracked ? "existencias" : "negociación"})`, async () => {
  const h = harness({
    mode: "fixture", client: new FixturePeyClient(), webhookSecret: "whsec_" + Buffer.from("isymarket-test-secret-acuerdo").toString("base64"),
    accountOwnerHandle: "tostadas", platformAuthorized: false, qrExpirationS: 900,
  }, { webDir: `${import.meta.dir}/../src/web` });
  const merchant = await h.user("tostadas");
  const provider = await merchant.call("POST", "/v1/providers", { kind: "HUMAN", display_name: "Tostadas" });
  const site = await merchant.call("POST", "/v1/sites", { provider_id: provider.json.id, slug: "tostadas-local", name: "Tostadas" });
  const base = `/v1/sites/${site.json.id}`;
  if (tracked) {
    await merchant.call("POST", base + "/offers", { sku: "TOSTADA", name: "Tostada", price_cents: 1500, track_inventory: true, stock_qty: 1 });
  } else await merchant.call("POST", base + "/products", { products: [{ sku: "TOSTADA", name: "Tostada", price_cents: 1500 }] });
  await merchant.call("POST", base + "/publish", {});
  if (!tracked) await merchant.call("POST", base + "/negotiation", { negotiation_required: true });
  const server = Bun.serve({ hostname: "127.0.0.1", port: 0, fetch: h.app });
  const browser = await chromium.launch({ executablePath: process.env.CHROME || (process.platform === "win32" ? "C:/Program Files/Google/Chrome/Application/chrome.exe" : "/usr/bin/google-chrome") });
  try {
    const page = await browser.newPage();
    // Windows: el arranque frío de Chrome puede comer buena parte del primer goto.
    page.setDefaultTimeout(process.platform === "win32" ? 30_000 : 10_000);
    // La tienda de demostration también muestra la capa de primera visita: pre-aceptarla aquí.
    await page.addInitScript(({ consentVersion }) => {
      localStorage.setItem("ism.consent", JSON.stringify({ version: consentVersion, terms: true, cookies: { essential: true, analytics: false, media: false } }));
    }, { consentVersion: CONSENT_VERSION });
    await page.goto(new URL("/tienda/tostadas-local", server.url).href);
    await page.getByRole("button", { name: "Agregar Tostada" }).click();
    await page.getByRole("radio", { name: /Sí, para el chesco/ }).check();
    await page.getByRole("textbox", { name: "Cantidad para el chesco en pesos" }).fill("2.50");
    expect(await page.locator(".cart-summary strong").textContent()).toBe("17.50 MXN");
    await page.getByRole("button", { name: "Pedir y pagar" }).click();
    await page.waitForURL(/\/pedido\/[^/]+$/);
    const orderId = new URL(page.url()).pathname.split("/").pop()!;
    await page.getByText("Pide. Acuerda. Paga. Recoge.").waitFor();
    const pay = page.getByRole("button", { name: /Pagar con CoDi/ });
    expect(await pay.count()).toBe(0);
    const inbox = await merchant.call("GET", base + "/orders");
    expect(inbox.json[0].stock_approval_required).toBe(tracked ? 1 : 0);
    await merchant.call("POST", `/v1/orders/${orderId}/propose-time`, { prep_minutes: 20 });
    await page.getByRole("button", { name: /Sí, me espero 20 minutos/ }).click();
    await pay.click();
    await page.locator("img.qr").waitFor();
    const result = await merchant.call("GET", "/v1/orders/" + orderId);
    expect(result.json.negotiation.status).toBe("ACCEPTED");
    expect(result.json.payment.amount_cents).toBe(1750);
  } finally {
    await browser.close();
    server.stop(true);
    h.db.close();
  }
}, 120_000);
