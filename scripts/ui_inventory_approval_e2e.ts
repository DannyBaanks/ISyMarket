// E2E: an agent token proposes a stock adjustment over the real commerce MCP (HTTP), the merchant
// sees it in the real web UI (Chrome), approves the exact parameters, verifies the receipt; a second
// proposal goes stale and the UI refuses to apply it. The agent's note carries an XSS payload that
// must render as text.
//   bun run scripts/ui_inventory_approval_e2e.ts [outDir]
// PASS = stock 2 -> 5 only after the human click, receipt verified, stale proposal flagged in the card
// (no approve button), refused by the server and still PENDING, agent direct adjust/decision refused, no payload executed, no console errors.
import { createHash } from "node:crypto";
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { chromium } from "playwright-core";
import { acceptFirstVisitNotice } from "./ui_accept_notice";
import { openDb } from "../src/core/db";
import { createApp } from "../src/api/server";

const out = process.argv[2] ?? join(import.meta.dir, "../evidence/codia-compose002/inventory_approval");
mkdirSync(out, { recursive: true });
const XSS = `<img src=x onerror="window.__xss='note'">Revisar bodega`;
const db = openDb(":memory:");
const server = Bun.serve({ port: 0, hostname: "127.0.0.1", fetch: createApp(db, { devSignup: true, webDir: join(import.meta.dir, "../src/web") }) });
const base = `http://127.0.0.1:${server.port}`;
const call = async (method: string, path: string, token?: string, body?: unknown, extra: Record<string, string> = {}) => {
  const r = await fetch(base + path, { method, headers: { "content-type": "application/json", ...extra, ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: body ? JSON.stringify(body) : undefined });
  return { status: r.status, json: (await r.json().catch(() => ({}))) as any };
};
const mcp = (token: string, siteId: string, name: string, args: Record<string, unknown>) =>
  call("POST", "/mcp/commerce", token, { jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: { site_id: siteId, ...args } } }, { accept: "application/json, text/event-stream" });

const browser = await chromium.launch({ executablePath: process.env.CHROME ?? "/usr/bin/google-chrome", headless: true });
const errors: string[] = [];
const dialogs: string[] = [];
const steps: Record<string, unknown> = {};
let verdict = "FAIL";
try {
  const u = (await call("POST", "/v1/users", undefined, { handle: "lupe_inv" })).json;
  const prov = (await call("POST", "/v1/providers", u.token, { kind: "HUMAN", display_name: "Lupe" })).json;
  const site = (await call("POST", "/v1/sites", u.token, { provider_id: prov.id, slug: "abarrotes-lupe", name: "Abarrotes Lupe", tagline: "Lo de diario", about: "Desde 1990.", theme: "clean-commerce", contact: { whatsapp: "5512345678" } })).json;
  await call("POST", `/v1/sites/${site.id}/offers`, u.token, { sku: "ARROZ", name: "Arroz 1 kg", price_cents: 3200, track_inventory: true, stock_qty: 2 });
  await call("POST", `/v1/sites/${site.id}/offers`, u.token, { sku: "FRIJOL", name: "Frijol 1 kg", price_cents: 4100, track_inventory: true, stock_qty: 10 });
  const agent = (await call("POST", "/v1/tokens/agent", u.token, { provider_id: prov.id, scopes: ["site:write"] })).json.token as string;

  const direct = await call("POST", `/v1/sites/${site.id}/inventory/adjust`, agent, { sku: "ARROZ", delta: 3, reason: "RESTOCK", idempotency_key: "bot" });
  steps.agent_direct_adjust = { status: direct.status, code: direct.json.error?.code };
  const p1 = (await mcp(agent, site.id, "inventory_propose_adjustment", { sku: "ARROZ", delta: 3, reason: "RESTOCK", note: XSS })).json.result.structuredContent;
  const p2 = (await mcp(agent, site.id, "inventory_propose_adjustment", { sku: "FRIJOL", delta: -4, reason: "ADJUSTMENT", note: "merma por humedad" })).json.result.structuredContent;
  steps.proposals = [p1, p2].map((p) => ({ id: p.proposal_id, sku: p.sku, delta: p.delta, status: p.status, params_hash: p.params_hash }));
  const agentDecide = await call("POST", `/v1/sites/${site.id}/inventory/proposals/${p1.proposal_id}/decision`, agent, { decision: "APPROVE", params_hash: p1.params_hash });
  steps.agent_decision = { status: agentDecide.status, code: agentDecide.json.error?.code };
  // FRIJOL moves after its proposal, so approving it must fail closed.
  await call("POST", `/v1/sites/${site.id}/inventory/adjust`, u.token, { sku: "FRIJOL", delta: 1, reason: "RESTOCK", idempotency_key: "human-frijol" });
  const stockBefore = (await call("GET", `/v1/sites/${site.id}/offers/ARROZ`, u.token)).json.stock_qty;

  const page = await browser.newPage({ viewport: { width: 1280, height: 1400 } });
  page.on("pageerror", (e) => errors.push(String(e)));
  page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
  page.on("dialog", (d) => { dialogs.push(d.message()); d.dismiss(); });
  await page.goto(base);
  await acceptFirstVisitNotice(page);
  await page.evaluate((t) => { localStorage.setItem("ism.accounts", JSON.stringify({ lupe_inv: { token: t } })); localStorage.setItem("ism.current", "lupe_inv"); }, u.token);
  await page.reload();
  await page.click('button[data-view="business"]');
  await page.click("text=Abrir editor");
  // Auditoría 390: el taller del agente ya no es una pestaña del editor; las
  // propuestas de inventario viven en el diálogo que abre «Pídele a CoDIA».
  await page.getByRole("button", { name: "Pídele a CoDIA" }).click();
  await page.waitForSelector(".inv-approvals .inv-item");
  const panel = page.locator(".inv-approvals");
  await panel.screenshot({ path: join(out, "1_pending.png") });
  steps.ui_pending_count = await page.locator(".inv-approvals .inv-item").count();
  steps.ui_note_text = await page.locator(".inv-item", { hasText: "ARROZ" }).locator(".inv-note").innerText();

  const arroz = page.locator(".inv-item", { hasText: "ARROZ" });
  await arroz.getByRole("button", { name: "Aprobar ajuste exacto" }).click();
  await page.locator("dialog.confirm").screenshot({ path: join(out, "2_confirm.png") });
  await page.locator("dialog.confirm").getByRole("button", { name: "Aprobar este ajuste exacto" }).click();
  await page.waitForFunction(() => /Ajuste aplicado/.test(document.querySelector("#toast")?.textContent ?? ""));
  steps.ui_toast_approve = await page.locator("#toast").innerText();

  // FRIJOL moved after its proposal: the card says so and offers no approve button.
  await page.waitForFunction(() => !(document.querySelector("#toast")?.textContent ?? ""), null, { timeout: 10_000 });
  const frijol = page.locator(".inv-item", { hasText: "FRIJOL" });
  steps.ui_stale_text = await frijol.locator(".inv-stale").innerText();
  steps.ui_stale_approve_buttons = await frijol.getByRole("button", { name: "Aprobar ajuste exacto" }).count();
  await panel.screenshot({ path: join(out, "3_stale_flagged.png") });
  // The server still refuses it if someone posts the approval anyway.
  const staleApi = await call("POST", `/v1/sites/${site.id}/inventory/proposals/${p2.proposal_id}/decision`, u.token, { decision: "APPROVE", params_hash: p2.params_hash });
  steps.stale_api_decision = { status: staleApi.status, code: staleApi.json.error?.code };

  await page.locator(".inv-approvals details summary").click();
  await page.locator(".inv-item", { hasText: "ARROZ" }).getByRole("button", { name: "Verificar recibo" }).click();
  await page.waitForSelector(".inv-out .notice");
  steps.ui_receipt_text = await page.locator(".inv-out .notice").first().innerText();
  await page.waitForFunction(() => !(document.querySelector("#toast")?.textContent ?? ""), null, { timeout: 10_000 });
  await panel.screenshot({ path: join(out, "4_receipt_verified.png") });

  const xss = await page.evaluate(() => (window as any).__xss ?? null);
  const stockAfter = (await call("GET", `/v1/sites/${site.id}/offers/ARROZ`, u.token)).json.stock_qty;
  const frijolStock = (await call("GET", `/v1/sites/${site.id}/offers/FRIJOL`, u.token)).json.stock_qty;
  const p2Status = (await call("GET", `/v1/sites/${site.id}/inventory/proposals/${p2.proposal_id}`, u.token)).json.status;
  const receipt = (await call("GET", `/v1/sites/${site.id}/inventory/proposals/${p1.proposal_id}/receipt`, u.token)).json;
  Object.assign(steps, { stock_before: stockBefore, stock_after: stockAfter, frijol_stock: frijolStock, stale_status: p2Status, receipt_verified: receipt.verified, receipt_hash: receipt.receipt_hash, xss });
  const ok =
    steps.agent_direct_adjust && (steps.agent_direct_adjust as any).status === 403 &&
    (steps.agent_decision as any).status === 403 &&
    stockBefore === 2 && stockAfter === 5 && frijolStock === 11 && p2Status === "PENDING" &&
    receipt.verified === true && xss === null && dialogs.length === 0 && errors.length === 0 &&
    /Ahora hay 11/.test(String(steps.ui_stale_text)) && steps.ui_stale_approve_buttons === 0 && (steps.stale_api_decision as any).code === "INVENTORY_STALE" &&
    String(steps.ui_note_text).includes("<img") && /Recibo verificado/.test(String(steps.ui_receipt_text));
  verdict = ok ? "PASS" : "FAIL";
} catch (e) {
  steps.exception = String(e);
} finally {
  await browser.close();
  server.stop(true);
}
writeFileSync(join(out, "report.json"), JSON.stringify({ verdict, generated_at: new Date().toISOString(), steps, errors, dialogs }, null, 2) + "\n");
const sums = readdirSync(out).filter((f) => f !== "SHA256SUMS").sort().map((f) => `${createHash("sha256").update(readFileSync(join(out, f))).digest("hex")}  ${f}`);
writeFileSync(join(out, "SHA256SUMS"), sums.join("\n") + "\n");
console.log(JSON.stringify({ verdict, steps, errors, dialogs }, null, 1));
process.exit(verdict === "PASS" ? 0 : 1);
