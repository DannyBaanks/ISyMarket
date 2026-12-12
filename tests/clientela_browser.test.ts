import { expect, test } from "bun:test";
import { chromium } from "playwright-core";
import { CONSENT_VERSION } from "../src/web/avisos.js";
import { FixturePeyClient } from "../src/payments/fixture_pey";
import { harness } from "./helpers";

test("Caja conserva el ticket al fallar y Mi clientela renueva y confirma el abono elegido", async () => {
  const h = harness({
    mode: "fixture", client: new FixturePeyClient(), webhookSecret: "whsec_" + Buffer.from("isymarket-test-secret-clientela").toString("base64"),
    accountOwnerHandle: "panaderia", platformAuthorized: false, qrExpirationS: 900,
  }, { webDir: `${import.meta.dir}/../src/web` });
  const merchant = await h.user("panaderia");
  const provider = await merchant.call("POST", "/v1/providers", { kind: "HUMAN", display_name: "Panadería" });
  const site = await merchant.call("POST", "/v1/sites", { provider_id: provider.json.id, slug: "panaderia-local", name: "Panadería" });
  const base = `/v1/sites/${site.json.id}`;
  await merchant.call("POST", base + "/products", { products: [{ sku: "PAN", name: "Pan", price_cents: 2500 }] });
  const customer = await merchant.call("POST", base + "/customers", { display_name: "Lupe" });
  const debt = await merchant.call("POST", base + "/pos-orders", { customer_id: customer.json.id, amount_cents: 30000 });
  const server = Bun.serve({ hostname: "127.0.0.1", port: 0, fetch: h.app });
  const browser = await chromium.launch({ executablePath: process.env.CHROME || "/usr/bin/google-chrome" });
  try {
    const page = await browser.newPage();
    page.setDefaultTimeout(7000);
    await page.addInitScript(({ token, id, consentVersion }) => {
      localStorage.setItem("ism.current", "panaderia");
      localStorage.setItem("ism.accounts", JSON.stringify({ panaderia: { token, id } }));
      // La capa de primera visita comparte el mismo contrato que la portada: pre-aceptada aquí.
      localStorage.setItem("ism.consent", JSON.stringify({ version: consentVersion, terms: true, cookies: { essential: true, analytics: false, media: false } }));
    }, { token: merchant.token, id: merchant.id, consentVersion: CONSENT_VERSION });
    await page.goto(server.url.href);
    await page.locator('nav button[data-view="business"]').click();
    await page.getByRole("button", { name: "Abrir editor" }).click();
    await page.getByRole("tab", { name: /Caja y pedidos/ }).click();
    await page.getByRole("button", { name: "Agregar Pan al ticket" }).click();
    const charge = page.getByRole("button", { name: "Cobrar con QR CoDi" });
    await page.route("**/pos-orders", route => route.fulfill({ status: 503, json: { error: { message: "Fallo temporal" } } }), { times: 1 });
    await charge.click();
    await page.getByText("Fallo temporal", { exact: true }).waitFor();
    await charge.click();
    await page.locator("img.qr").waitFor();
    expect(h.db.query("SELECT COUNT(*) AS n FROM orders WHERE total_cents = 2500").get()).toEqual({ n: 1 });

    await page.getByRole("tab", { name: "Mi clientela" }).click();
    await page.getByRole("button", { name: /Lupe/ }).click();
    // La fecha de cada anotación es un <time>, no el texto «[object HTMLTimeElement]».
    await page.locator(".cl-fiado-main .meta time").first().waitFor();
    expect(await page.locator("#view").innerText()).not.toContain("[object");
    await page.getByRole("button", { name: "Cobrar", exact: true }).click();
    await page.getByRole("spinbutton").fill("50");
    await page.getByRole("button", { name: "Cobrar", exact: true }).click();
    const panel = page.locator(".cl-charge");
    await panel.locator("img.qr").waitFor();
    h.db.query("UPDATE order_payments SET expires_at='2000-01-01T00:00:00Z' WHERE order_id=?").run(debt.json.order.id);
    await panel.getByText("Consultar a pey").click();
    await panel.getByText("Generar código nuevo").click();
    await panel.locator("img.qr").waitFor();
    expect(h.db.query("SELECT amount_cents FROM order_payments WHERE order_id=?").all(debt.json.order.id))
      .toEqual([{ amount_cents: 5000 }, { amount_cents: 5000 }]);
    await panel.getByText("Simular pago (modo prueba)").click();
    await panel.getByText(/Abono de .*50.*confirmado.*250/).waitFor();
    await panel.getByText("Volver a la libreta").click();
    await page.getByRole("button", { name: "Pedir abono" }).click();
    expect(await page.getByRole("spinbutton").inputValue()).toBe("250.00");
  } finally {
    await browser.close();
    server.stop(true);
    h.db.close();
  }
}, 30_000);
