import { expect, test } from "bun:test";
import { runInNewContext } from "node:vm";
import { chromium } from "playwright-core";
import { PAYMENTS_OFF } from "../src/payments/payments";
import { harness } from "./helpers";

const webDir = `${import.meta.dir}/../src/web`;
const chrome = process.env.CHROME || (process.platform === "win32" ? "C:/Program Files/Google/Chrome/Application/chrome.exe" : "/usr/bin/google-chrome");

test("first visit shows the server's payment mode on direct and home entry", async () => {
  const browser = await chromium.launch({ executablePath: chrome });
  try {
    for (const [mode, path, notice] of [
      ["live", "/tienda/ejemplo", "Cobros reales"],
      ["off", "/descubre", "Cobros desactivados"],
      ["fixture", "/", "Modo prueba"],
    ] as const) {
      const h = harness({ ...PAYMENTS_OFF, mode }, { webDir });
      const server = Bun.serve({ hostname: "127.0.0.1", port: 0, fetch: h.app });
      const page = await browser.newPage();
      try {
        await page.goto(new URL(path, server.url).href);
        await page.locator(".consent-kicker").filter({ hasText: notice }).waitFor({ timeout: 3000 });
        if (mode === "live") {
          expect(await page.locator(".consent-lead").innerText()).toContain("puede mover dinero");
        }
      } finally {
        await page.close();
        server.stop(true);
        h.db.close();
      }
    }
  } finally {
    await browser.close();
  }
}, 20_000);

test("the beta exposes only configured player origins and waits for media consent", async () => {
  const embed = "https://www.youtube.com/embed/abcdefghijk";
  const canonical = "https://www.youtube-nocookie.com/embed/abcdefghijk";
  const h = harness(undefined, { webDir, videoUrl: embed, videoEmbed: true });
  const server = Bun.serve({ hostname: "127.0.0.1", port: 0, fetch: h.app });
  const browser = await chromium.launch({ executablePath: chrome });
  try {
    const page = await browser.newPage();
    let requests = 0;
    await page.route("https://www.youtube-nocookie.com/**", async route => {
      requests++;
      await route.fulfill({ contentType: "text/html", body: "Reproductor de prueba" });
    });
    const response = await page.goto(server.url.href);
    expect(response?.headers()["content-security-policy"]).toContain("frame-src 'self' https://www.youtube-nocookie.com;");
    await page.getByRole("button", { name: "Aceptar y continuar" }).click();
    await page.getByRole("button", { name: "Ver cómo funciona" }).click();
    expect(requests).toBe(0);
    await page.getByRole("dialog").getByRole("checkbox", { name: /Opcionales: video/ }).check();
    await page.getByRole("button", { name: "Guardar preferencias" }).click();
    await page.getByRole("button", { name: "Ver cómo funciona" }).click();
    await page.frameLocator("#video-modal iframe").getByText("Reproductor de prueba").waitFor();
    expect(requests).toBe(1);
    expect(await page.locator("#video-modal iframe").getAttribute("src")).toBe(canonical);
  } finally {
    await browser.close();
    server.stop(true);
    h.db.close();
  }
}, 20_000);

test("an unsupported embedded player is omitted from config and the framing policy", async () => {
  const h = harness(undefined, { webDir, videoUrl: "https://media.example/video/123", videoEmbed: true });
  try {
    const config = await h.app(new Request("http://localhost/v1/config"));
    expect(await config.json()).toMatchObject({ video_url: null, video_embed: false });
    const response = await h.app(new Request("http://localhost/"));
    expect(response.headers.get("content-security-policy")).toContain("frame-src 'self';");
  } finally {
    h.db.close();
  }
});

async function pagesClient() {
  const state = new Map<string, string>();
  const location = new URL("https://example.test/ISyMarket/");
  const window = { fetch: async (_url: string, _init?: RequestInit) => new Response(null, { status: 404 }) };
  const script = await Bun.file(`${import.meta.dir}/../scripts/pages_demo_shim.js`).text();
  runInNewContext(script, {
    window, location, document: { baseURI: location.href }, URL, Headers, Response, btoa,
    localStorage: { getItem: state.get.bind(state), setItem: state.set.bind(state) },
  });
  return window;
}

test("Pages explicitly signals browser-only storage and an unavailable postal catalog", async () => {
  const page = await pagesClient();
  expect(await (await page.fetch("/v1/config")).json()).toMatchObject({
    browser_demo: true, payments_real: false, payments_mode: "fixture",
  });
  expect((await page.fetch("/v1/cp/06000")).status).toBe(503);
});

test("GitHub Pages keeps the checkout tip in the order and its simulated charge", async () => {
  const window = await pagesClient();
  const response = await window.fetch("/v1/public/stores/tacos-lupe/orders", {
    method: "POST", body: JSON.stringify({ items: [{ sku: "PASTOR", qty: 1 }], tip_cents: 250 }),
  });
  expect(response.status).toBe(201);
  const { order } = await response.json();
  expect(order).toMatchObject({ subtotal_cents: 2500, tip_cents: 250, total_cents: 2750 });
  const receipt = () => window.fetch(`/v1/orders/${order.id}/receipt`);
  expect((await receipt()).status).toBe(409);
  const simulate = () => window.fetch(`/v1/dev/fixture/orders/${order.id}/pay`, { method: "POST" });
  expect((await simulate()).status).toBe(409);
  const payment = await window.fetch(`/v1/orders/${order.id}/pay`, { method: "POST", body: JSON.stringify({ method: "QR" }) });
  expect(await payment.json()).toMatchObject({ amount_cents: 2750, live: false });
  expect((await simulate()).status).toBe(200);
  expect((await receipt()).status).toBe(200);
});

test("Pages checkout uses the explicitly published catalog for the requested store", async () => {
  const page = await pagesClient();
  const post = (url: string, data: unknown) => page.fetch(url, { method: "POST", body: JSON.stringify(data) });
  const catalog = "/v1/public/stores/quesos";
  const cart = { items: [{ sku: "FRESCO", qty: 1 }] };
  const shop = await (await post("/v1/sites", { slug: "quesos", name: "Quesos" })).json();
  const base = "/v1/sites/" + shop.id;
  const price = (cents: number) => post(base + "/products", { products: [{ sku: "FRESCO", name: "Fresco", price_cents: cents }] });
  await price(2500);
  expect((await page.fetch(catalog)).status).toBe(404);
  expect((await post(catalog + "/orders", cart)).status).toBe(404);
  expect((await page.fetch(catalog + "-otro")).status).toBe(404);
  const published = await (await post(base + "/publish", {})).json();
  expect(published.url).toBe("/ISyMarket/tienda.html?slug=quesos");
  await price(3500);
  expect((await (await page.fetch(catalog)).json()).products[0].price_cents).toBe(2500);
  const order = await (await post(catalog + "/orders", cart)).json();
  expect(order.order.total_cents).toBe(2500);
  expect((await post(catalog + "/orders", { items: [{ sku: "OTRO", qty: 1 }] })).status).toBe(400);
  await post(base + "/publish", {});
  expect((await (await page.fetch(catalog)).json()).products[0].price_cents).toBe(3500);
});

test("ningún aviso conserva el marcador de texto pendiente de aprobación (auditoría 00:10)", async () => {
  // Dany pidió retirar todo el marcador de «pendiente de aprobación» de los avisos.
  // Los textos legítimos (p. ej. «Pendiente de validación Banxico») no son el marcador,
  // así que se buscan sólo las frases exactas de la familia retirada.
  const markers = [
    "pendiente de aprobación",
    "texto definitivo",
    "espacio queda preparado",
    "no sustituye al documento aprobado",
  ];
  const offenders: string[] = [];
  for (const name of new Bun.Glob("*.{js,html}").scanSync(webDir)) {
    const text = (await Bun.file(`${webDir}/${name}`).text()).toLowerCase();
    for (const marker of markers) if (text.includes(marker)) offenders.push(`${name}: «${marker}»`);
  }
  expect(offenders).toEqual([]);
  // Y lo que llega al navegador también está limpio: el módulo de avisos y la
  // página de privacidad se sirven tal cual desde webDir.
  const h = harness(undefined, { webDir });
  try {
    for (const path of ["/avisos.js", "/privacidad"]) {
      const res = await h.app(new Request("http://localhost" + path));
      expect(res.status).toBe(200);
      const served = (await res.text()).toLowerCase();
      expect(markers.filter(marker => served.includes(marker))).toEqual([]);
    }
  } finally {
    h.db.close();
  }
});
