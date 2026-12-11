import { expect, test } from "bun:test";
import { verifyChain } from "../src/core/audit";
import { FixturePeyClient } from "../src/payments/fixture_pey";
import type { PaymentsConfig } from "../src/payments/payments";
import { harness } from "./helpers";

/*
 * Hackatón §6–§7: solicitud -> tiempo propuesto -> aceptar/rechazar -> cobro -> preparación.
 * Cobertura de los escenarios de aceptación aplicables:
 *   1  solicitud nueva                       -> no existe cobro
 *   2  comerciante propone 20 minutos        -> comprador recibe la propuesta
 *   3  120 minutos y el comprador rechaza    -> no hay dinero, pedido no concretado
 *   4  acepta y el pago sigue pendiente      -> no es venta confirmada, sin sonido de alcancía
 *   5  el banco confirma el pago             -> venta registrada
 *   7  consultar notificaciones             -> el estado operativo no cambia (aquí: getOrder)
 *   14 (candado) el cobro no existe antes de aceptar el tiempo
 * `bun test tests/negotiation.test.ts`
 */

const SECRET = "whsec_" + Buffer.from("isymarket-test-secret-0123456789").toString("base64");

function setup() {
  const pey = new FixturePeyClient();
  const cfg: PaymentsConfig = { mode: "fixture", client: pey, webhookSecret: SECRET, accountOwnerHandle: null, platformAuthorized: false, qrExpirationS: 900 };
  const h = harness(cfg, { publicUrl: "https://market.example" });
  return { h, pey, cfg };
}

const SPEC = {
  name: "Pozolería Doña Rosa",
  tagline: "Pozole rojo y tostadas",
  about: "Desde siempre en la esquina.",
  theme: "clean-commerce",
  accent: "#0D5C50",
  contact: { whatsapp: "5512345678", email: "rosa@example.mx", address: "Calle 5 #12" },
  faq: [{ q: "¿Puedo pedir y recoger?", a: "Sí." }],
};
const PRODUCTS = [
  { sku: "POZOLE", name: "Pozole rojo", price_cents: 12000, category: "Comida" },
  { sku: "TOSTADA", name: "Tostada de pozole", price_cents: 1500, category: "Comida" },
];

async function store(env: ReturnType<typeof setup>) {
  const merchant = await env.h.user("rosa" + Math.random().toString(36).slice(2, 8));
  const prov = await merchant.call("POST", "/v1/providers", { kind: "HUMAN", display_name: "Doña Rosa", capabilities: ["comida"] });
  const slug = "pozole-" + Math.random().toString(36).slice(2, 8);
  const site = await merchant.call("POST", "/v1/sites", { provider_id: prov.json.id, slug, ...SPEC });
  const pr = await merchant.call("POST", `/v1/sites/${site.json.id}/products`, { products: PRODUCTS });
  expect(pr.status).toBe(201);
  expect((await merchant.call("POST", `/v1/sites/${site.json.id}/publish`)).status).toBe(201);
  env.cfg.accountOwnerHandle = (env.h.db.query("SELECT handle FROM users WHERE id = ?").get(merchant.id) as { handle: string }).handle;
  return { merchant, siteId: site.json.id as string, slug, providerId: prov.json.id as string };
}

const buyerCall = (env: ReturnType<typeof setup>, method: string, path: string, token?: string, body?: unknown) =>
  env.h.anon.call(method, path, body, token ? { "x-order-token": token } : {});

async function order(env: ReturnType<typeof setup>, slug: string) {
  const o = await env.h.anon.call("POST", `/v1/public/stores/${slug}/orders`, { items: [{ sku: "POZOLE", qty: 2 }, { sku: "TOSTADA", qty: 4 }] });
  expect(o.status).toBe(201);
  return { id: o.json.order.id as string, token: o.json.order_token as string };
}

async function paidOrderFlow(env: ReturnType<typeof setup>, slug: string, token: string, id: string) {
  const p = await buyerCall(env, "POST", `/v1/orders/${id}/pay`, token, { method: "QR" });
  expect(p.status).toBe(201);
  const qrId = (env.h.db.query("SELECT pey_qr_id FROM order_payments WHERE id = ?").get(p.json.payment.id) as { pey_qr_id: string }).pey_qr_id;
  const hook = env.pey.payQr(qrId, SECRET);
  const wh = await env.h.app(new Request("http://t/v1/webhooks/pey", { method: "POST", headers: hook.headers, body: hook.body }));
  expect(wh.status).toBe(200);
  expect(((await wh.json()) as any).outcome).toBe("CONFIRMED");
}

test("sin negociación prendida el flujo actual no cambia: se puede pagar directo", async () => {
  const env = setup();
  const s = await store(env);
  const o = await order(env, s.slug);
  const p = await buyerCall(env, "POST", `/v1/orders/${o.id}/pay`, o.token, { method: "QR" });
  expect(p.status).toBe(201);
  // opt-in visible en el toggle
  const toggle = await s.merchant.call("POST", `/v1/sites/${s.siteId}/negotiation`, { negotiation_required: true });
  expect(toggle.json.negotiation_required).toBe(true);
});

test("escenario 1: con negociación prendida, una solicitud nueva NO puede cobrarse", async () => {
  const env = setup();
  const s = await store(env);
  expect((await s.merchant.call("POST", `/v1/sites/${s.siteId}/negotiation`, { negotiation_required: true })).status).toBe(201);
  const o = await order(env, s.slug);
  const blocked = await buyerCall(env, "POST", `/v1/orders/${o.id}/pay`, o.token, { method: "QR" });
  expect(blocked.status).toBe(409);
  expect(blocked.json.error.code).toBe("NEGOTIATION_REQUIRED");
  // ni QR, ni payment row: nada de dinero se mueve
  expect((env.h.db.query("SELECT COUNT(*) AS n FROM order_payments WHERE order_id = ?").get(o.id) as { n: number }).n).toBe(0);
  expect(env.pey.qrs.size).toBe(0);
  // el pedido sigue vivo, sin cobro y visible como no concretado aún
  const v = await buyerCall(env, "GET", `/v1/orders/${o.id}`, o.token);
  expect(v.json.status).toBe("OPEN");
  expect(v.json.negotiation).toBeNull();
  expect(verifyChain(env.h.db).ok).toBe(true);
});

test("tiempo propuesto: validación y ventana de respuesta de 15 minutos", async () => {
  const env = setup();
  const s = await store(env);
  await s.merchant.call("POST", `/v1/sites/${s.siteId}/negotiation`, { negotiation_required: true });
  const o = await order(env, s.slug);
  // valores fuera de rango o basura: 400
  for (const bad of [5, 250, 12.5, "20", null]) {
    const r = await s.merchant.call("POST", `/v1/orders/${o.id}/propose-time`, { prep_minutes: bad });
    expect(r.status).toBe(400);
  }
  // POS es cara a cara: no negocia
  const pos = await s.merchant.call("POST", `/v1/sites/${s.siteId}/pos-orders`, { items: [{ sku: "TOSTADA", qty: 2 }] });
  expect((await s.merchant.call("POST", `/v1/orders/${pos.json.order.id}/propose-time`, { prep_minutes: 20 })).status).toBe(409);
  // 20 minutos válidos: 201, PROPOSED, ventana de 15 min
  const propose = await s.merchant.call("POST", `/v1/orders/${o.id}/propose-time`, { prep_minutes: 20 });
  expect(propose.status).toBe(201);
  expect(propose.json.status).toBe("PROPOSED");
  expect(propose.json.prep_minutes).toBe(20);
  const expires = Date.parse(propose.json.expires_at);
  expect(expires).toBeGreaterThan(Date.now() + 14 * 60_000);
  expect(expires).toBeLessThan(Date.now() + 16 * 60_000);
  // no se puede proponer dos veces mientras espera respuesta
  expect((await s.merchant.call("POST", `/v1/orders/${o.id}/propose-time`, { prep_minutes: 30 })).status).toBe(409);
  // el comprador ve la propuesta (escenario 2)
  const v = await buyerCall(env, "GET", `/v1/orders/${o.id}`, o.token);
  expect(v.json.negotiation.status).toBe("PROPOSED");
  expect(v.json.negotiation.prep_minutes).toBe(20);
  // el cobro sigue candado mientras no haya respuesta — aceptar no es pagar (escenario 4)
  const blocked = await buyerCall(env, "POST", `/v1/orders/${o.id}/pay`, o.token, { method: "QR" });
  expect(blocked.status).toBe(409);
  expect(blocked.json.error.code).toBe("NEGOTIATION_REQUIRED");
  // sólo el comprador responde; el comerciante no puede auto-aceptar
  expect((await s.merchant.call("POST", `/v1/orders/${o.id}/answer`, { accept: true })).status).toBe(403);
  expect((await env.h.anon.call("POST", `/v1/orders/${o.id}/answer`, { accept: true })).status).toBe(404);
});

test("escenario 3: 120 minutos y el comprador rechaza — no hay dinero, solicitud no concretada", async () => {
  const env = setup();
  const s = await store(env);
  await s.merchant.call("POST", `/v1/sites/${s.siteId}/negotiation`, { negotiation_required: true });
  const o = await order(env, s.slug);
  expect((await s.merchant.call("POST", `/v1/orders/${o.id}/propose-time`, { prep_minutes: 120 })).status).toBe(201);
  const reject = await buyerCall(env, "POST", `/v1/orders/${o.id}/answer`, o.token, { accept: false });
  expect(reject.status).toBe(201);
  expect(reject.json.status).toBe("CANCELLED");
  expect(reject.json.negotiation.status).toBe("REJECTED");
  expect((env.h.db.query("SELECT COUNT(*) AS n FROM order_payments WHERE order_id = ?").get(o.id) as { n: number }).n).toBe(0);
  expect(env.pey.qrs.size).toBe(0);
  // el pedido cerrado ya no acepta propuesta ni cobro (distinguible de una venta)
  expect((await s.merchant.call("POST", `/v1/orders/${o.id}/propose-time`, { prep_minutes: 20 })).status).toBe(409);
  expect((await buyerCall(env, "POST", `/v1/orders/${o.id}/pay`, o.token, { method: "QR" })).status).toBe(409);
  expect(env.h.db.query("SELECT COUNT(*) AS n FROM events WHERE type = 'order.time_rejected' AND entity_id = ?").get(o.id)).toEqual({ n: 1 });
  expect(verifyChain(env.h.db).ok).toBe(true);
});

test("escenarios 4+5: acepta el tiempo, paga, el banco confirma — y entonces existe la venta", async () => {
  const env = setup();
  const s = await store(env);
  await s.merchant.call("POST", `/v1/sites/${s.siteId}/negotiation`, { negotiation_required: true });
  const o = await order(env, s.slug);
  await s.merchant.call("POST", `/v1/orders/${o.id}/propose-time`, { prep_minutes: 20 });
  const accept = await buyerCall(env, "POST", `/v1/orders/${o.id}/answer`, o.token, { accept: true });
  expect(accept.status).toBe(201);
  expect(accept.json.negotiation.status).toBe("ACCEPTED");
  expect(accept.json.status).toBe("OPEN"); // aceptar condiciones NO es venta confirmada (escenario 4)
  // ya desbloqueado el cobro
  await paidOrderFlow(env, s.slug, o.token, o.id);
  const after = await buyerCall(env, "GET", `/v1/orders/${o.id}`, o.token);
  expect(after.json.status).toBe("PAID"); // escenario 5: venta registrada sólo con el banco
  expect(after.json.negotiation.status).toBe("ACCEPTED");
  // el comerciante lo ve en su lista con la negociación y sin fulfillment aún
  const list = await s.merchant.call("GET", `/v1/sites/${s.siteId}/orders`);
  const row = list.json.find((x: any) => x.id === o.id);
  expect(row.negotiation_status).toBe("ACCEPTED");
  expect(row.fulfillment_status).toBeNull();
  expect(verifyChain(env.h.db).ok).toBe(true);
});

test("preparación: PREPARING -> READY -> DELIVERED sólo con pago confirmado y sin brincos", async () => {
  const env = setup();
  const s = await store(env);
  const o = await order(env, s.slug);
  // sin pagar no se prepara
  expect((await s.merchant.call("POST", `/v1/orders/${o.id}/fulfillment`, { status: "PREPARING" })).status).toBe(409);
  await paidOrderFlow(env, s.slug, o.token, o.id);
  // ni brincos ni estados inventados
  expect((await s.merchant.call("POST", `/v1/orders/${o.id}/fulfillment`, { status: "DELIVERED" })).status).toBe(409);
  expect((await s.merchant.call("POST", `/v1/orders/${o.id}/fulfillment`, { status: "EN_CAMINO" })).status).toBe(400);
  expect((await s.merchant.call("POST", `/v1/orders/${o.id}/fulfillment`, { status: "READY" })).status).toBe(409);
  // secuencia correcta, idempotente
  expect((await s.merchant.call("POST", `/v1/orders/${o.id}/fulfillment`, { status: "PREPARING" })).status).toBe(201);
  expect((await s.merchant.call("POST", `/v1/orders/${o.id}/fulfillment`, { status: "PREPARING" })).json.unchanged).toBe(true);
  expect((await s.merchant.call("POST", `/v1/orders/${o.id}/fulfillment`, { status: "READY" })).status).toBe(201);
  expect((await s.merchant.call("POST", `/v1/orders/${o.id}/fulfillment`, { status: "PREPARING" })).status).toBe(409);
  expect((await buyerCall(env, "GET", `/v1/orders/${o.id}`, o.token)).json.fulfillment).toBe("READY");
  expect((await s.merchant.call("POST", `/v1/orders/${o.id}/fulfillment`, { status: "DELIVERED" })).status).toBe(201);
  expect((await s.merchant.call("POST", `/v1/orders/${o.id}/fulfillment`, { status: "READY" })).status).toBe(409); // entregado no retrocede
  const v = await buyerCall(env, "GET", `/v1/orders/${o.id}`, o.token);
  expect(v.json.fulfillment).toBe("DELIVERED");
  expect(v.json.status).toBe("PAID"); // el dinero sigue intacto: entrega no es pago
  expect(verifyChain(env.h.db).ok).toBe(true);
});

test("propuesta expirada: ventana vencida — sin respuesta válida, se puede volver a proponer", async () => {
  const env = setup();
  const s = await store(env);
  await s.merchant.call("POST", `/v1/sites/${s.siteId}/negotiation`, { negotiation_required: true });
  const o = await order(env, s.slug);
  await s.merchant.call("POST", `/v1/orders/${o.id}/propose-time`, { prep_minutes: 30 });
  // forjamos el paso del tiempo moviendo la ventana al pasado
  env.h.db.query("UPDATE order_negotiations SET expires_at = ? WHERE order_id = ?").run(new Date(Date.now() - 1000).toISOString(), o.id);
  // el comprador ya no puede responder
  const late = await buyerCall(env, "POST", `/v1/orders/${o.id}/answer`, o.token, { accept: true });
  expect(late.status).toBe(409);
  expect(late.json.error.code).toBe("PROPOSAL_EXPIRED");
  // el cobro sigue candado (no hubo aceptación real)
  expect((await buyerCall(env, "POST", `/v1/orders/${o.id}/pay`, o.token, { method: "QR" })).json.error.code).toBe("NEGOTIATION_REQUIRED");
  // el comerciante propone de nuevo: la vencida expira y la nueva vive
  const again = await s.merchant.call("POST", `/v1/orders/${o.id}/propose-time`, { prep_minutes: 20 });
  expect(again.status).toBe(201);
  expect(again.json.status).toBe("PROPOSED");
  expect(again.json.prep_minutes).toBe(20);
  expect(env.h.db.query("SELECT COUNT(*) AS n FROM events WHERE type = 'order.time_expired' AND entity_id = ?").get(o.id)).toEqual({ n: 1 });
  // y ahora el flujo completo sí funciona
  expect((await buyerCall(env, "POST", `/v1/orders/${o.id}/answer`, o.token, { accept: true })).status).toBe(201);
  await paidOrderFlow(env, s.slug, o.token, o.id);
  expect((await buyerCall(env, "GET", `/v1/orders/${o.id}`, o.token)).json.status).toBe("PAID");
  expect(verifyChain(env.h.db).ok).toBe(true);
});

test("scenario 15: unCommerce ajeno a la tienda no propone ni resuelve fulfillments", async () => {
  const env = setup();
  const s = await store(env);
  const o = await order(env, s.slug);
  const other = await env.h.user("intruso" + Math.random().toString(36).slice(2, 6));
  expect((await other.call("POST", `/v1/orders/${o.id}/propose-time`, { prep_minutes: 20 })).status).toBe(404);
  await paidOrderFlow(env, s.slug, o.token, o.id);
  expect((await other.call("POST", `/v1/orders/${o.id}/fulfillment`, { status: "PREPARING" })).status).toBe(404);
});
