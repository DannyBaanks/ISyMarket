import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";

const shim = readFileSync(new URL("../scripts/pages_demo_shim.js", import.meta.url), "utf8");

function start(initial?: Record<string, string>) {
  const values = new Map(Object.entries(initial || {}));
  const localStorage = { getItem: (key: string) => values.get(key) ?? null, setItem: (key: string, value: string) => values.set(key, value) };
  const location = { href: "https://demo.test/ISyMarket/", search: "" };
  const document = { baseURI: location.href };
  const window: any = { fetch: async () => new Response("{}", { status: 404 }) };
  runInNewContext(shim, { window, document, location, localStorage, URL, URLSearchParams, Response, Headers, Date, Math, JSON, Object, String, Number, Array, Uint8Array, btoa });
  const call = async (method: string, path: string, body?: unknown) => {
    const res = await window.fetch("https://demo.test" + path, { method, headers: { "content-type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) });
    return { status: res.status, json: await res.json() };
  };
  return { call, values };
}

test("Pages demo: Caja, clientela, abonos parciales y online conciliados; migra el estado anterior", async () => {
  const first = start();
  const me = await first.call("GET", "/v1/me");
  const site = (await first.call("GET", "/v1/sites")).json[0];
  expect(site).toMatchObject({ updated_at: expect.any(String), n: 1, published_version: 1 });

  const draft = await first.call("POST", `/v1/sites/${site.id}/versions`, {});
  expect(draft.json).toMatchObject({ n: 2, live: false });
  const customer = await first.call("POST", `/v1/sites/${site.id}/customers`, { display_name: "Lupe", note: "Vecina" });
  expect(customer.status).toBe(201);
  const tab = await first.call("POST", `/v1/sites/${site.id}/pos-orders`, { customer_id: customer.json.id, amount_cents: 21000, concept: "Despensa", due_at: "2026-12-20" });
  expect(tab.status).toBe(201);
  expect(tab.json.order).toMatchObject({ channel: "POS", status: "OPEN", paid_cents: 0, balance_cents: 21000 });

  const qr1 = await first.call("POST", `/v1/orders/${tab.json.order.id}/pay`, { method: "QR", amount_cents: 5000 });
  expect(qr1.json.payment).toMatchObject({ amount_cents: 5000, status: "REQUESTED", live: false });
  const settled1 = await first.call("POST", `/v1/dev/fixture/orders/${tab.json.order.id}/pay`, {});
  expect(settled1.json.order).toMatchObject({ status: "OPEN", paid_cents: 5000, balance_cents: 16000 });

  const repeated = await first.call("POST", `/v1/dev/fixture/orders/${tab.json.order.id}/pay`, {});
  expect(repeated.json.order.paid_cents).toBe(5000);
  const summary = await first.call("GET", `/v1/sites/${site.id}/accounting/summary`);
  expect(summary.json.metrics).toMatchObject({ collected_confirmed_cents: 0, collected_simulated_cents: 5000, receivable_cents: 16000 });
  const customerView = await first.call("GET", `/v1/sites/${site.id}/customers/${customer.json.id}`);
  expect(customerView.json).toMatchObject({ outstanding_cents: 16000, open_orders: 1 });
  const qr2 = await first.call("POST", `/v1/orders/${tab.json.order.id}/pay`, { amount_cents: 16000 });
  expect(qr2.json.payment.amount_cents).toBe(16000);
  const settled2 = await first.call("POST", `/v1/dev/fixture/orders/${tab.json.order.id}/pay`, {});
  expect(settled2.json.order).toMatchObject({ status: "PAID", paid_cents: 21000, balance_cents: 0 });

  expect(settled2.json.order.payments.map((p: any) => p.status)).toEqual(["CONFIRMED", "CONFIRMED"]);
  const online = await first.call("POST", "/v1/public/stores/tacos-lupe/orders", { items: [{ sku: "PASTOR", qty: 2 }] });
  expect(online.json.order.channel).toBe("ONLINE");
  const onlineQr = await first.call("POST", `/v1/orders/${online.json.order.id}/pay`, { method: "QR" });
  expect(onlineQr.json).toMatchObject({ status: "REQUESTED", amount_cents: 5000 }); // existing checkout response stays payment shaped

  const reconcile = await first.call("GET", `/v1/sites/${site.id}/accounting/reconcile`);
  expect(reconcile.json).toMatchObject({ ok: true, ar_mismatch_cents: 0 });
  expect(me.status).toBe(200);

  // Simulate persisted v1 data: older pages had no customer collection or site metadata.
  const legacy = JSON.parse(first.values.get("ism.pages_demo.v1")!);
  const damaged = structuredClone(legacy);
  damaged.orders[tab.json.order.id].payments[1].amount_cents -= 1;
  const control = start({ "ism.pages_demo.v1": JSON.stringify(damaged) });
  const deviation = await control.call("GET", `/v1/sites/${site.id}/accounting/reconcile`);
  expect(deviation.json).toMatchObject({ ok: false, ar_mismatch_cents: 1 });
  delete legacy.customers;
  delete legacy.sites[0].updated_at;
  delete legacy.sites[0].n;
  delete legacy.sites[0].published_version;
  delete legacy.sites[0].published_version_id;
  legacy.sites[0].versions = legacy.sites[0].versions.filter((v: any) => v.version === 1);
  delete legacy.sites[0].versions[0].n;
  delete legacy.sites[0].versions[0].live;
  const migrated = start({ "ism.pages_demo.v1": JSON.stringify(legacy) });
  const migratedSite = (await migrated.call("GET", "/v1/sites")).json[0];
  expect(migratedSite.versions[0]).toMatchObject({ n: 1, live: true });
  expect(migratedSite).toMatchObject({ updated_at: expect.any(String), n: 1, published_version: 1 });
  expect((await migrated.call("GET", "/v1/public/stores/tacos-lupe")).status).toBe(200);
});
