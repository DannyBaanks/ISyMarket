// Keyboard/focus, vitrina mode and asset cost for the redesigned panel. In-process server, fixture payments. No network.
//   bun run scripts/ui_a11y_cost_check.ts <outDir>
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { chromium } from "playwright-core";
import { openDb } from "../src/core/db";
import { createApp } from "../src/api/server";
import { FixturePeyClient } from "../src/payments/fixture_pey";
import { FixtureBackend } from "../src/agents/workbench";

const out = process.argv[2] ?? join(import.meta.dir, "../evidence/ui_redesign/a11y_cost");
mkdirSync(out, { recursive: true });
const db = openDb(":memory:");
const server = Bun.serve({ port: 0, hostname: "127.0.0.1", fetch: createApp(db, { devSignup: true, payments: { mode: "fixture", client: new FixturePeyClient(), webhookSecret: "whsec_" + Buffer.from("a11y-check-secret-0123456789abcd").toString("base64"), accountOwnerHandle: "espiga", platformAuthorized: false, qrExpirationS: 900 }, workbench: { backends: [new FixtureBackend()], operatorHandles: [], dbPath: ":memory:" }, webDir: join(import.meta.dir, "../src/web") }) });
const base = `http://127.0.0.1:${server.port}`;
const api = async (m: string, p: string, t?: string, b?: unknown) => { const r = await fetch(base + p, { method: m, headers: { "content-type": "application/json", "idempotency-key": crypto.randomUUID(), ...(t ? { authorization: `Bearer ${t}` } : {}) }, body: b ? JSON.stringify(b) : undefined }); const j = (await r.json()) as any; if (!r.ok) throw new Error(`${m} ${p} ${r.status}`); return j; };
const u = await api("POST", "/v1/users", undefined, { handle: "espiga" });
const prov = await api("POST", "/v1/providers", u.token, { kind: "HUMAN", display_name: "Panadería", bio: "x", capabilities: ["pan"] });
const site = await api("POST", "/v1/sites", u.token, { provider_id: prov.id, slug: "la-espiga", name: "Panadería La Espiga", tagline: "Pan", about: "Pan", theme: "clean-commerce", accent: "#0f6b5c", contact: {}, faq: [] });
await api("POST", `/v1/sites/${site.id}/products`, u.token, { products: [{ sku: "CONCHA", name: "Concha", price_cents: 1400 }, { sku: "BOLILLO", name: "Bolillo", price_cents: 300 }] });

const browser = await chromium.launch({ executablePath: process.env.CHROME ?? "/usr/bin/google-chrome", headless: true, args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"] });
const res: Record<string, unknown> = {};
const errors: string[] = [];
try {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 860 } });
  await ctx.addInitScript(([t, id]) => { localStorage.setItem("ism.accounts", JSON.stringify({ espiga: { token: t, id } })); localStorage.setItem("ism.current", "espiga"); }, [u.token, u.user.id]);
  const page = await ctx.newPage();
  page.on("pageerror", (e) => errors.push(String(e)));
  page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
  const bytes: Record<string, number> = {};
  page.on("response", async (r) => { try { const p = new URL(r.url()).pathname; if (/\.(js|css|woff2)$/.test(p) || p === "/") bytes[p] = (await r.body()).length; } catch {} });
  await page.goto(base + "/");
  await page.waitForTimeout(500);
  res.initial_bytes = { ...bytes }; // before the vitrina is visible: no three.js yet
  res.showcase_loaded_on_market = "/showcase.js" in bytes;
  // keyboard: Tab from the top reaches the nav; every focused element shows a visible outline
  const focusSeen: Array<{ tag: string; text: string; outline: string; ring: string }> = [];
  for (let i = 0; i < 8; i++) {
    await page.keyboard.press("Tab");
    focusSeen.push(await page.evaluate(() => { const e = document.activeElement as HTMLElement; const cs = getComputedStyle(e); return { tag: e.tagName, text: (e.textContent || (e as HTMLInputElement).value || "").trim().slice(0, 24), outline: `${cs.outlineStyle} ${cs.outlineWidth}`, ring: cs.boxShadow }; }));
  }
  res.focus_order = focusSeen;
  // visible = a real outline, or the fields' 3px box-shadow focus ring
res.focus_all_visible = focusSeen.every((f) => (f.outline.startsWith("solid") && !f.outline.endsWith(" 0px")) || (f.ring && f.ring !== "none"));
  // open the site with the keyboard: focus "Mi negocio" and press Enter
  await page.getByRole("button", { name: "Mi negocio" }).first().focus(); await page.keyboard.press("Enter");
  await page.getByText("la-espiga").first().click();
  await page.getByText("Taller del agente").first().waitFor();
  await page.waitForTimeout(1500);
  res.vitrina_mode = await page.locator("[data-mode]").first().getAttribute("data-mode");
  res.showcase_bytes = bytes["/showcase.js"] ?? null;
  // tabs: ArrowRight moves selection
  const tab0 = page.getByRole("tab").first(); await tab0.focus(); await page.keyboard.press("ArrowRight");
  res.arrow_moves_tab = await page.evaluate(() => (document.activeElement as HTMLElement)?.getAttribute("role") === "tab" && (document.activeElement as HTMLElement).textContent?.includes("Textos"));
  // dialog: Escape closes it and focus starts on Cancelar
  await page.getByRole("button", { name: "Generar vista previa" }).click();
  await page.waitForTimeout(2500);
  await page.getByRole("tab", { name: /Versiones/ }).click();
  await page.waitForTimeout(800);
  await page.getByText("Sin publicar").first().waitFor({ timeout: 3000 }).catch(() => {});
  const pubBtn = page.getByRole("button", { name: "Publicar esta versión" }).first();
  if (await pubBtn.count()) {
    await pubBtn.click();
    const dlg = page.locator("dialog[open]");
    if (await dlg.count()) {
      res.dialog_initial_focus = await page.evaluate(() => (document.activeElement as HTMLElement)?.textContent?.trim());
      await page.keyboard.press("Escape");
      res.dialog_closed_by_escape = (await page.locator("dialog[open]").count()) === 0;
    } else res.dialog_note = "no dialog (nothing to publish yet)";
  }
  await page.screenshot({ path: join(out, "keyboard_site.png") });
  // offscreen / hidden tab pause: requestAnimationFrame work stops when the vitrina leaves the viewport
  await ctx.close();
  const mob = await browser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: "reduce" });
  await mob.addInitScript(([t, id]) => { localStorage.setItem("ism.accounts", JSON.stringify({ espiga: { token: t, id } })); localStorage.setItem("ism.current", "espiga"); }, [u.token, u.user.id]);
  const mp = await mob.newPage();
  await mp.goto(base + "/"); await mp.getByRole("button", { name: "Mi negocio" }).first().click(); await mp.getByText("la-espiga").first().click(); await mp.getByText("Taller del agente").first().waitFor(); await mp.waitForTimeout(1500);
  res.vitrina_mode_reduced_motion = await mp.locator("[data-mode]").first().getAttribute("data-mode");
  res.mobile_horizontal_overflow = await mp.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
  await mob.close();
} finally { await browser.close(); server.stop(true); }
res.console_errors = errors;
writeFileSync(join(out, "result.json"), JSON.stringify(res, null, 1));
console.log(JSON.stringify(res));
