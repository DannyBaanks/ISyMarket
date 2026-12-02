// Same seeded world, same screens, desktop + mobile: used for before/after captures of the redesign.
// In-process server (:memory:), fixture payments, fixture agent, real site builds. No network.
//   bun run scripts/ui_tour.ts <outDir> [--webgl=off] [--reduced-motion]
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { chromium, type Page } from "playwright-core";
import { openDb } from "../src/core/db";
import { createApp } from "../src/api/server";
import { FixturePeyClient } from "../src/payments/fixture_pey";
import { type PaymentsConfig } from "../src/payments/payments";
import { FixtureBackend } from "../src/agents/workbench";

const out = process.argv[2] ?? join(import.meta.dir, "../evidence/ui_redesign/tour");
const noWebgl = process.argv.includes("--webgl=off");
const reduced = process.argv.includes("--reduced-motion");
mkdirSync(out, { recursive: true });
const db = openDb(":memory:");
const payments: PaymentsConfig = { mode: "fixture", client: new FixturePeyClient(), webhookSecret: "whsec_" + Buffer.from("ui-tour-secret-0123456789abcdef").toString("base64"), accountOwnerHandle: "espiga", platformAuthorized: false, qrExpirationS: 900 };
const server = Bun.serve({
  port: 0, hostname: "127.0.0.1",
  fetch: createApp(db, { devSignup: true, payments, workbench: { backends: [new FixtureBackend()], operatorHandles: [], dbPath: ":memory:" }, webDir: join(import.meta.dir, "../src/web") }),
});
const base = `http://127.0.0.1:${server.port}`;
const api = async (method: string, path: string, token?: string, body?: unknown) => {
  const r = await fetch(base + path, { method, headers: { "content-type": "application/json", "idempotency-key": crypto.randomUUID(), ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: body ? JSON.stringify(body) : undefined });
  const json = (await r.json()) as any;
  if (!r.ok) throw new Error(`${method} ${path} -> ${r.status} ${JSON.stringify(json)}`);
  return json;
};

// ---- seed
const u = await api("POST", "/v1/users", undefined, { handle: "espiga" });
const prov = await api("POST", "/v1/providers", u.token, { kind: "HUMAN", display_name: "Panadería La Espiga", bio: "Pan de dulce en Coyoacán", capabilities: ["panadería", "pedidos"] });
const site = await api("POST", "/v1/sites", u.token, { provider_id: prov.id, slug: "la-espiga", name: "Panadería La Espiga", tagline: "Pan de dulce recién hecho, todos los días", about: "Horneamos desde las 6 de la mañana en Coyoacán. Conchas, cuernitos y pan de temporada.", theme: "clean-commerce", accent: "#0f6b5c", contact: { whatsapp: "5587654321", address: "Av. Universidad 123, Coyoacán" }, faq: [{ q: "¿Abren domingos?", a: "Sí, de 8 a 14 h." }] });
await api("POST", `/v1/sites/${site.id}/products`, u.token, { products: [
  { sku: "CONCHA", name: "Concha de vainilla", price_cents: 1400, category: "Pan dulce", description: "La clásica, con costra crujiente." },
  { sku: "CUERNITO", name: "Cuernito de mantequilla", price_cents: 1600, category: "Pan dulce" },
  { sku: "BOLILLO", name: "Bolillo", price_cents: 300, category: "Pan salado" },
  { sku: "ROSCA-CHICA", name: "Rosca de reyes chica, para 6 personas", price_cents: 32000, category: "Temporada", description: "Bajo pedido con 24 h de anticipación." },
] });
const v1 = await api("POST", `/v1/sites/${site.id}/versions`, u.token);
await api("POST", `/v1/sites/${site.id}/publish`, u.token, { version_id: v1.version_id ?? v1.id });
const s = await api("POST", `/v1/sites/${site.id}/agent-sessions`, u.token, { backend: "fixture", task: "Pon el eslogan: Pan calientito desde las 7 y genera la vista previa." });
for (let i = 0; i < 100; i++) { if ((await api("GET", `/v1/agent-sessions/${s.id}`, u.token)).status !== "RUNNING") break; await Bun.sleep(100); }
// market content from another person
const b = await api("POST", "/v1/users", undefined, { handle: "marta" });
await api("POST", "/v1/tasks", b.token, { title: "Logo para cafetería de barrio", description: "Busco un logo sencillo, en dos colores, para el toldo y las tazas.", budget_cents: 150000, deadline: "2027-01-15", provider_kind: "HUMAN", deliverables: ["logo.svg", "logo.png"], acceptance: { mode: "HUMAN", criteria: ["Dos propuestas"], validators: [] }, constraints: "" });
await api("POST", "/v1/tasks", b.token, { title: "Transcribir 40 minutos de entrevista", description: "Audio en español, entrega en texto plano con marcas de tiempo.", budget_cents: 60000, deadline: "2027-01-10", provider_kind: "AGENT", deliverables: ["transcripcion.txt"], acceptance: { mode: "HYBRID", criteria: ["Marcas cada minuto"], validators: [{ type: "min_bytes", value: 1000 }] }, constraints: "" });
await api("POST", "/v1/services", u.token, { provider_id: prov.id, title: "Pan para eventos (100 piezas)", description: "Surtido de pan dulce para reuniones y oficinas.", price_cents: 140000, delivery_days: 2, validation_mode: "HUMAN" });

// ---- browse
const browser = await chromium.launch({ executablePath: process.env.CHROME ?? "/usr/bin/google-chrome", headless: true, args: noWebgl ? ["--disable-webgl", "--disable-3d-apis"] : ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"] });
const errors: string[] = [];
const shots: string[] = [];
async function tour(name: string, viewport: { width: number; height: number }) {
  const ctx = await browser.newContext({ viewport, deviceScaleFactor: 1, reducedMotion: reduced ? "reduce" : "no-preference" });
  await ctx.addInitScript(([t, id]) => {
    try { localStorage.setItem("ism.accounts", JSON.stringify({ espiga: { token: t, id } })); localStorage.setItem("ism.current", "espiga"); } catch {}
  }, [u.token, u.user.id]);
  const page = await ctx.newPage();
  page.on("pageerror", (e) => errors.push(`${name}: ${e}`));
  page.on("console", (m) => m.type() === "error" && errors.push(`${name}: ${m.text()}`));
  const shot = async (n: string, p: Page = page) => { await p.waitForTimeout(900); const f = `${name}_${n}.png`; await p.screenshot({ path: join(out, f), fullPage: true }); shots.push(f); };
  await page.goto(base + "/"); await shot("1_market");
  await page.getByRole("button", { name: "Mi negocio" }).first().click(); await shot("2_business");
  await page.getByText("la-espiga").first().click(); await page.getByText("Taller del agente").first().waitFor(); await shot("3_site");
  const shop = await ctx.newPage();
  shop.on("pageerror", (e) => errors.push(`${name} shop: ${e}`));
  await shop.goto(base + "/tienda/la-espiga"); await shot("4_store", shop);
  await ctx.close();
}
try {
  await tour("desktop", { width: 1440, height: 900 });
  await tour("mobile", { width: 390, height: 844 });
} finally {
  await browser.close();
  server.stop(true);
}
writeFileSync(join(out, "tour.json"), JSON.stringify({ base_url_redacted: true, webgl: !noWebgl, reduced_motion: reduced, shots, errors }, null, 1));
console.log(JSON.stringify({ shots: shots.length, errors }));
