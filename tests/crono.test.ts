import { expect, test } from "bun:test";
import { verifyChain } from "../src/core/audit";
import { FixturePeyClient } from "../src/payments/fixture_pey";
import type { PaymentsConfig } from "../src/payments/payments";
import { harness } from "./helpers";
import {
  CRONO_HOT_MS, CRONO_WARN_MS, cronoClock, cronoPending, cronoProgress, cronoRemainingMs, cronoTone,
} from "../src/web/crono_logic.js";

/*
 * Cronómetro de «Mi negocio»: pedidos en línea pagados con tiempo aceptado, aún sin recoger.
 *   1. tonos del reloj: verde >15 min, amarillo ≤15, naranja ≤10, rojo (atraso) al llegar a 0
 *   2. quién entra al cronómetro: sólo en línea, pagado, tiempo aceptado y sin LISTO/ENTREGADO
 *   3. flujo real: `paid_at` lo fija la confirmación del pago (no la entrega, que usa su tabla)
 *      y marcar LISTO (READY) saca el pedido del cronómetro
 * `bun test tests/crono.test.ts`
 */

const MIN = 60_000;
const SECRET = "whsec_" + Buffer.from("isymarket-test-crono-0123456789").toString("base64");

function setup() {
  const pey = new FixturePeyClient();
  const cfg: PaymentsConfig = { mode: "fixture", client: pey, webhookSecret: SECRET, accountOwnerHandle: null, platformAuthorized: false, qrExpirationS: 900 };
  const h = harness(cfg, { publicUrl: "https://market.example" });
  return { h, pey, cfg };
}

const SPEC = { name: "Cafetería el Crono", tagline: "Café de olla", theme: "clean-commerce", accent: "#0D5C50", contact: { whatsapp: "5512345678" } };
const PRODUCTS = [{ sku: "CAFE", name: "Café de olla", price_cents: 3000, category: "Bebidas" }];

async function store(env: ReturnType<typeof setup>) {
  const merchant = await env.h.user("crono" + Math.random().toString(36).slice(2, 8));
  const prov = await merchant.call("POST", "/v1/providers", { kind: "HUMAN", display_name: "Cafetería", capabilities: ["comida"] });
  const slug = "crono-" + Math.random().toString(36).slice(2, 8);
  const site = await merchant.call("POST", "/v1/sites", { provider_id: prov.json.id, slug, ...SPEC });
  await merchant.call("POST", `/v1/sites/${site.json.id}/products`, { products: PRODUCTS });
  expect((await merchant.call("POST", `/v1/sites/${site.json.id}/publish`)).status).toBe(201);
  env.cfg.accountOwnerHandle = (env.h.db.query("SELECT handle FROM users WHERE id = ?").get(merchant.id) as { handle: string }).handle;
  return { merchant, siteId: site.json.id as string, slug };
}

const buyerCall = (env: ReturnType<typeof setup>, method: string, path: string, token?: string, body?: unknown) =>
  env.h.anon.call(method, path, body, token ? { "x-order-token": token } : {});

async function order(env: ReturnType<typeof setup>, slug: string) {
  const o = await env.h.anon.call("POST", `/v1/public/stores/${slug}/orders`, { items: [{ sku: "CAFE", qty: 2 }] });
  expect(o.status).toBe(201);
  return { id: o.json.order.id as string, token: o.json.order_token as string };
}

async function payConfirmed(env: ReturnType<typeof setup>, token: string, id: string) {
  const p = await buyerCall(env, "POST", `/v1/orders/${id}/pay`, token, { method: "QR" });
  expect(p.status).toBe(201);
  const qrId = (env.h.db.query("SELECT pey_qr_id FROM order_payments WHERE id = ?").get(p.json.payment.id) as { pey_qr_id: string }).pey_qr_id;
  const hook = env.pey.payQr(qrId, SECRET);
  const wh = await env.h.app(new Request("http://t/v1/webhooks/pey", { method: "POST", headers: hook.headers, body: hook.body }));
  expect(wh.status).toBe(200);
  expect(((await wh.json()) as any).outcome).toBe("CONFIRMED");
}

// ---------- 1. tonos del reloj ----------
test("umbrales del reloj: verde >15 min, amarillo ≤15, naranja ≤10, rojo con atraso desde 0", () => {
  expect(CRONO_WARN_MS).toBe(15 * MIN);
  expect(CRONO_HOT_MS).toBe(10 * MIN);
  // verde (petróleo) mientras queden más de 15 minutos
  expect(cronoTone(16 * MIN)).toBe("ok");
  expect(cronoTone(15 * MIN + 1)).toBe("ok");
  // amarillo a 15 minutos o menos
  expect(cronoTone(15 * MIN)).toBe("warn");
  expect(cronoTone(10 * MIN + 1)).toBe("warn");
  // naranja a 10 minutos o menos
  expect(cronoTone(10 * MIN)).toBe("hot");
  expect(cronoTone(1)).toBe("hot");
  // rojo (latido) al llegar a 0, y de ahí en adelante muestra el atraso
  expect(cronoTone(0)).toBe("late");
  expect(cronoTone(-7 * MIN)).toBe("late");
  // etiquetas del reloj
  expect(cronoClock(11 * MIN + 5_000)).toEqual({ late: false, time: "11:05", label: "quedan 11:05" });
  expect(cronoClock(0)).toEqual({ late: true, time: "00:00", label: "atraso 00:00" });
  expect(cronoClock(-62_500)).toEqual({ late: true, time: "01:02", label: "atraso 01:02" });
  // carril de tiempo restante: 1 al pagar (casi lleno), 0 cuando vence (vacío); en atraso sigue vacío
  expect(cronoProgress(20 * MIN, 20)).toBe(1);
  expect(cronoProgress(10 * MIN, 20)).toBe(0.5);
  expect(cronoProgress(0, 20)).toBe(0);
  expect(cronoProgress(-3 * MIN, 20)).toBe(0);
  expect(cronoProgress(Number.NaN, 20)).toBe(0);
});

// ---------- 2. quién entra al cronómetro ----------
test("sólo pedidos en línea pagados con tiempo aceptado y aún sin LISTO/ENTREGADO", () => {
  const base = { channel: "ONLINE", paid_at: new Date().toISOString(), negotiation_status: "ACCEPTED", prep_minutes: 20, fulfillment_status: null };
  expect(cronoPending(base)).toBe(true);
  expect(cronoPending({ ...base, fulfillment_status: "PREPARING" })).toBe(true);
  // fuera: mostrador, sin pago confirmado, sin tiempo aceptado, o ya listo/entregado
  expect(cronoPending({ ...base, channel: "POS" })).toBe(false);
  expect(cronoPending({ ...base, paid_at: null })).toBe(false);
  expect(cronoPending({ ...base, negotiation_status: "PROPOSED" })).toBe(false);
  expect(cronoPending({ ...base, negotiation_status: "EXPIRED" })).toBe(false);
  expect(cronoPending({ ...base, prep_minutes: null })).toBe(false);
  expect(cronoPending({ ...base, fulfillment_status: "READY" })).toBe(false);
  expect(cronoPending({ ...base, fulfillment_status: "DELIVERED" })).toBe(false);
  expect(cronoPending(null)).toBe(false);
  // el plazo sale de paid_at + prep_minutes: con un «ahora» fijo el resto es exacto
  // (pagado hace 5 min, acordado 20: a los 5 min de reloj quedan 15 → amarillo justo en el borde).
  const paidAt = Date.now() - 5 * MIN;
  const row = { ...base, paid_at: new Date(paidAt).toISOString() };
  const at = (elapsedMin: number) => paidAt + elapsedMin * MIN;
  expect(cronoRemainingMs(row, at(1))).toBe(19 * MIN);
  expect(cronoTone(cronoRemainingMs(row, at(4)))).toBe("ok"); // >15 restantes
  expect(cronoTone(cronoRemainingMs(row, at(5)))).toBe("warn"); // ≤15
  expect(cronoTone(cronoRemainingMs(row, at(15)))).toBe("hot"); // ≤10
  expect(cronoClock(cronoRemainingMs(row, at(21)))).toEqual({ late: true, time: "01:00", label: "atraso 01:00" });
  // sin paid_at no hay reloj
  expect(cronoRemainingMs({ ...base, paid_at: null })).toBeNaN();
});

// ---------- 3. flujo real con el servidor ----------
test("paid_at lo fija la confirmación de pago; marcar LISTO saca el pedido del cronómetro", async () => {
  const env = setup();
  const s = await store(env);
  await s.merchant.call("POST", `/v1/sites/${s.siteId}/negotiation`, { negotiation_required: true });
  const paid = await order(env, s.slug);
  const open = await order(env, s.slug); // quedó esperando tiempo: no debe entrar al reloj
  // el tiempo se acuerda ANTES de cobrar; el comprador lo acepta
  await s.merchant.call("POST", `/v1/orders/${paid.id}/propose-time`, { prep_minutes: 20 });
  expect((await buyerCall(env, "POST", `/v1/orders/${paid.id}/answer`, paid.token, { accept: true })).status).toBe(201);
  await payConfirmed(env, paid.token, paid.id);
  const updated = (env.h.db.query("SELECT status, updated_at FROM orders WHERE id = ?").get(paid.id) as { status: string; updated_at: string }).updated_at;

  const list = (await s.merchant.call("GET", `/v1/sites/${s.siteId}/orders`)).json;
  const row = list.find((x: any) => x.id === paid.id);
  const openRow = list.find((x: any) => x.id === open.id);
  expect(row.status).toBe("PAID");
  expect(row.negotiation_status).toBe("ACCEPTED");
  expect(row.prep_minutes).toBe(20);
  expect(row.fulfillment_status).toBeNull();
  // paid_at = updated_at fijado por la confirmación del pago (la entrega usa tabla aparte)
  expect(row.paid_at).toBe(updated);
  expect(Math.abs(Date.parse(row.paid_at) - Date.now())).toBeLessThan(60_000);
  // el pedido pagado entra al reloj con plazo verde; el abierto sin aceptar no entra
  expect(cronoPending(row)).toBe(true);
  expect(cronoTone(cronoRemainingMs(row))).toBe("ok");
  expect(openRow.status).toBe("OPEN");
  expect(openRow.paid_at).toBeNull();
  expect(cronoPending(openRow)).toBe(false);

  // PREPARING no cambia el plazo: sigue en el reloj con el mismo paid_at
  expect((await s.merchant.call("POST", `/v1/orders/${paid.id}/fulfillment`, { status: "PREPARING" })).status).toBe(201);
  let mid = (await s.merchant.call("GET", `/v1/sites/${s.siteId}/orders`)).json.find((x: any) => x.id === paid.id);
  expect(mid.fulfillment_status).toBe("PREPARING");
  expect(mid.paid_at).toBe(updated);
  expect(cronoPending(mid)).toBe(true);

  // LISTO: el pedido sale del cronómetro y paid_at no se movió
  expect((await s.merchant.call("POST", `/v1/orders/${paid.id}/fulfillment`, { status: "READY" })).status).toBe(201);
  const ready = (await s.merchant.call("GET", `/v1/sites/${s.siteId}/orders`)).json.find((x: any) => x.id === paid.id);
  expect(ready.fulfillment_status).toBe("READY");
  expect(ready.paid_at).toBe(updated);
  expect(cronoPending(ready)).toBe(false);
  // un cobro de mostrador pagado tampoco entra
  const pos = await s.merchant.call("POST", `/v1/sites/${s.siteId}/pos-orders`, { items: [{ sku: "CAFE", qty: 1 }] });
  expect(pos.status).toBe(201);
  expect(cronoPending((await s.merchant.call("GET", `/v1/sites/${s.siteId}/orders`)).json.find((x: any) => x.id === pos.json.order.id))).toBe(false);
  expect(verifyChain(env.h.db).ok).toBe(true);
  env.h.db.close();
});
