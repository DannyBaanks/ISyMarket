// Pruebas puntuales del shim de GitHub Pages (PR 29, comentario de Danny):
// la propina (§10 «¿Para el chesco?») debe conservarse en el pedido y el recibo
// tras recargar, tanto en cero como voluntaria, sin duplicar ni alterar cobros.
// Sólo cubre el shim del navegador: es fixture (live:false), nunca dinero real.
import { expect, test } from "bun:test";
import { runInNewContext } from "node:vm";

type PagesWindow = { fetch: (url: string, init?: RequestInit) => Promise<Response> };

async function pagesClient(storage: Map<string, string>): Promise<PagesWindow> {
  const location = new URL("https://example.test/ISyMarket/");
  const window: PagesWindow = { fetch: async () => new Response(null, { status: 404 }) };
  const script = await Bun.file(`${import.meta.dir}/../scripts/pages_demo_shim.js`).text();
  runInNewContext(script, {
    window, location, document: { baseURI: location.href }, URL, Headers, Response, btoa,
    localStorage: { getItem: storage.get.bind(storage), setItem: storage.set.bind(storage) },
  });
  return window;
}

const post = (w: PagesWindow, url: string, data: unknown) =>
  w.fetch(url, { method: "POST", body: JSON.stringify(data) });

test("la propina voluntaria se conserva en pedido y recibo tras recarga, sin duplicar el cobro", async () => {
  const storage = new Map<string, string>();

  // Compra con propina voluntaria.
  const w1 = await pagesClient(storage);
  const created = await (await post(w1, "/v1/public/stores/tacos-lupe/orders", { items: [{ sku: "PASTOR", qty: 1 }], tip_cents: 250 })).json();
  expect(created.order).toMatchObject({ subtotal_cents: 2500, tip_cents: 250, total_cents: 2750 });

  // Recarga (nueva ventana, mismo localStorage): el pedido conserva la propina.
  const w2 = await pagesClient(storage);
  const reloaded = await (await w2.fetch(`/v1/orders/${created.order.id}`)).json();
  expect(reloaded).toMatchObject({ tip_cents: 250, total_cents: 2750 });

  // Recibo: rechazado antes del cobro; el cobro simulado usa el total con propina.
  expect((await w2.fetch(`/v1/orders/${created.order.id}/receipt`)).status).toBe(409);
  const payment = await (await post(w2, `/v1/orders/${created.order.id}/pay`, { method: "QR" })).json();
  expect(payment).toMatchObject({ amount_cents: 2750, live: false, status: "REQUESTED" });

  // Un segundo intento de cobro no duplica el pago.
  const again = await (await post(w2, `/v1/orders/${created.order.id}/pay`, { method: "QR" })).json();
  expect(again.id).toBe(payment.id);

  // Confirmación simulada (fixture) idempotente: mismo folio, sin doble liquidación.
  const paid = await (await post(w2, `/v1/dev/fixture/orders/${created.order.id}/pay`, {})).json();
  expect(paid.order.status).toBe("PAID");
  expect(paid.order.payment.settlement.transaction_id).toBeTruthy();
  const paid2 = await (await post(w2, `/v1/dev/fixture/orders/${created.order.id}/pay`, {})).json();
  expect(paid2.order.payment.settlement.transaction_id).toBe(paid.order.payment.settlement.transaction_id);
  expect(paid2.order.paid_cents).toBe(2750);

  // El recibo final conserva la propina.
  const receipt = await (await w2.fetch(`/v1/orders/${created.order.id}/receipt`)).json();
  expect(receipt.mode).toBe("fixture_pages_demo");
  expect(receipt.order).toMatchObject({ tip_cents: 250, total_cents: 2750 });
});

test("propina en cero y omitida también persisten tras recarga", async () => {
  const storage = new Map<string, string>();
  const w1 = await pagesClient(storage);
  const zero = await (await post(w1, "/v1/public/stores/tacos-lupe/orders", { items: [{ sku: "AGUA", qty: 2 }], tip_cents: 0 })).json();
  expect(zero.order).toMatchObject({ subtotal_cents: 7000, tip_cents: 0, total_cents: 7000 });
  const omitted = await (await post(w1, "/v1/public/stores/tacos-lupe/orders", { items: [{ sku: "SUADERO", qty: 1 }] })).json();
  expect(omitted.order.tip_cents).toBe(0);

  const w2 = await pagesClient(storage);
  for (const o of [zero.order, omitted.order]) {
    const reloaded = await (await w2.fetch(`/v1/orders/${o.id}`)).json();
    expect(reloaded.tip_cents).toBe(0);
    expect(reloaded.total_cents).toBe(o.total_cents);
  }
});

test("propinas inválidas o negativas se rechazan sin crear el pedido", async () => {
  const w = await pagesClient(new Map());
  const bad = await post(w, "/v1/public/stores/tacos-lupe/orders", { items: [{ sku: "PASTOR", qty: 1 }], tip_cents: "abc" });
  expect(bad.status).toBe(400);
  const negative = await post(w, "/v1/public/stores/tacos-lupe/orders", { items: [{ sku: "PASTOR", qty: 1 }], tip_cents: -5 });
  expect(negative.status).toBe(400);
});
