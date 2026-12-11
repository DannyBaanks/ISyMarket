import { expect, test } from "bun:test";
import { verifyChain } from "../src/core/audit";
import { FixturePeyClient } from "../src/payments/fixture_pey";
import type { PaymentsConfig } from "../src/payments/payments";
import { harness, type Client } from "./helpers";

/*
  Mi clientela / libreta del fiado — compose mi-clientela-fiado-fidelizacion-v01 (P0, FASE 1).

  El fiado es un pedido POS con clienta: el saldo SIEMPRE se deriva de pedidos OPEN y nunca se
  escribe; contablemente no es ingreso cobrado hasta que existe un settlement verificado; y la
  libreta es del comercio: ninguna otra tienda puede ver a sus clientas.
*/

const SECRET = "whsec_" + Buffer.from("isymarket-test-secret-0123456789").toString("base64");

function setup() {
  const pey = new FixturePeyClient();
  const cfg: PaymentsConfig = { mode: "fixture", client: pey, webhookSecret: SECRET, accountOwnerHandle: null, platformAuthorized: false, qrExpirationS: 900 };
  return { h: harness(cfg), cfg, pey };
}

const SPEC = {
  name: "Abarrotes Don Pancho",
  tagline: "De todo, y fiado con confianza",
  about: "La tiendita de la esquina.",
  theme: "clean-commerce",
  accent: "#a64b2a",
  contact: { whatsapp: "5512345678", address: "Esquina 5" },
  faq: [],
};

const future = (days: number) => new Date(Date.now() + days * 86400_000).toISOString();

async function store(env: ReturnType<typeof setup>, handlePrefix = "pancho") {
  const merchant = await env.h.user(handlePrefix + Math.random().toString(36).slice(2, 8));
  const prov = await merchant.call("POST", "/v1/providers", { kind: "HUMAN", display_name: "Don Pancho", capabilities: ["abarrotes"] });
  const slug = "abarrotes-" + Math.random().toString(36).slice(2, 8);
  const site = await merchant.call("POST", "/v1/sites", { provider_id: prov.json.id, slug, ...SPEC });
  expect(site.status).toBe(201);
  // el comerciante es el titular de la cuenta pey del fixture (ruta OWN_ACCOUNT): sin eso,
  // §3.3 de los términos bloquea el cobro — igual que en producción
  env.cfg.accountOwnerHandle = (env.h.db.query("SELECT handle FROM users WHERE id = ?").get(merchant.id) as { handle: string }).handle;
  return { merchant, siteId: site.json.id as string, slug, providerId: prov.json.id as string };
}

/** Fiado: POS order posted to a customer's tab. */
async function fiado(merchant: Client, siteId: string, customerId: string | null, amountCents: number, opts: { due?: string; concept?: string } = {}) {
  const o = await merchant.call("POST", `/v1/sites/${siteId}/pos-orders`, {
    amount_cents: amountCents,
    concept: opts.concept ?? "Fiado",
    ...(customerId ? { customer_id: customerId } : {}),
    ...(opts.due ? { due_at: opts.due } : {}),
  });
  expect(o.status).toBe(201);
  return o.json.order;
}

test("la libreta: 125 + 85 = 210 anotados a la clienta, derivados de pedidos", async () => {
  const env = setup();
  const s = await store(env);
  const c = await s.merchant.call("POST", `/v1/sites/${s.siteId}/customers`, { display_name: "Chonita", contact: "55 1234 5678", note: "Vecina de la 5" });
  expect(c.status).toBe(201);
  expect(c.json.id).toMatch(/^cus_/);
  expect(c.json.outstanding_cents).toBe(0);
  const chonita = c.json.id as string;

  await fiado(s.merchant, s.siteId, chonita, 12500, { due: future(3), concept: "Despensa" });
  await fiado(s.merchant, s.siteId, chonita, 8500, { concept: "Pan y leche" });

  const list = await s.merchant.call("GET", `/v1/sites/${s.siteId}/customers`);
  expect(list.status).toBe(200);
  expect(list.json.customers).toHaveLength(1);
  expect(list.json.customers[0].outstanding_cents).toBe(21000); // 125 + 85 MXN
  expect(list.json.customers[0].open_orders).toBe(2);
  expect(list.json.customers[0].next_due_at).toBeTruthy();

  const detail = await s.merchant.call("GET", `/v1/sites/${s.siteId}/customers/${chonita}`);
  expect(detail.status).toBe(200);
  expect(detail.json.outstanding_cents).toBe(21000);
  expect(detail.json.orders).toHaveLength(2);
  expect(detail.json.orders.map((o: any) => o.total_cents).sort((a: number, b: number) => b - a)).toEqual([12500, 8500]);
});

test("fiado no es ingreso cobrado: el libro lo dice sin mover nada", async () => {
  const env = setup();
  const s = await store(env);
  const c = await s.merchant.call("POST", `/v1/sites/${s.siteId}/customers`, { display_name: "Chonita" });
  const chonita = c.json.id as string;
  await fiado(s.merchant, s.siteId, chonita, 9000);

  const sum = await s.merchant.call("GET", `/v1/sites/${s.siteId}/accounting/summary`);
  expect(sum.status).toBe(200);
  expect(sum.json.metrics.ordered_cents).toBe(9000);
  expect(sum.json.metrics.collected_confirmed_cents).toBe(0);
  expect(sum.json.metrics.collected_simulated_cents).toBe(0);
  expect(sum.json.metrics.receivable_cents).toBe(9000);

  const rec = await s.merchant.call("GET", `/v1/sites/${s.siteId}/accounting/reconcile`);
  expect(rec.json.ok).toBe(true);
  expect(rec.json.ar_mismatch_cents).toBe(0);
});

test("cancelar el fiado limpia la libreta, no la historia", async () => {
  const env = setup();
  const s = await store(env);
  const c = await s.merchant.call("POST", `/v1/sites/${s.siteId}/customers`, { display_name: "Chonita" });
  const chonita = c.json.id as string;
  const o1 = await fiado(s.merchant, s.siteId, chonita, 12500, { concept: "Despensa" });
  await fiado(s.merchant, s.siteId, chonita, 8500, { concept: "Pan" });

  const cancel = await s.merchant.call("POST", `/v1/orders/${o1.id}/cancel`, { reason: "Chonita pagó en efectivo en el momento" });
  // cancelar responde 201: la reversión contable es una entrada nueva del libro
  expect(cancel.status).toBe(201);

  const detail = await s.merchant.call("GET", `/v1/sites/${s.siteId}/customers/${chonita}`);
  expect(detail.json.outstanding_cents).toBe(8500);
  expect(detail.json.open_orders).toBe(1);
  expect(detail.json.orders).toHaveLength(2); // el historial conserva el pedido cancelado
  expect(detail.json.orders.find((o: any) => o.id === o1.id).status).toBe("CANCELLED");

  const rec = await s.merchant.call("GET", `/v1/sites/${s.siteId}/accounting/reconcile`);
  expect(rec.json.ok).toBe(true);
  expect(rec.json.ar_mismatch_cents).toBe(0);
});

test("la libreta es del comercio: la clienta ajena no existe para nadie más", async () => {
  const env = setup();
  const a = await store(env, "pancho");
  const b = await store(env, "otra");
  const c = await a.merchant.call("POST", `/v1/sites/${a.siteId}/customers`, { display_name: "Chonita" });
  const chonita = c.json.id as string;
  await fiado(a.merchant, a.siteId, chonita, 12500);

  // la tienda ajena no la ve ni la lista (404 uniforme; no filtra existencia)
  const cross = await b.merchant.call("GET", `/v1/sites/${b.siteId}/customers/${chonita}`);
  expect(cross.status).toBe(404);
  const mine = await b.merchant.call("GET", `/v1/sites/${b.siteId}/customers`);
  expect(mine.json.customers).toHaveLength(0);

  // anotar en OTRA tienda a la clienta de la primera es un error de esa tienda
  const steal = await b.merchant.call("POST", `/v1/sites/${b.siteId}/pos-orders`, { amount_cents: 100, concept: "Fiado", customer_id: chonita });
  expect(steal.status).toBe(400);

  // la tienda del otro comercio no acepta altas de terceros ni de anónimos
  const foreignCreate = await b.merchant.call("POST", `/v1/sites/${a.siteId}/customers`, { display_name: "Infiltrado" });
  expect(foreignCreate.status).toBe(404);
  const anonCreate = await env.h.anon.call("POST", `/v1/sites/${a.siteId}/customers`, { display_name: "Anónimo" });
  expect(anonCreate.status).toBe(401);

  // y las cifras originales quedan intactas
  const detail = await a.merchant.call("GET", `/v1/sites/${a.siteId}/customers/${chonita}`);
  expect(detail.json.outstanding_cents).toBe(12500);
});

test("un POS sin clienta sigue siendo una venta de mostrador normal", async () => {
  const env = setup();
  const s = await store(env);
  const o = await fiado(s.merchant, s.siteId, null, 5000, { concept: "Venta contado" });
  expect(o.customer_id).toBeNull();
  expect(o.due_at).toBeNull();
  const list = await s.merchant.call("GET", `/v1/sites/${s.siteId}/orders`);
  expect(list.json[0].customer_id).toBeNull();
});

test("la clienta queda en la bitácora y la cadena sigue verificando", async () => {
  const env = setup();
  const s = await store(env);
  const c = await s.merchant.call("POST", `/v1/sites/${s.siteId}/customers`, { display_name: "  Chonita  ", note: "  vecina  " });
  expect(c.json.display_name).toBe("Chonita");
  const o = await fiado(s.merchant, s.siteId, c.json.id, 12500, { due: future(1) });

  const ev = env.h.db
    .query("SELECT data FROM events WHERE entity = 'order' AND entity_id = ? AND type = 'order.created'")
    .get(o.id) as { data: string };
  const data = JSON.parse(ev.data);
  expect(data.customer_id).toBe(c.json.id);
  expect(data.due_at).toBeTruthy();

  const created = env.h.db
    .query("SELECT data FROM events WHERE type = 'customer.created' AND entity_id = ?")
    .get(c.json.id) as { data: string };
  expect(JSON.parse(created.data).site_id).toBe(s.siteId);

  const chain = verifyChain(env.h.db);
  expect(chain.ok).toBe(true);
});

/* ------------------------------------------------------------------ *
 * FASE 2 — abonos: el dinero real que baja la libreta, centavo a centavo.
 * El camino es el de producción: cobro → webhook firmado → verificación contra pey.
 * ------------------------------------------------------------------ */

/** publicView no expone ids internos de pey (correcto); la prueba los lee del estado real. */
const qrOf = (env: ReturnType<typeof setup>, paymentId: string) =>
  (env.h.db.query("SELECT pey_qr_id FROM order_payments WHERE id = ?").get(paymentId) as { pey_qr_id: string }).pey_qr_id;

const postHook = async (env: ReturnType<typeof setup>, hook: { headers: Headers; body: string }) => {
  const res = await env.h.app(new Request("http://t/v1/webhooks/pey", { method: "POST", headers: hook.headers, body: hook.body }));
  return { status: res.status, json: await res.json() };
};

async function customer(env: ReturnType<typeof setup>, s: Awaited<ReturnType<typeof store>>, name = "Chonita") {
  const c = await s.merchant.call("POST", `/v1/sites/${s.siteId}/customers`, { display_name: name });
  expect(c.status).toBe(201);
  return c.json.id as string;
}

async function abono(merchant: Client, orderId: string, hook: ReturnType<typeof FixturePeyClient.prototype.payQr> | unknown) {
  void merchant; void hook;
}

test("abono de 50 sobre 210: la libreta baja a 160 y nada se declara cobrado de más", async () => {
  const env = setup();
  const s = await store(env);
  const chonita = await customer(env, s);
  const o = await fiado(s.merchant, s.siteId, chonita, 21000, { concept: "Semana de despensa" });
  expect(o.balance_cents).toBe(21000);

  const p1 = await s.merchant.call("POST", `/v1/orders/${o.id}/pay`, { method: "QR", amount_cents: 5000 });
  expect(p1.status).toBe(201);
  expect(p1.json.payment.amount_cents).toBe(5000);
  const r1 = await postHook(env, env.pey.payQr(qrOf(env, p1.json.payment.id), SECRET));
  expect(r1.status).toBe(200);

  let ord = await s.merchant.call("GET", `/v1/orders/${o.id}`);
  expect(ord.json.status).toBe("OPEN"); // el abono no liquida la deuda
  expect(ord.json.paid_cents).toBe(5000);
  expect(ord.json.balance_cents).toBe(16000);

  const list = await s.merchant.call("GET", `/v1/sites/${s.siteId}/customers`);
  expect(list.json.customers[0].outstanding_cents).toBe(16000);

  const sum = await s.merchant.call("GET", `/v1/sites/${s.siteId}/accounting/summary`);
  expect(sum.json.metrics.collected_simulated_cents).toBe(5000);
  expect(sum.json.metrics.receivable_cents).toBe(16000);
  const rec = await s.merchant.call("GET", `/v1/sites/${s.siteId}/accounting/reconcile`);
  expect(rec.json.ok).toBe(true);
  expect(rec.json.ar_mismatch_cents).toBe(0);
});

test("liquidación: el resto (sin monto) cierra a Pagado, libreta 0 y recibo", async () => {
  const env = setup();
  const s = await store(env);
  const chonita = await customer(env, s);
  const o = await fiado(s.merchant, s.siteId, chonita, 21000);

  const p1 = await s.merchant.call("POST", `/v1/orders/${o.id}/pay`, { method: "QR", amount_cents: 5000 });
  const first = env.pey.payQr(qrOf(env, p1.json.payment.id), SECRET);
  await postHook(env, first);

  // sin monto explícito, el servidor cobra exactamente lo que queda: no se puede pasarse
  const p2 = await s.merchant.call("POST", `/v1/orders/${o.id}/pay`, { method: "QR" });
  expect(p2.json.payment.amount_cents).toBe(16000);
  const final = env.pey.payQr(qrOf(env, p2.json.payment.id), SECRET);
  await postHook(env, final);

  const receipt = await s.merchant.call("GET", `/v1/orders/${o.id}/receipt`);
  expect(receipt.status).toBe(200);
  expect(receipt.json.receipt.pey.transaction_id).toBe(final.transactionId);
  expect(receipt.json.receipt.settlements).toEqual([
    expect.objectContaining({ transaction_id: first.transactionId, amount_cents: 5000 }),
    expect.objectContaining({ transaction_id: final.transactionId, amount_cents: 16000 }),
  ]);

  const ord = await s.merchant.call("GET", `/v1/orders/${o.id}`);
  expect(ord.json.status).toBe("PAID");
  expect(ord.json.paid_cents).toBe(21000);
  expect(ord.json.balance_cents).toBe(0);

  const detail = await s.merchant.call("GET", `/v1/sites/${s.siteId}/customers/${chonita}`);
  expect(detail.json.outstanding_cents).toBe(0);

  const rec = await s.merchant.call("GET", `/v1/sites/${s.siteId}/accounting/reconcile`);
  expect(rec.json.ok).toBe(true);
  expect(rec.json.ar_mismatch_cents).toBe(0);
  const chain = verifyChain(env.h.db);
  expect(chain.ok).toBe(true);
});

test("el mismo webhook entregado dos veces cuenta el abono una sola vez", async () => {
  const env = setup();
  const s = await store(env);
  const chonita = await customer(env, s);
  const o = await fiado(s.merchant, s.siteId, chonita, 21000);
  const p = await s.merchant.call("POST", `/v1/orders/${o.id}/pay`, { method: "QR", amount_cents: 5000 });
  const hook = env.pey.payQr(qrOf(env, p.json.payment.id), SECRET);
  expect((await postHook(env, hook)).status).toBe(200);
  const delivered = await postHook(env, hook);
  expect(delivered.status).toBe(200);

  const ord = await s.merchant.call("GET", `/v1/orders/${o.id}`);
  expect(ord.json.paid_cents).toBe(5000);
  const sum = await s.merchant.call("GET", `/v1/sites/${s.siteId}/accounting/summary`);
  expect(sum.json.metrics.collected_simulated_cents).toBe(5000);
});

test("un cobro no puede exceder el saldo ni ser de cero centavos", async () => {
  const env = setup();
  const s = await store(env);
  const chonita = await customer(env, s);
  const o = await fiado(s.merchant, s.siteId, chonita, 21000);

  const tooMuch = await s.merchant.call("POST", `/v1/orders/${o.id}/pay`, { method: "QR", amount_cents: 21001 });
  expect(tooMuch.status).toBe(400);
  const zero = await s.merchant.call("POST", `/v1/orders/${o.id}/pay`, { method: "QR", amount_cents: 0 });
  expect(zero.status).toBe(400);
  // medio peso de abono es un abono válido: el centavo de la demo ya demostró que pey lo acepta
  const fiftyCents = await s.merchant.call("POST", `/v1/orders/${o.id}/pay`, { method: "QR", amount_cents: 50 });
  expect(fiftyCents.status).toBe(201);
});

test("QR vencido: la deuda no vence; el mismo pedido admite cobro nuevo y el tardío cae en revisión", async () => {
  const env = setup();
  const s = await store(env);
  const chonita = await customer(env, s);
  const o = await fiado(s.merchant, s.siteId, chonita, 21000);

  // cobro A de 10000 que nadie paga, y que expira (se adelanta el reloj del cobro: white-box en la expiración)
  const a = await s.merchant.call("POST", `/v1/orders/${o.id}/pay`, { method: "QR", amount_cents: 10000 });
  const paymentA = a.json.payment as { id: string };
  const past = new Date(Date.now() - 1000).toISOString();
  env.h.db.query("UPDATE order_payments SET expires_at = ? WHERE id = ?").run(past, paymentA.id);

  const refresh = await s.merchant.call("POST", `/v1/orders/${o.id}/refresh`);
  expect(refresh.status).toBe(201); // POST con efecto: 201, como el resto de la API
  expect(refresh.json.payment.status).toBe("EXPIRED");
  // venció el QR, no la deuda: la libreta sigue igual
  let detail = await s.merchant.call("GET", `/v1/sites/${s.siteId}/customers/${chonita}`);
  expect(detail.json.outstanding_cents).toBe(21000);

  // cobro B por TODO el resto sobre el MISMO pedido (T25 en vivo: el A vencido ya no bloquea)
  const b = await s.merchant.call("POST", `/v1/orders/${o.id}/pay`, { method: "QR" });
  expect(b.json.payment.amount_cents).toBe(21000);
  await postHook(env, env.pey.payQr(qrOf(env, b.json.payment.id), SECRET));
  let ord = await s.merchant.call("GET", `/v1/orders/${o.id}`);
  expect(ord.json.status).toBe("PAID");
  expect(ord.json.paid_cents).toBe(21000);

  // tarde pero con dinero real: el A que nadie canceló en el banco se paga después de cerrada
  await postHook(env, env.pey.payQr(qrOf(env, paymentA.id), SECRET));
  ord = await s.merchant.call("GET", `/v1/orders/${o.id}`);
  expect(ord.json.paid_cents).toBe(21000); // no se acredita: quedaría 31000
  const sum = await s.merchant.call("GET", `/v1/sites/${s.siteId}/accounting/summary`);
  expect(sum.json.metrics.collected_simulated_cents).toBe(21000); // ni un centavo fantasma
  const anomaly = env.h.db.query("SELECT kind FROM order_anomalies WHERE kind IN ('SURPLUS_PAYMENT','PAYMENT_AFTER_CLOSE') ORDER BY created_at DESC LIMIT 1").get() as { kind: string } | null;
  expect(anomaly?.kind).toBeTruthy();
  const rec = await s.merchant.call("GET", `/v1/sites/${s.siteId}/accounting/reconcile`);
  expect(rec.json.ok).toBe(true);
  expect(rec.json.ar_mismatch_cents).toBe(0);
});

test("un fiado con abonos asentados no se cancela a lo tonto", async () => {
  const env = setup();
  const s = await store(env);
  const chonita = await customer(env, s);
  const o = await fiado(s.merchant, s.siteId, chonita, 21000);
  const p = await s.merchant.call("POST", `/v1/orders/${o.id}/pay`, { method: "QR", amount_cents: 5000 });
  await postHook(env, env.pey.payQr(qrOf(env, p.json.payment.id), SECRET));

  const cancel = await s.merchant.call("POST", `/v1/orders/${o.id}/cancel`, { reason: "error" });
  expect(cancel.status).toBe(409);
  const detail = await s.merchant.call("GET", `/v1/sites/${s.siteId}/customers/${chonita}`);
  expect(detail.json.outstanding_cents).toBe(16000); // la libreta quedó intacta
});

test("la confirmación tardía del QR original emite el recibo aunque ya se haya renovado", async () => {
  const env = setup();
  const s = await store(env);
  const o = await fiado(s.merchant, s.siteId, null, 21000);
  const path = `/v1/orders/${o.id}`;
  const original = await s.merchant.call("POST", path + "/pay", { method: "QR" });
  const id = original.json.payment.id;
  const delayed = env.pey.payQr(qrOf(env, id), SECRET);
  env.h.db.query("UPDATE order_payments SET expires_at = ? WHERE id = ?").run(future(-1), id);
  const renewed = await s.merchant.call("POST", path + "/pay", { method: "QR" });
  expect(renewed.json.payment.id).not.toBe(id);
  await postHook(env, delayed);
  const view = await s.merchant.call("GET", path);
  expect(view.json.status).toBe("PAID");
  expect(view.json.payment.id).toBe(id);
  expect(view.json.payment.settlement.transaction_id).toBe(delayed.transactionId);
  const receipt = await s.merchant.call("GET", path + "/receipt");
  expect(receipt.status).toBe(200);
  expect(receipt.json.receipt.pey.transaction_id).toBe(delayed.transactionId);
  expect(receipt.json.receipt.settlements).toBeUndefined(); // single-payment v1 shape and hash
  await postHook(env, env.pey.payQr(qrOf(env, renewed.json.payment.id), SECRET));
  expect((await s.merchant.call("GET", path + "/receipt")).json).toEqual(receipt.json);
});

test("un ingreso en revisión conserva la deuda y permite renovar el QR vencido del mostrador", async () => {
  const env = setup();
  const s = await store(env);
  const o = await fiado(s.merchant, s.siteId, null, 21000);
  const path = `/v1/orders/${o.id}`;
  const original = await s.merchant.call("POST", path + "/pay", { method: "QR" });
  const id = original.json.payment.id;
  const mismatch = env.pey.payQr(qrOf(env, id), SECRET, { amountCents: 5000 });
  await postHook(env, mismatch);
  env.h.db.query("UPDATE order_payments SET expires_at = ? WHERE id = ?").run(future(-1), id);
  const renewed = await s.merchant.call("POST", path + "/pay", { method: "QR" });
  expect(renewed.json.payment.id).not.toBe(id);
  expect(renewed.json.balance_cents).toBe(21000);
  expect(renewed.json.payment.amount_cents).toBe(21000);
  expect(env.h.db.query("SELECT status FROM order_payments WHERE id = ?").get(id)).toEqual({ status: "EXPIRED" });
  expect(env.h.db.query("SELECT role FROM order_transactions WHERE transaction_id = ?").get(mismatch.transactionId)).toEqual({ role: "EXTRA" });
  expect(env.h.db.query("SELECT kind FROM order_anomalies WHERE order_payment_id = ?").get(id)).toEqual({ kind: "AMOUNT_MISMATCH" });
});

test("la consulta manual concilia un QR anterior del pedido cuando se pierde su notificación", async () => {
  const env = setup();
  const s = await store(env);
  const o = await fiado(s.merchant, s.siteId, null, 21000);
  const path = `/v1/orders/${o.id}`;
  const original = await s.merchant.call("POST", path + "/pay", { method: "QR" });
  const id = original.json.payment.id;
  const payment = env.pey.payQr(qrOf(env, id), SECRET); // webhook not delivered
  env.h.db.query("UPDATE order_payments SET expires_at = ? WHERE id = ?").run(future(-1), id);
  const renewed = await s.merchant.call("POST", path + "/pay", { method: "QR" });
  const ordinary = await s.merchant.call("POST", path + "/refresh");
  expect(ordinary.json.payment.id).toBe(renewed.json.payment.id);
  expect(ordinary.json.status).toBe("OPEN");
  const other = await fiado(s.merchant, s.siteId, null, 1000);
  const wrongOrder = await s.merchant.call("POST", `/v1/orders/${other.id}/refresh`, { order_payment_id: id });
  expect(wrongOrder.status).toBe(404);
  env.pey.failNext = "UNKNOWN_OUTCOME";
  const unknown = await s.merchant.call("POST", `/v1/orders/${other.id}/pay`, { method: "QR" });
  expect(unknown.json.payment.status).toBe("UNKNOWN");
  const noReference = await s.merchant.call("POST", `/v1/orders/${other.id}/refresh`, { order_payment_id: unknown.json.payment.id });
  expect(noReference.status).toBe(409);
  expect(noReference.json.error.code).toBe("PAYMENT_REFERENCE_UNAVAILABLE");
  const recovered = await s.merchant.call("POST", path + "/refresh", { order_payment_id: id });
  expect(recovered.status).toBe(201);
  expect(recovered.json.status).toBe("PAID");
  expect(recovered.json.payment.settlement.transaction_id).toBe(payment.transactionId);
  const repeat = await s.merchant.call("POST", path + "/refresh", { order_payment_id: id });
  expect(repeat.json.paid_cents).toBe(21000);
  expect(env.h.db.query("SELECT COUNT(*) AS n FROM order_transactions WHERE order_payment_id = ?").get(id)).toEqual({ n: 1 });
});

test("dos abonos en el mismo milisegundo: publicView, refreshOrder y listSiteOrders desempatan por rowid", async () => {
  const env = setup();
  const s = await store(env);
  const chonita = await customer(env, s);
  const o = await fiado(s.merchant, s.siteId, chonita, 21000);

  const p1 = await s.merchant.call("POST", `/v1/orders/${o.id}/pay`, { method: "QR", amount_cents: 5000 });
  expect(p1.status).toBe(201);
  const p1Id = p1.json.payment.id as string;
  await postHook(env, env.pey.payQr(qrOf(env, p1Id), SECRET));

  const p2 = await s.merchant.call("POST", `/v1/orders/${o.id}/pay`, { method: "QR" });
  expect(p2.status).toBe(201);
  const rows = env.h.db
    .query("SELECT id FROM order_payments WHERE order_id = ? ORDER BY rowid ASC")
    .all(o.id) as Array<{ id: string }>;
  expect(rows.length).toBe(2);
  const p2Id = rows[1]!.id;
  expect(p2Id).not.toBe(p1Id);

  // Empate determinista en el mismo milisegundo (sin , rowid DESC SQLite devuelve la primera fila insertada)
  const sameMs = "2026-12-08T12:00:00.000Z";
  env.h.db.query("UPDATE order_payments SET created_at = ? WHERE order_id = ?").run(sameMs, o.id);

  // 1. publicView debe devolver el segundo intento (16000, REQUESTED), nunca el primero (5000, CONFIRMED)
  const ord = await s.merchant.call("GET", `/v1/orders/${o.id}`);
  expect(ord.json.payment.id).toBe(p2Id);
  expect(ord.json.payment.amount_cents).toBe(16000);
  expect(ord.json.payment.status).toBe("REQUESTED");

  // 2. refreshOrder con webhook perdido sobre p2 debe consultar p2 y liquidar el pedido
  env.pey.payQr(qrOf(env, p2Id), SECRET); // pagado en pey, sin entregar webhook
  const refreshed = await s.merchant.call("POST", `/v1/orders/${o.id}/refresh`);
  expect(refreshed.status).toBe(201);
  expect(refreshed.json.status).toBe("PAID");
  expect(refreshed.json.paid_cents).toBe(21000);
  expect(refreshed.json.balance_cents).toBe(0);
  expect(refreshed.json.payment.id).toBe(p2Id);
  expect(refreshed.json.payment.status).toBe("CONFIRMED");

  // 3. listSiteOrders también desempata pedidos del mismo milisegundo (más reciente primero)
  const o2 = await fiado(s.merchant, s.siteId, chonita, 3000, { concept: "Segundo pedido" });
  env.h.db.query("UPDATE orders SET created_at = ? WHERE id IN (?, ?)").run(sameMs, o.id, o2.id);
  const listed = await s.merchant.call("GET", `/v1/sites/${s.siteId}/orders`);
  expect(listed.status).toBe(200);
  expect(listed.json[0].id).toBe(o2.id);
  expect(listed.json[1].id).toBe(o.id);
});
