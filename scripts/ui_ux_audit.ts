// Full UI/UX audit of every ISyMarket surface in real Chrome (playwright-core + system Chrome + axe-core).
// In-process server, in-memory DB, fixture payments, no network. Read-only on the repo except <outDir>.
//   AXE=/path/to/axe.min.js bun run scripts/ui_ux_audit.ts [outDir]
// Per surface x viewport x color scheme it records: console/page errors, HTTP >= 400, horizontal overflow,
// axe-core WCAG 2.2 AA violations, touch targets (< 24 px = WCAG 2.5.8 fail, < 44 px = advisory),
// heading outline, unnamed controls, keyboard focus visibility/obscuring, reduced-motion behaviour
// (requestAnimationFrame rate), LCP/CLS and bytes transferred. Screenshots for the visual pass.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { acceptFirstVisitNotice } from "./ui_accept_notice";
import { chromium, type Page } from "playwright-core";
import { openDb } from "../src/core/db";
import { createApp } from "../src/api/server";
import { FixturePeyClient } from "../src/payments/fixture_pey";
import { pinPaymentsMode, type PaymentsConfig } from "../src/payments/payments";
import { FixtureBackend } from "../src/agents/workbench";

const out = process.argv[2] ?? join(import.meta.dir, "../evidence/uiux_audit_20261203");
mkdirSync(join(out, "shots"), { recursive: true });
const AXE = process.env.AXE ?? "";
const axeSrc = AXE && existsSync(AXE) ? readFileSync(AXE, "utf8") : "";

const payments: PaymentsConfig = { mode: "fixture", client: new FixturePeyClient(), webhookSecret: "whsec_" + Buffer.from("uiux-audit-secret-0123456789ab").toString("base64"), accountOwnerHandle: "lupe_tacos", platformAuthorized: false, qrExpirationS: 900 };
const db = openDb(":memory:");
pinPaymentsMode(db, "fixture");
const server = Bun.serve({ port: 0, hostname: "127.0.0.1", fetch: createApp(db, { devSignup: true, payments, workbench: { backends: [new FixtureBackend()], operatorHandles: [], dbPath: ":memory:" }, webDir: join(import.meta.dir, "../src/web") }) });
const base = `http://127.0.0.1:${server.port}`;
const api = async (method: string, path: string, token?: string, body?: unknown) => {
  const r = await fetch(base + path, { method, headers: { "content-type": "application/json", "idempotency-key": crypto.randomUUID(), ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: body ? JSON.stringify(body) : undefined });
  const j = (await r.json().catch(() => ({}))) as any;
  if (!r.ok) throw new Error(`${method} ${path} ${r.status} ${JSON.stringify(j).slice(0, 200)}`);
  return j;
};

// ---- seed: merchant with published store + an order, buyer with a task/contract
const slug = "tacos-lupe";
const lupe = await api("POST", "/v1/users", undefined, { handle: "lupe_tacos" });
const prov = await api("POST", "/v1/providers", lupe.token, { kind: "HUMAN", display_name: "Tacos Doña Lupe", bio: "Taquería familiar", capabilities: ["tacos"] });
const site = await api("POST", "/v1/sites", lupe.token, { provider_id: prov.id, slug, name: "Tacos Doña Lupe", tagline: "Pastor, suadero y campechanos", about: "Desde 1990 en la colonia.", theme: "clean-commerce", accent: "#e85d04", contact: { whatsapp: "5512345678", address: "Calle 5 #12" }, faq: [{ q: "¿Hacen envíos?", a: "Sí, en la colonia." }] });
await api("POST", `/v1/sites/${site.id}/products`, lupe.token, { products: [
  { sku: "PASTOR", name: "Taco al pastor", price_cents: 2500, category: "Tacos", description: "Con piña" },
  { sku: "SUADERO", name: "Taco de suadero", price_cents: 2500, category: "Tacos" },
  { sku: "AGUA", name: "Agua de horchata", price_cents: 3500, category: "Bebidas" },
] });
const seedNotes: string[] = [];
try { await api("POST", `/v1/sites/${site.id}/publish`, lupe.token); } catch (e) { seedNotes.push("publish: " + String(e)); }
const buyer = await api("POST", "/v1/users", undefined, { handle: "cafeteria_luna" });
const task = await api("POST", "/v1/tasks", buyer.token, { title: "Jingle para Cafetería Luna", description: "30 s, tono cálido", budget_cents: 50000, deadline: "2026-12-20", deliverables: ["letra"], acceptance: { mode: "HUMAN", criteria: ["menciona Luna"] } });
const bid = await api("POST", `/v1/tasks/${task.id}/bids`, lupe.token, { provider_id: prov.id, amount_cents: 45000, eta_days: 3 });
await api("POST", `/v1/tasks/${task.id}/award`, buyer.token, { bid_id: bid.id });

type Surface = { id: string; path: string; as?: { token: string; id: string; handle: string }; click?: string };
const asLupe = { token: lupe.token, id: lupe.user.id, handle: "lupe_tacos" };
const asBuyer = { token: buyer.token, id: buyer.user.id, handle: "cafeteria_luna" };
const surfaces: Surface[] = [
  { id: "home_anon", path: "/" },
  { id: "home_market", path: "/", as: asBuyer },
  { id: "publish", path: "/", as: asBuyer, click: 'nav.main button[data-view="publish"]' },
  { id: "contracts", path: "/", as: asBuyer, click: 'nav button[data-view="contracts"]' },
  { id: "stores", path: "/", as: asBuyer, click: "main .im-access" },
  { id: "business", path: "/", as: asLupe, click: 'nav.main button[data-view="business"]' },
  { id: "facil", path: "/facil", as: asLupe },
  { id: "studio", path: "/studio", as: asLupe },
  { id: "tienda", path: `/tienda/${slug}` },
  { id: "site_published", path: `/s/${slug}/` },
];
const selected = process.env.AUDIT_SURFACES?.split(",");
const targets = selected ? surfaces.filter(s => selected.includes(s.id)) : surfaces;
if (!targets.length) throw new Error("No se encontró la sección para auditar.");
const viewports = [
  { id: "m375", width: 375, height: 812, mobile: true },
  { id: "t768", width: 768, height: 1024, mobile: true },
  { id: "d1440", width: 1440, height: 900, mobile: false },
];
const schemes = ["light", "dark"] as const;

const INIT = () => {
  (window as any).__raf = 0;
  const raf = window.requestAnimationFrame.bind(window);
  window.requestAnimationFrame = (cb) => raf((t) => { (window as any).__raf++; cb(t); });
  (window as any).__lcp = 0; (window as any).__cls = 0;
  try {
    new PerformanceObserver((l) => { for (const e of l.getEntries()) (window as any).__lcp = e.startTime; }).observe({ type: "largest-contentful-paint", buffered: true });
    new PerformanceObserver((l) => { for (const e of l.getEntries() as any) if (!e.hadRecentInput) (window as any).__cls += e.value; }).observe({ type: "layout-shift", buffered: true });
  } catch {}
};

async function probe(page: Page) {
  return page.evaluate(() => {
    const vis = (e: Element) => { const r = e.getBoundingClientRect(); const cs = getComputedStyle(e); return r.width > 0 && r.height > 0 && cs.visibility !== "hidden" && cs.display !== "none"; };
    const name = (e: Element) => (e.getAttribute("aria-label") || e.getAttribute("title") || (e as HTMLElement).innerText || (e as HTMLInputElement).value || e.getAttribute("alt") || "").trim();
    const inter = [...document.querySelectorAll('a[href], button, input:not([type=hidden]), select, textarea, [role=button], [role=tab], [role=link], [tabindex]:not([tabindex="-1"])')].filter(vis);
    const small24: string[] = []; const small44: string[] = [];
    for (const e of inter) {
      const r = e.getBoundingClientRect();
      if ((e.tagName === "A" && getComputedStyle(e).display === "inline")) continue; // inline links in text are exempt
      const label = `${e.tagName.toLowerCase()}${e.id ? "#" + e.id : ""}${e.className && typeof e.className === "string" ? "." + e.className.split(/\s+/).filter(Boolean).slice(0, 2).join(".") : ""} "${name(e).slice(0, 30)}" ${Math.round(r.width)}x${Math.round(r.height)}`;
      if (r.width < 24 || r.height < 24) small24.push(label); else if (r.width < 44 || r.height < 44) small44.push(label);
    }
    const headings = [...document.querySelectorAll("h1,h2,h3,h4,h5,h6")].filter(vis).map((h) => `${h.tagName} ${(h as HTMLElement).innerText.trim().slice(0, 50)}`);
    const canvases = [...document.querySelectorAll("canvas")].map((c) => { const cs = getComputedStyle(c); const r = c.getBoundingClientRect(); return { w: c.width, h: c.height, css: `${Math.round(r.width)}x${Math.round(r.height)}`, pos: cs.position, pe: cs.pointerEvents, z: cs.zIndex, ariaHidden: c.getAttribute("aria-hidden") }; });
    const header = document.querySelector("header");
    const hcs = header ? getComputedStyle(header) : null;
    return {
      title: document.title, lang: document.documentElement.lang,
      overflowX: document.documentElement.scrollWidth > window.innerWidth + 1, scrollWidth: document.documentElement.scrollWidth,
      docHeight: document.documentElement.scrollHeight,
      h1Count: headings.filter((h) => h.startsWith("H1")).length, headings: headings.slice(0, 25),
      interactive: inter.length, small24, small44count: small44.length, small44: small44.slice(0, 15),
      unnamed: inter.filter((e) => !name(e) && !(e.id && document.querySelector(`label[for="${e.id}"]`)) && !e.closest("label")).map((e) => e.outerHTML.slice(0, 120)).slice(0, 10),
      imgsNoAlt: [...document.querySelectorAll("img:not([alt])")].length,
      canvases, stickyHeader: hcs ? `${hcs.position} ${Math.round(header!.getBoundingClientRect().height)}px` : null,
      skipLink: !!document.querySelector('a[href^="#"]:not([href="#"])') && /saltar|skip/i.test([...document.querySelectorAll('a[href^="#"]')].map((a) => a.textContent).join(" ")),
      fontsLoaded: [...(document as any).fonts].filter((f: any) => f.status === "loaded").map((f: any) => f.family),
    };
  });
}

async function keyboard(page: Page, steps = 20) {
  const seen: any[] = [];
  await page.evaluate(() => { (document.activeElement as HTMLElement)?.blur(); window.scrollTo(0, 0); });
  for (let i = 0; i < steps; i++) {
    await page.keyboard.press("Tab");
    seen.push(await page.evaluate(() => {
      const e = document.activeElement as HTMLElement; if (!e || e === document.body) return { tag: "BODY" };
      const cs = getComputedStyle(e); const r = e.getBoundingClientRect();
      const hdr = document.querySelector("header"); const hb = hdr && ["sticky", "fixed"].includes(getComputedStyle(hdr).position) ? hdr.getBoundingClientRect().bottom : 0;
      const ring = (cs.outlineStyle !== "none" && parseFloat(cs.outlineWidth) > 0) || (cs.boxShadow && cs.boxShadow !== "none");
      return { tag: e.tagName, text: (e.getAttribute("aria-label") || e.innerText || (e as HTMLInputElement).value || "").trim().slice(0, 28), ring: !!ring, obscured: !hdr?.contains(e) && r.top < hb - 2, offscreen: r.bottom < 0 || r.top > innerHeight || r.width === 0 };
    }));
  }
  return { order: seen, noRing: seen.filter((s) => s.tag !== "BODY" && !s.ring).length, obscured: seen.filter((s) => s.obscured).length, offscreenOrHidden: seen.filter((s) => s.offscreen).length };
}

async function axe(page: Page) {
  if (!axeSrc) return { skipped: "AXE not set" };
  try {
    await page.evaluate(axeSrc);
    const r: any = await page.evaluate(async () => (window as any).axe.run(document, { runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa", "best-practice"] }, resultTypes: ["violations", "incomplete"] }));
    return {
      violations: r.violations.map((v: any) => ({ id: v.id, impact: v.impact, help: v.help, count: v.nodes.length, sample: v.nodes.slice(0, 4).map((n: any) => ({ target: n.target.join(" "), summary: (n.failureSummary || "").split("\n").slice(1, 3).join(" ").slice(0, 220) })) })),
      incomplete: r.incomplete.map((v: any) => ({ id: v.id, count: v.nodes.length })),
    };
  } catch (e) { return { error: String(e).slice(0, 300) }; }
}

const browser = await chromium.launch({ executablePath: process.env.CHROME ?? "/usr/bin/google-chrome", headless: true, args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"] });
const results: any[] = [];
try {
  for (const s of targets) for (const vp of viewports) for (const scheme of schemes) {
    // dark only at mobile + desktop to bound runtime; tablet light only
    if (vp.id === "t768" && scheme === "dark") continue;
    const ctx = await browser.newContext({ viewport: { width: vp.width, height: vp.height }, isMobile: vp.mobile, hasTouch: vp.mobile, colorScheme: scheme, locale: "es-MX", deviceScaleFactor: vp.mobile ? 2 : 1 });
    if (s.as) { const auth = s.as; await ctx.addInitScript(([t, id, h]: [string, string, string]) => { try { localStorage.setItem("ism.accounts", JSON.stringify({ [h]: { token: t, id } })); localStorage.setItem("ism.current", h); } catch { /* sandboxed preview frame: storage blocked by design */ } }, [auth.token, auth.id, auth.handle] as [string, string, string]); }
    await ctx.addInitScript(INIT);
    const page = await ctx.newPage();
    const errors: string[] = []; let bytes = 0; const big: Record<string, number> = {};
    page.on("pageerror", (e) => errors.push("pageerror: " + String(e).slice(0, 200)));
    page.on("console", (m) => { if (m.type() === "error" || m.type() === "warning") errors.push(`${m.type()}: ${m.text().slice(0, 200)}`); });
    page.on("response", async (r) => { if (r.status() >= 400) errors.push(`${r.status()} ${new URL(r.url()).pathname}`); try { const n = (await r.body()).length; bytes += n; if (n > 50000) big[new URL(r.url()).pathname] = n; } catch {} });
    const t0 = Date.now();
    let navError = "";
    try {
      await page.goto(base + s.path, { waitUntil: "networkidle", timeout: 20000 });
      if (await page.locator(".consent-accept").isVisible()) await acceptFirstVisitNotice(page);
      if (s.click) {
        const target = page.locator(s.click).first();
        if (!await target.isVisible() && await page.locator("#menu-toggle").isVisible()) await page.click("#menu-toggle");
        await target.click({ timeout: 5000 });
        await page.waitForLoadState("networkidle");
      }
      await page.waitForTimeout(1200);
    } catch (e) { navError = String(e).slice(0, 200); }
    const loadMs = Date.now() - t0;
    const raf0 = await page.evaluate(() => (window as any).__raf).catch(() => 0);
    await page.waitForTimeout(1000);
    const rafPerSec = (await page.evaluate(() => (window as any).__raf).catch(() => 0)) - raf0;
    const p = await probe(page).catch((e) => ({ error: String(e) }));
    const key = `${s.id}__${vp.id}__${scheme}`;
    await page.screenshot({ path: join(out, "shots", `${key}.png`), fullPage: false }).catch(() => {});
    if (scheme === "light" || vp.id === "d1440") {
      // walk to trigger reveals then full page
      const h = await page.evaluate(() => document.documentElement.scrollHeight).catch(() => 0);
      for (let y = 0; y < Math.min(h, 9000); y += 500) { await page.evaluate((v) => scrollTo(0, v), y).catch(() => {}); await page.waitForTimeout(80); }
      await page.evaluate(() => scrollTo(0, 0)).catch(() => {}); await page.waitForTimeout(400);
      await page.screenshot({ path: join(out, "shots", `${key}__full.png`), fullPage: true }).catch(() => {});
    }
    const kb = vp.id === "d1440" && scheme === "light" ? await keyboard(page).catch((e) => ({ error: String(e) })) : null;
    const ax = vp.id !== "t768" ? await axe(page) : null;
    const perf = await page.evaluate(() => ({ lcp: Math.round((window as any).__lcp), cls: +((window as any).__cls).toFixed(3), domNodes: document.getElementsByTagName("*").length })).catch(() => null);
    results.push({ key, surface: s.id, viewport: vp.id, scheme, navError, loadMs, rafPerSec, bytes, big, errors: [...new Set(errors)], probe: p, keyboard: kb, axe: ax, perf });
    await ctx.close();
    console.log(`${key} raf=${rafPerSec} err=${errors.length} axe=${(ax as any)?.violations?.length ?? "-"} overflow=${(p as any).overflowX}`);
  }
  // reduced motion: does any animation loop keep running?
  for (const s of targets.filter((x) => ["home_anon", "studio", "facil"].includes(x.id))) {
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: "reduce" });
    if (s.as) { const auth = s.as; await ctx.addInitScript(([t, id, h]: [string, string, string]) => { try { localStorage.setItem("ism.accounts", JSON.stringify({ [h]: { token: t, id } })); localStorage.setItem("ism.current", h); } catch { /* sandboxed preview frame: storage blocked by design */ } }, [auth.token, auth.id, auth.handle] as [string, string, string]); }
    await ctx.addInitScript(INIT);
    const page = await ctx.newPage();
    await page.goto(base + s.path, { waitUntil: "networkidle" }); await page.waitForTimeout(800);
    const a = await page.evaluate(() => (window as any).__raf); await page.waitForTimeout(1000);
    const b = await page.evaluate(() => (window as any).__raf);
    // hidden tab: does the loop pause?
    results.push({ key: `${s.id}__reduced_motion`, surface: s.id, reducedMotionRafPerSec: b - a });
    await ctx.close();
  }
} finally {
  await browser.close();
  server.stop(true);
}
writeFileSync(join(out, "results.json"), JSON.stringify({ run: "uiux_audit", at: new Date().toISOString(), seedNotes, axe: axeSrc ? AXE.split("/").slice(-2).join("/") : null, results }, null, 1) + "\n");
console.log(`DONE ${results.length} runs -> ${out}`);
