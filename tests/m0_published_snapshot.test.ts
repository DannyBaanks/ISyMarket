import { describe, expect, test } from "bun:test";
import { createApp } from "../src/api/server";
import { openDb } from "../src/core/db";
import { FixturePeyClient } from "../src/payments/fixture_pey";
import type { PaymentsConfig } from "../src/payments/payments";

function setup() {
  const db = openDb(":memory:");
  const pey = new FixturePeyClient();
  const payments: PaymentsConfig = {
    mode: "fixture",
    client: pey,
    webhookSecret: "m0-secret",
    accountOwnerHandle: "danny",
    platformAuthorized: false,
    qrExpirationS: 600,
  };
  const app = createApp(db, { devSignup: true, payments });
  const call = async (method: string, path: string, body?: unknown, headers: Record<string, string> = {}) => {
    const res = await app(
      new Request("http://t" + path, {
        method,
        headers: { "content-type": "application/json", ...headers },
        body: body === undefined ? undefined : JSON.stringify(body),
      }),
    );
    return { status: res.status, json: await res.json() };
  };
  const auth = (token: string) => ({ authorization: `Bearer ${token}` });
  return { db, pey, app, call, auth };
}

describe("M0: published snapshot decoupling (draft vs published catalog & orders)", () => {
  test("draft product/price edits stay private; public catalog and online orders use published snapshot only", async () => {
    const { call, auth } = setup();
    const u = (await call("POST", "/v1/users", { handle: "danny" })).json;
    const prov = (await call("POST", "/v1/providers", { kind: "HUMAN", display_name: "Tienda M0" }, auth(u.token))).json;
    const site = (await call("POST", "/v1/sites", { provider_id: prov.id, slug: "tienda-m0", name: "Tienda v1", tagline: "Tag v1" }, auth(u.token))).json;

    // v1 products: Concha $15.00
    expect((await call("POST", `/v1/sites/${site.id}/products`, { products: [{ sku: "CONCHA", name: "Concha v1", price_cents: 1500 }] }, auth(u.token))).status).toBe(201);
    // Still DRAFT => public catalog & orders 404
    expect((await call("GET", "/v1/public/stores/tienda-m0")).status).toBe(404);
    expect((await call("POST", "/v1/public/stores/tienda-m0/orders", { items: [{ sku: "CONCHA", qty: 1 }] })).status).toBe(404);

    // Publish v1
    const pub1 = (await call("POST", `/v1/sites/${site.id}/publish`, {}, auth(u.token))).json;
    const v1Id = pub1.published_version_id as string;
    expect(v1Id).toMatch(/^ver_/);

    // Edit draft WITHOUT publishing: change price to $99.00, rename, add BOLILLO
    await call("POST", `/v1/sites/${site.id}/spec`, { name: "Tienda BORRADOR", tagline: "Tag borrador" }, auth(u.token));
    await call(
      "POST",
      `/v1/sites/${site.id}/products`,
      {
        products: [
          { sku: "CONCHA", name: "Concha BORRADOR", price_cents: 9900 },
          { sku: "BOLILLO", name: "Bolillo BORRADOR", price_cents: 500 },
        ],
      },
      auth(u.token),
    );

    // Public catalog MUST still reflect v1 (Concha $15.00, no BOLILLO, Tienda v1)
    const cat1 = (await call("GET", "/v1/public/stores/tienda-m0")).json;
    expect(cat1.name).toBe("Tienda v1");
    expect(cat1.published_version).toBe(1);
    expect(cat1.site_version_id).toBe(v1Id);
    expect(cat1.products).toHaveLength(1);
    expect(cat1.products[0]).toMatchObject({ sku: "CONCHA", name: "Concha v1", price_cents: 1500 });

    // Online order for unpublished SKU fails; online order for CONCHA uses v1 price ($15.00)
    expect((await call("POST", "/v1/public/stores/tienda-m0/orders", { items: [{ sku: "BOLILLO", qty: 1 }] })).status).toBe(400);
    const ord1 = await call("POST", "/v1/public/stores/tienda-m0/orders", { items: [{ sku: "CONCHA", qty: 2 }], expected_version_id: v1Id });
    expect(ord1.status).toBe(201);
    expect(ord1.json.order.total_cents).toBe(3000);
    expect(ord1.json.order.site_version_id).toBe(v1Id);
    expect(ord1.json.order.currency).toBe("MXN");
    expect(ord1.json.order.store.name).toBe("Tienda v1");
    expect(ord1.json.order.items[0]).toMatchObject({ sku: "CONCHA", name: "Concha v1", unit_cents: 1500, qty: 2, line_cents: 3000 });
  }, 30_000);

  test("publish v2, pay v2 order, rollback to v1: prior paid order stays immutable and PAID, new orders use v1", async () => {
    const { call, auth } = setup();
    const u = (await call("POST", "/v1/users", { handle: "danny" })).json;
    const prov = (await call("POST", "/v1/providers", { kind: "HUMAN", display_name: "Panaderia" }, auth(u.token))).json;
    const site = (await call("POST", "/v1/sites", { provider_id: prov.id, slug: "pan-m0", name: "Pan v1" }, auth(u.token))).json;

    await call("POST", `/v1/sites/${site.id}/products`, { products: [{ sku: "PAN", name: "Pan v1", price_cents: 1000 }] }, auth(u.token));
    const pub1 = (await call("POST", `/v1/sites/${site.id}/publish`, {}, auth(u.token))).json;
    const v1Id = pub1.published_version_id as string;

    // Publish v2 with price $20.00
    await call("POST", `/v1/sites/${site.id}/spec`, { name: "Pan v2" }, auth(u.token));
    await call("POST", `/v1/sites/${site.id}/products`, { products: [{ sku: "PAN", name: "Pan v2", price_cents: 2000 }] }, auth(u.token));
    const pub2 = (await call("POST", `/v1/sites/${site.id}/publish`, {}, auth(u.token))).json;
    const v2Id = pub2.published_version_id as string;
    expect(v2Id).not.toBe(v1Id);

    // Stale expected_version_id (v1Id) rejected with 409 VERSION_MISMATCH
    const stale = await call("POST", "/v1/public/stores/pan-m0/orders", { items: [{ sku: "PAN", qty: 1 }], expected_version_id: v1Id });
    expect(stale.status).toBe(409);
    expect(stale.json.error.code).toBe("VERSION_MISMATCH");

    // Create & pay order on v2 ($20.00)
    const ord2 = (await call("POST", "/v1/public/stores/pan-m0/orders", { items: [{ sku: "PAN", qty: 1 }], expected_version_id: v2Id })).json;
    expect(ord2.order.total_cents).toBe(2000);
    const pay = await call("POST", `/v1/orders/${ord2.order.id}/pay`, { method: "QR" }, { "x-order-token": ord2.order_token });
    expect(pay.status).toBe(201);
    const settled = await call("POST", `/v1/dev/fixture/orders/${ord2.order.id}/pay`, {}, auth(u.token));
    expect(settled.status).toBe(201);
    expect(settled.json.order.status).toBe("PAID");

    // Rollback to v1
    const rb = await call("POST", `/v1/sites/${site.id}/rollback`, { version_id: v1Id }, auth(u.token));
    expect(rb.status).toBe(201);

    // Paid v2 order is untouched: still PAID, $20.00, bound to v2, store name "Pan v2"
    const ord2After = (await call("GET", `/v1/orders/${ord2.order.id}`, undefined, { "x-order-token": ord2.order_token })).json;
    expect(ord2After.status).toBe("PAID");
    expect(ord2After.total_cents).toBe(2000);
    expect(ord2After.site_version_id).toBe(v2Id);
    expect(ord2After.store.name).toBe("Pan v2");

    // New orders after rollback use v1 ($10.00)
    const ord3 = (await call("POST", "/v1/public/stores/pan-m0/orders", { items: [{ sku: "PAN", qty: 1 }] })).json;
    expect(ord3.order.total_cents).toBe(1000);
    expect(ord3.order.site_version_id).toBe(v1Id);
    expect(ord3.order.store.name).toBe("Pan v1");
  }, 30_000);

  test("concurrent online orders during publish/rollback never mix prices across versions", async () => {
    const { call, auth } = setup();
    const u = (await call("POST", "/v1/users", { handle: "danny" })).json;
    const prov = (await call("POST", "/v1/providers", { kind: "HUMAN", display_name: "Conc" }, auth(u.token))).json;
    const site = (await call("POST", "/v1/sites", { provider_id: prov.id, slug: "conc-m0", name: "Conc v1" }, auth(u.token))).json;

    await call("POST", `/v1/sites/${site.id}/products`, { products: [{ sku: "A", name: "A", price_cents: 1000 }, { sku: "B", name: "B", price_cents: 2000 }] }, auth(u.token));
    const v1Id = (await call("POST", `/v1/sites/${site.id}/publish`, {}, auth(u.token))).json.published_version_id as string;

    await call("POST", `/v1/sites/${site.id}/products`, { products: [{ sku: "A", name: "A", price_cents: 1500 }, { sku: "B", name: "B", price_cents: 2500 }] }, auth(u.token));
    const v2 = (await call("POST", `/v1/sites/${site.id}/versions`, {}, auth(u.token))).json;

    // Fire publish(v2) concurrently with 20 online orders
    const tasks = [
      call("POST", `/v1/sites/${site.id}/publish`, { version_id: v2.id }, auth(u.token)),
      ...Array.from({ length: 20 }, () => call("POST", "/v1/public/stores/conc-m0/orders", { items: [{ sku: "A", qty: 1 }, { sku: "B", qty: 1 }] })),
    ];
    const results = await Promise.all(tasks);
    expect(results[0]!.status).toBe(201);
    for (const r of results.slice(1)) {
      expect(r.status).toBe(201);
      const o = r.json.order;
      // Every order must match either v1 (3000) or v2 (4000) consistently with its recorded site_version_id — never 3500!
      if (o.site_version_id === v1Id) expect(o.total_cents).toBe(3000);
      else if (o.site_version_id === v2.id) expect(o.total_cents).toBe(4000);
      else throw new Error(`unexpected version ${o.site_version_id}`);
    }
  }, 30_000);
});
