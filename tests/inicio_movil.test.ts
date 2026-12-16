import { expect, test } from "bun:test";
import { chromium } from "playwright-core";
import { mobilePreview } from "../movil/mercado";
import { FixturePeyClient } from "../src/payments/fixture_pey";
import { harness } from "./helpers";

test("Inicio móvil muestra solo publicaciones y servicios, sin borradores, datos del operador ni dependencias de sesión", async () => {
  const h = harness({
    mode: "fixture", client: new FixturePeyClient(), webhookSecret: "whsec_" + Buffer.from("fixture-only-1234567890123456789").toString("base64"),
    accountOwnerHandle: null, platformAuthorized: false, qrExpirationS: 900,
  });
  try {
    const user = await h.user("painters");
    const provider = await user.call("POST", "/v1/providers", { kind: "HUMAN", display_name: "Taller Norte", capabilities: ["demo"] });
    const provider_id = provider.json.id;
    const site = await user.call("POST", "/v1/sites", {
      provider_id, slug: "taller-norte", name: "Papel y tinta", tagline: "Imprenta de barrio", about: "Taller local de impresión",
      theme: "clean-commerce", accent: "#e85d04", contact: { whatsapp: "5512345678", email: "demo@example.mx", address: "Calle 5 #12" },
    });
    expect(site.status).toBe(201);
    const base = "/v1/sites/" + site.json.id;
    const items = [
      { name: "Cuaderno", sku: "CUAD", category: "Papelería", price_cents: 4500 },
      { name: "Diseño gráfico", sku: "LOGO", category: "Imprenta", price_cents: 30000, kind: "SERVICE" },
    ];
    expect((await user.call("POST", base + "/products", { products: items })).status).toBe(201);
    const read = (method = "GET") => mobilePreview(h.db, new Request("http://localhost/directorio.json", { method }));
    expect(await read().json()).toEqual({ shops: [], services: [] });
    expect((await user.call("POST", base + "/publish", {})).status).toBe(201);
    expect((await user.call("POST", base + "/products", { products: [{ ...items[0], name: "Privado" }] })).status).toBe(201);
    expect((await user.call("POST", "/v1/services", {
      provider_id, title: "Fotografía", description: "Una sesión en estudio", price_cents: 50000, delivery_days: 2, requirements: "Información reservada",
    })).status).toBe(201);
    expect(read("POST").status).toBe(405);
    const response = read();
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    const body = await response.json() as { shops: unknown[]; services: unknown[] };
    expect(body.shops).toEqual([{ name: "Papel y tinta", tagline: "Imprenta de barrio", products: [{ name: "Cuaderno", price: 4500, category: "Papelería" }] }]);
    expect(body.services).toHaveLength(2);
    expect(body.services[0]).toMatchObject({ name: "Diseño gráfico", price: 30000, provider: "Papel y tinta" });
    expect(body.services[1]).toMatchObject({ name: "Fotografía", price: 50000, provider: "Taller Norte", days: 2 });
    expect(JSON.stringify(body)).not.toMatch(/Privado|example.mx|5512345678|reservada|provider_id|token|sku/);
    const server = Bun.serve({ hostname: "127.0.0.1", port: 0, fetch: req => mobilePreview(h.db, req) });
    try {
      const browser = await chromium.launch({ executablePath: process.env.CHROME || "/usr/bin/google-chrome" });
      try {
        const page = await browser.newPage({ viewport: { width: 360, height: 780 }, isMobile: true, hasTouch: true });
        page.setDefaultTimeout(5000);
        await page.goto(server.url.href, { waitUntil: "domcontentloaded" });
        await page.getByText("Papel y tinta", { exact: true }).first().waitFor();
        const input = page.getByRole("searchbox");
        await input.fill("cuaderno");
        await page.locator(".marketShop").click();
        expect(await page.locator("dialog").innerText()).toContain("$45.00");
        await page.getByText("Volver a explorar").click();
        expect(await input.inputValue()).toBe("cuaderno");
        await input.fill("fotografia");
        await page.locator(".marketService").click();
        expect(await page.locator("dialog").innerText()).toContain("Entrega en 2 días");
        await page.getByText("Volver a explorar").click();
        await input.fill("Privado");
        await page.getByText("Ver todo", { exact: true }).click();
        expect(await page.locator(".marketService").count()).toBe(2);
        expect(await page.locator(".balance").count()).toBe(0);
        expect(await page.evaluate(() => localStorage.length)).toBe(0);
      } finally { await browser.close(); }
    } finally { server.stop(true); }
  } finally { h.db.close(); }
}, 20000);
