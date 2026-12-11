import { expect, test } from "bun:test";
import { verifyChain } from "../src/core/audit";
import { FixturePeyClient } from "../src/payments/fixture_pey";
import type { PaymentsConfig } from "../src/payments/payments";
import { harness } from "./helpers";

/*
 * Hackatón §9 + §10 (brief V2):
 *   §10 «¿Para el chesco?» — gratificación VOLUNTARIA del comprador: sin mínimos, sin
 *   sugerencias, sin precarga; vacío = 0; hasta 2 decimales; ≥ 0. Se suma al total a
 *   cobrar y JAMÁS condiciona el servicio (no altera prioridad ni negociación).
 *   §9 «De vecinito» — el comercio declara disponibilidad, radio, horario, capacidad y
 *   tiempo prometido. Opt-in, sin cargo obligatorio.
 * `bun test tests/chesco_vecinito.test.ts`
 */

const SECRET = "whsec_" + Buffer.from("isymarket-test-secret-0123456789").toString("base64");

function setup() {
  const pey = new FixturePeyClient();
  const cfg: PaymentsConfig = { mode: "fixture", client: pey, webhookSecret: SECRET, accountOwnerHandle: null, platformAuthorized: false, qrExpirationS: 900 };
  const h = harness(cfg, { publicUrl: "https://market.example" });
  return { h, pey, cfg };
}

const SPEC = {
  name: "Pollería El Norma",
  tagline: "Pollo rostizado",
  about: "Desde la colonia.",
  theme: "clean-commerce",
  accent: "#B3261E",
  contact: { whatsapp: "5512345678", email: "norma@example.mx", address: "Calle 12 #7" },
  faq: [],
};
const PRODUCTS = [{ sku: "POLLO", name: "Pollo rostizado", price_cents: 12000, category: "Comida" }];

async function store(env: ReturnType<typeof setup>) {
  const merchant = await env.h.user("norma" + Math.random().toString(36).slice(2, 8));
  const prov = await merchant.call("POST", "/v1/providers", { kind: "HUMAN", display_name: "Doña Norma", capabilities: ["comida"] });
  const slug = "polleria-" + Math.random().toString(36).slice(2, 8);
  const site = await merchant.call("POST", "/v1/sites", { provider_id: prov.json.id, slug, ...SPEC });
  await merchant.call("POST", `/v1/sites/${site.json.id}/products`, { products: PRODUCTS });
  expect((await merchant.call("POST", `/v1/sites/${site.json.id}/publish`)).status).toBe(201);
  env.cfg.accountOwnerHandle = (env.h.db.query("SELECT handle FROM users WHERE id = ?").get(merchant.id) as { handle: string }).handle;
  return { merchant, siteId: site.json.id as string, slug };
}

async function order(env: ReturnType<typeof setup>, slug: string, tip?: unknown) {
  const body: Record<string, unknown> = { items: [{ sku: "POLLO", qty: 1 }] };
  if (tip !== undefined) body.tip_cents = tip;
  return env.h.anon.call("POST", `/v1/public/stores/${slug}/orders`, body);
}

const buyer = (env: ReturnType<typeof setup>, method: string, path: string, token: string, body?: unknown) =>
  env.h.anon.call(method, path, body ?? undefined, { "x-order-token": token });

test("§10: el chesco se suma al total, viaja en la vista pública y se cobra con el pedido", async () => {
  const env = setup();
  const s = await store(env);
  // sin chesco: total = producto
  const a = await order(env, s.slug);
  expect(a.status).toBe(201);
  const va = await buyer(env, "GET", `/v1/orders/${a.json.order.id}`, a.json.order_token);
  expect(va.json.tip_cents).toBe(0);
  expect(va.json.total_cents).toBe(12000);
  // con chesco de 15.50 (1550 centavos): total en vivo = 120.00 + 15.50
  const q = await env.h.anon.call("POST", `/v1/public/stores/${s.slug}/quote`, { items: [{ sku: "POLLO", qty: 1 }], tip_cents: 1550 });
  expect(q.json.tip_cents).toBe(1550);
  expect(q.json.total_cents).toBe(13550);
  const b = await order(env, s.slug, 1550);
  expect(b.status).toBe(201);
  const vb = await buyer(env, "GET", `/v1/orders/${b.json.order.id}`, b.json.order_token);
  expect(vb.json.tip_cents).toBe(1550);
  expect(vb.json.subtotal_cents).toBe(12000);
  expect(vb.json.total_cents).toBe(13550);
  // el cobro autoriza el total CON chesco incluido
  const pay = await buyer(env, "POST", `/v1/orders/${b.json.order.id}/pay`, b.json.order_token, { method: "QR" });
  expect(pay.status).toBe(201);
  expect(pay.json.payment.amount_cents).toBe(13550);
  expect(verifyChain(env.h.db).ok).toBe(true);
});

test("§10: vacío cuenta como 0; negativos, decimales de centavo y topes se rechazan (400)", async () => {
  const env = setup();
  const s = await store(env);
  // vacío (cadena) y ausente = 0
  const okEmpty = await order(env, s.slug, "");
  expect(okEmpty.status).toBe(201);
  // negativo
  const neg = await env.h.anon.call("POST", `/v1/public/stores/${s.slug}/orders`, { items: [{ sku: "POLLO", qty: 1 }], tip_cents: -1 });
  expect(neg.status).toBe(400);
  // no entero (10.5 centavos no existe)
  const frac = await env.h.anon.call("POST", `/v1/public/stores/${s.slug}/orders`, { items: [{ sku: "POLLO", qty: 1 }], tip_cents: 10.5 });
  expect(frac.status).toBe(400);
  // no numérico
  const str = await env.h.anon.call("POST", `/v1/public/stores/${s.slug}/orders`, { items: [{ sku: "POLLO", qty: 1 }], tip_cents: "15.50" });
  expect(str.status).toBe(400);
  // por encima del tope por pedido
  const huge = await env.h.anon.call("POST", `/v1/public/stores/${s.slug}/orders`, { items: [{ sku: "POLLO", qty: 1 }], tip_cents: 5_000_001 });
  expect(huge.status).toBe(400);
  expect(huge.json.error.message).toContain("5000000");
  expect(verifyChain(env.h.db).ok).toBe(true);
});

test("la cotización y el pedido aplican el mismo tope al total con envío y chesco", async () => {
  const env = setup();
  const s = await store(env);
  const sitePath = `/v1/sites/${s.siteId}`;
  const edit = await s.merchant.call("POST", sitePath + "/spec", { ...SPEC, shipping: { pickup_enabled: true, delivery_enabled: true, flat_fee_cents: 1000 } });
  expect(edit.status).toBe(201);
  expect((await s.merchant.call("POST", sitePath + "/publish")).status).toBe(201);
  const path = `/v1/public/stores/${s.slug}`;
  const body = { items: [{ sku: "POLLO", qty: 1 }], delivery: { mode: "DELIVERY", address: "Calle 15" }, tip_cents: 4_987_000 };
  const quote = await env.h.anon.call("POST", path + "/quote", body);
  expect(quote.json.shipping_cents).toBe(1000);
  expect(quote.json.total_cents).toBe(5_000_000);
  const created = await env.h.anon.call("POST", path + "/orders", body);
  expect(created.json.order.total_cents).toBe(quote.json.total_cents);
  const over = { ...body, tip_cents: body.tip_cents + 1 };
  const rejectedQuote = await env.h.anon.call("POST", path + "/quote", over);
  const rejectedOrder = await env.h.anon.call("POST", path + "/orders", over);
  expect(rejectedQuote.status).toBe(400);
  expect(rejectedOrder.status).toBe(400);
  expect(rejectedQuote.json.error).toEqual(rejectedOrder.json.error);
});

test("§10: el chesco NO condiciona el servicio — la negociación corre igual con y sin propina", async () => {
  const env = setup();
  const s = await store(env);
  await s.merchant.call("POST", `/v1/sites/${s.siteId}/negotiation`, { negotiation_required: true });
  const withTip = await order(env, s.slug, 2000);
  expect(withTip.status).toBe(201);
  const id = withTip.json.order.id, token = withTip.json.order_token;
  // sin propuesta aceptada sigue bloqueado el cobro aunque haya chesco
  const blocked = await buyer(env, "POST", `/v1/orders/${id}/pay`, token, { method: "QR" });
  expect(blocked.status).toBe(409);
  // con la propuesta aceptada cobra el total con chesco
  await s.merchant.call("POST", `/v1/orders/${id}/propose-time`, { prep_minutes: 20 });
  await buyer(env, "POST", `/v1/orders/${id}/answer`, token, { accept: true });
  const pay = await buyer(env, "POST", `/v1/orders/${id}/pay`, token, { method: "QR" });
  expect(pay.status).toBe(201);
  expect(pay.json.payment.amount_cents).toBe(14000);
  expect(verifyChain(env.h.db).ok).toBe(true);
});

test("§9: el comerciante configura De vecinito y la tienda pública lo anuncia", async () => {
  const env = setup();
  const s = await store(env);
  // activar sin parámetros -> error claro
  const bad = await s.merchant.call("POST", `/v1/sites/${s.siteId}/vecinito`, { vecinito_enabled: true });
  expect(bad.status).toBe(400);
  // radio fuera de rango -> 400
  const badRadius = await s.merchant.call("POST", `/v1/sites/${s.siteId}/vecinito`, { vecinito_enabled: true, vecinito_radius_m: 5, vecinito_capacity: 3, vecinito_prep_minutes: 30 });
  expect(badRadius.status).toBe(400);
  // configuración válida
  const ok = await s.merchant.call("POST", `/v1/sites/${s.siteId}/vecinito`, { vecinito_enabled: true, vecinito_radius_m: 800, vecinito_capacity: 4, vecinito_prep_minutes: 45, vecinito_hours: "Lunes a sábado, 9:00 a 20:00" });
  expect(ok.status).toBe(201);
  expect(ok.json.vecinito_radius_m).toBe(800);
  // la tienda pública lo expone
  const pub = await env.h.anon.call("GET", `/v1/public/stores/${s.slug}`);
  expect(pub.json.vecinito.enabled).toBe(true);
  expect(pub.json.vecinito.radius_m).toBe(800);
  expect(pub.json.vecinito.capacity).toBe(4);
  expect(pub.json.vecinito.prep_minutes).toBe(45);
  expect(pub.json.vecinito.hours).toContain("Lunes");
  // apagar lo oculta
  await s.merchant.call("POST", `/v1/sites/${s.siteId}/vecinito`, { vecinito_enabled: false });
  const pub2 = await env.h.anon.call("GET", `/v1/public/stores/${s.slug}`);
  expect(pub2.json.vecinito.enabled).toBe(false);
  expect(verifyChain(env.h.db).ok).toBe(true);
});

test("§9: un usuario ajeno no configura De vecinito (404, sin fuga)", async () => {
  const env = setup();
  const s = await store(env);
  const other = await env.h.user("curioso" + Math.random().toString(36).slice(2, 6));
  const r = await other.call("POST", `/v1/sites/${s.siteId}/vecinito`, { vecinito_enabled: false });
  expect(r.status).toBe(404);
  expect(verifyChain(env.h.db).ok).toBe(true);
});
