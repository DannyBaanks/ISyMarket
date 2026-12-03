import { describe, expect, test } from "bun:test";
import { createApp } from "../src/api/server";
import { openDb } from "../src/core/db";
import { FixturePeyClient } from "../src/payments/fixture_pey";
import type { PaymentsConfig } from "../src/payments/payments";
import { applyBps, assertMxn, assertSafeCents, MAX_LEDGER_CENTS } from "../src/commerce/accounting";
import { validateGtin } from "../src/commerce/catalog_engine";

function setup() {
  const db = openDb(":memory:");
  const pey = new FixturePeyClient();
  const payments: PaymentsConfig = {
    mode: "fixture",
    client: pey,
    webhookSecret: "m1-secret",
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
    const ct = res.headers.get("content-type") ?? "";
    return { status: res.status, json: ct.includes("json") ? await res.json() : null, text: ct.includes("json") ? "" : await res.text() };
  };
  const auth = (token: string) => ({ authorization: `Bearer ${token}` });
  const makeMerchant = async (handle: string, slug: string) => {
    const u = (await call("POST", "/v1/users", { handle })).json;
    const prov = (await call("POST", "/v1/providers", { kind: "HUMAN", display_name: `Negocio ${handle}` }, auth(u.token))).json;
    const site = (await call("POST", "/v1/sites", { provider_id: prov.id, slug, name: `Tienda ${handle}` }, auth(u.token))).json;
    return { u, prov, site };
  };
  return { db, pey, app, call, auth, makeMerchant };
}

describe("M1: CatalogEngine gates (CAT-01..CAT-06)", () => {
  test("CAT-01: GTIN preserves leading zeros, validates GS1 checksum, allows artisanal null GTIN, and scopes SKU per merchant", async () => {
    // Valid GTIN-13 with leading zero (0012345678905) and GTIN-12 (012345678905)
    expect(validateGtin("0012345678905")).toBe("0012345678905");
    expect(validateGtin("012345678905")).toBe("012345678905");
    expect(validateGtin("7501031311309")).toBe("7501031311309"); // Pepsi 600ml MX EAN-13
    expect(validateGtin("")).toBeNull();
    expect(validateGtin(null)).toBeNull();
    expect(() => validateGtin("0012345678900")).toThrow(/checksum/);
    expect(() => validateGtin("12345")).toThrow(/8, 12, 13 or 14/);
    expect(() => validateGtin(12345678 as any)).toThrow(/string/);

    const { call, auth, makeMerchant } = setup();
    const m1 = await makeMerchant("danny", "tienda-a");
    const m2 = await makeMerchant("maria", "tienda-b");

    // Global product with leading-zero GTIN
    const gp = await call(
      "POST",
      "/v1/catalog/products",
      { gtin: "0012345678905", brand: "Pepsi", name: "Pepsi Original", variant: "Original", content_value: 600, content_unit: "ml", packaging: "botella", region: "MX" },
      auth(m1.u.token),
    );
    expect(gp.status).toBe(201);
    expect(gp.json.gtin).toBe("0012345678905");

    // Both merchants use the SAME local SKU "REF-600" and SAME GTIN with different prices — zero collision
    const o1 = await call(
      "POST",
      `/v1/sites/${m1.site.id}/offers`,
      { sku: "REF-600", name: "Pepsi 600ml", gtin: "0012345678905", price_cents: 1800, cost_cents: 1200 },
      auth(m1.u.token),
    );
    const o2 = await call(
      "POST",
      `/v1/sites/${m2.site.id}/offers`,
      { sku: "REF-600", name: "Pepsi 600ml fría", gtin: "0012345678905", price_cents: 2200 },
      auth(m2.u.token),
    );
    expect(o1.status).toBe(201);
    expect(o2.status).toBe(201);
    expect(o1.json.global_product_id).toBe(gp.json.id);
    expect(o2.json.global_product_id).toBe(gp.json.id);
    expect(o1.json.price_cents).toBe(1800);
    expect(o2.json.price_cents).toBe(2200);

    // Artisanal product without GTIN
    const art = await call(
      "POST",
      `/v1/sites/${m1.site.id}/offers`,
      { sku: "TACO-PASTOR", name: "Taco al pastor artesanal", price_cents: 2500 },
      auth(m1.u.token),
    );
    expect(art.status).toBe(201);
    expect(art.json.gtin).toBeNull();
  });

  test("CAT-02: CSV import preview validates rows, reports exceptions without mutating, and commits idempotently", async () => {
    const { call, auth, makeMerchant } = setup();
    const m = await makeMerchant("danny", "abarrotes-csv");
    const csv = [
      "clave,producto,precio,costo,codigo_barras,existencia",
      "PEPSI600,Pepsi Original 600ml,18.50,12.00,7501031311309,24",
      "TACO1,Taco artesanal,25.00,,,10",
      "MAL-GTIN,Producto malo,15.00,,7501031311300,5", // bad checksum
      "SIN-PRECIO,Producto sin precio,,,", // missing price
    ].join("\n");

    const prev = await call("POST", `/v1/sites/${m.site.id}/catalog/import/preview`, { csv }, auth(m.u.token));
    expect(prev.status).toBe(201);
    expect(prev.json.dry_run).toBe(true);
    expect(prev.json.valid_count).toBe(2);
    expect(prev.json.exception_count).toBe(2);
    // Dry run mutated nothing
    expect((await call("GET", `/v1/sites/${m.site.id}/offers`, undefined, auth(m.u.token))).json.total).toBe(0);

    // Strict commit without allow_partial fails on exceptions
    const strictFail = await call(
      "POST",
      `/v1/sites/${m.site.id}/catalog/import/commit`,
      { csv, idempotency_key: "imp-1" },
      auth(m.u.token),
    );
    expect(strictFail.status).toBe(400);

    // Partial commit imports the 2 valid rows and reports the 2 exceptions
    const c1 = await call(
      "POST",
      `/v1/sites/${m.site.id}/catalog/import/commit`,
      { csv, idempotency_key: "imp-1", allow_partial: true },
      auth(m.u.token),
    );
    expect(c1.status).toBe(201);
    expect(c1.json.created).toBe(2);
    expect(c1.json.exception_count).toBe(2);
    expect(c1.json.replayed).toBe(false);

    // Idempotent replay returns same result without duplicating or altering stock
    const c2 = await call(
      "POST",
      `/v1/sites/${m.site.id}/catalog/import/commit`,
      { csv, idempotency_key: "imp-1", allow_partial: true },
      auth(m.u.token),
    );
    expect(c2.status).toBe(201);
    expect(c2.json.replayed).toBe(true);
    expect(c2.json.import_id).toBe(c1.json.import_id);
  });

  test("CAT-03 & CAT-04: transactional anti-oversell concurrency, cancel restore, idempotent adjust, append-only movements", async () => {
    const { db, call, auth, makeMerchant } = setup();
    const m = await makeMerchant("danny", "stock-tienda");
    await call(
      "POST",
      `/v1/sites/${m.site.id}/offers`,
      { sku: "LIMITED", name: "Edición limitada", price_cents: 5000, cost_cents: 3000, track_inventory: true, stock_qty: 3 },
      auth(m.u.token),
    );
    expect((await call("POST", `/v1/sites/${m.site.id}/publish`, {}, auth(m.u.token))).status).toBe(201);

    // Fire 5 concurrent online orders for qty=1 when stock=3 => exactly 3 succeed, 2 fail with 409 OUT_OF_STOCK
    const orders = await Promise.all(
      Array.from({ length: 5 }, () => call("POST", "/v1/public/stores/stock-tienda/orders", { items: [{ sku: "LIMITED", qty: 1 }] })),
    );
    const ok = orders.filter((r) => r.status === 201);
    const out = orders.filter((r) => r.status === 409 && r.json.error.code === "OUT_OF_STOCK");
    expect(ok).toHaveLength(3);
    expect(out).toHaveLength(2);

    const offerAfter = (await call("GET", `/v1/sites/${m.site.id}/offers/LIMITED`, undefined, auth(m.u.token))).json;
    expect(offerAfter.stock_qty).toBe(0);

    // Cancel one OPEN order => restores stock to 1
    expect((await call("POST", `/v1/orders/${ok[0]!.json.order.id}/cancel`, {}, auth(m.u.token))).status).toBe(201);
    const offerRestored = (await call("GET", `/v1/sites/${m.site.id}/offers/LIMITED`, undefined, auth(m.u.token))).json;
    expect(offerRestored.stock_qty).toBe(1);

    // Idempotent stock adjustment
    const adj1 = await call(
      "POST",
      `/v1/sites/${m.site.id}/inventory/adjust`,
      { sku: "LIMITED", delta: 4, reason: "RESTOCK", idempotency_key: "restock-1" },
      auth(m.u.token),
    );
    const adj2 = await call(
      "POST",
      `/v1/sites/${m.site.id}/inventory/adjust`,
      { sku: "LIMITED", delta: 4, reason: "RESTOCK", idempotency_key: "restock-1" },
      auth(m.u.token),
    );
    expect(adj1.json.replayed).toBe(false);
    expect(adj2.json.replayed).toBe(true);
    expect((await call("GET", `/v1/sites/${m.site.id}/offers/LIMITED`, undefined, auth(m.u.token))).json.stock_qty).toBe(5);

    // Append-only trigger blocks UPDATE/DELETE on inventory_movements
    expect(() => db.query("DELETE FROM inventory_movements").run()).toThrow(/append-only/);
    expect(() => db.query("UPDATE inventory_movements SET delta = 999").run()).toThrow(/append-only/);
  }, 30_000);

  test("CAT-05 & CAT-06: cross-tenant IDOR blocked (404) and invalid currency/price rejected", async () => {
    const { call, auth, makeMerchant } = setup();
    const m1 = await makeMerchant("danny", "tienda-t1");
    const m2 = await makeMerchant("atacante", "tienda-t2");
    await call("POST", `/v1/sites/${m1.site.id}/offers`, { sku: "A1", name: "Item A1", price_cents: 1000 }, auth(m1.u.token));

    // Tenant 2 cannot read, write, adjust or import on Tenant 1's site
    expect((await call("GET", `/v1/sites/${m1.site.id}/offers`, undefined, auth(m2.u.token))).status).toBe(404);
    expect((await call("POST", `/v1/sites/${m1.site.id}/offers`, { sku: "HACK", name: "Hack", price_cents: 100 }, auth(m2.u.token))).status).toBe(404);
    expect((await call("POST", `/v1/sites/${m1.site.id}/inventory/adjust`, { sku: "A1", delta: 5, reason: "RESTOCK", idempotency_key: "x" }, auth(m2.u.token))).status).toBe(404);
    // Invalid currency rejected
    expect((await call("POST", `/v1/sites/${m1.site.id}/offers`, { sku: "USD1", name: "Bad", price_cents: 1000, currency: "USD" }, auth(m1.u.token))).status).toBe(400);
  });
});

describe("M1: AccountingEngine gates (LED-01..LED-06)", () => {
  test("LED-01: MXN minor-unit safety, overflow, currency & explicit bps rounding", () => {
    expect(assertSafeCents(1500)).toBe(1500);
    expect(() => assertSafeCents(0)).toThrow();
    expect(() => assertSafeCents(-100)).toThrow();
    expect(() => assertSafeCents(12.5)).toThrow();
    expect(() => assertSafeCents(MAX_LEDGER_CENTS + 1)).toThrow();
    expect(assertMxn("MXN")).toBe("MXN");
    expect(() => assertMxn("USD")).toThrow(/MXN/);
    // 16% IVA on $10.01 (1001 cents) = 160.16 => 160; half-away-from-zero on 125 * 5000 / 10000 = 62.5 => 63
    expect(applyBps(1001, 1600)).toBe(160);
    expect(applyBps(125, 5000)).toBe(63);
  });

  test("LED-02, LED-03, LED-04 & LED-05: balanced append-only ledger, simulated vs confirmed cash, unknown cost protection & reconciliation", async () => {
    const { db, call, auth, makeMerchant } = setup();
    const m = await makeMerchant("danny", "libro-mx");

    // SKU with known cost ($10 cost, $25 price) and SKU with unknown cost ($30 price, cost null)
    await call("POST", `/v1/sites/${m.site.id}/offers`, { sku: "KNOWN", name: "Con costo", price_cents: 2500, cost_cents: 1000 }, auth(m.u.token));
    await call("POST", `/v1/sites/${m.site.id}/offers`, { sku: "UNKNOWN", name: "Sin costo", price_cents: 3000 }, auth(m.u.token));
    await call("POST", `/v1/sites/${m.site.id}/publish`, {}, auth(m.u.token));

    // Order 1: KNOWN x2 = $50.00 (cost $20.00), settled via fixture (SIMULATED)
    const o1 = (await call("POST", "/v1/public/stores/libro-mx/orders", { items: [{ sku: "KNOWN", qty: 2 }] })).json;
    await call("POST", `/v1/orders/${o1.order.id}/pay`, { method: "QR" }, { "x-order-token": o1.order_token });
    await call("POST", `/v1/dev/fixture/orders/${o1.order.id}/pay`, {}, auth(m.u.token));

    // Summary with only KNOWN order: gross profit IS calculated ($50 - $20 = $30), simulated cash = $50, confirmed cash = $0
    const s1 = (await call("GET", `/v1/sites/${m.site.id}/accounting/summary`, undefined, auth(m.u.token))).json;
    expect(s1.metrics.ordered_cents).toBe(5000);
    expect(s1.metrics.collected_confirmed_cents).toBe(0);
    expect(s1.metrics.collected_simulated_cents).toBe(5000);
    expect(s1.metrics.receivable_cents).toBe(0);
    expect(s1.metrics.known_cogs_cents).toBe(2000);
    expect(s1.metrics.gross_profit_cents).toBe(3000);
    expect(s1.cost_coverage).toBe("COMPLETE");
    expect(s1.disclaimer).toContain("No constituye contabilidad fiscal");

    // Order 2: UNKNOWN x1 = $30.00 (stays OPEN => receivable = $30.00, gross_profit MUST be null!)
    await call("POST", "/v1/public/stores/libro-mx/orders", { items: [{ sku: "UNKNOWN", qty: 1 }] });
    const s2 = (await call("GET", `/v1/sites/${m.site.id}/accounting/summary`, undefined, auth(m.u.token))).json;
    expect(s2.metrics.ordered_cents).toBe(8000);
    expect(s2.metrics.receivable_cents).toBe(3000);
    expect(s2.metrics.gross_profit_cents).toBeNull();
    expect(s2.cost_coverage).toBe("PARTIAL");

    // Expense (idempotent replay) + compensating reversal
    const exp1 = await call("POST", `/v1/sites/${m.site.id}/accounting/expenses`, { amount_cents: 1200, memo: "=Bolsas papel", idempotency_key: "exp-1" }, auth(m.u.token));
    const exp2 = await call("POST", `/v1/sites/${m.site.id}/accounting/expenses`, { amount_cents: 1200, memo: "=Bolsas papel", idempotency_key: "exp-1" }, auth(m.u.token));
    expect(exp1.status).toBe(201);
    expect(exp2.json.replayed).toBe(true);
    expect(exp2.json.entry.id).toBe(exp1.json.entry.id);

    // Reverse expense => nets expenses back to 0; second reversal rejected with 409
    const rev1 = await call("POST", `/v1/sites/${m.site.id}/accounting/entries/${exp1.json.entry.id}/reverse`, { reason: "Error de captura", idempotency_key: "rev-1" }, auth(m.u.token));
    expect(rev1.status).toBe(201);
    const rev2 = await call("POST", `/v1/sites/${m.site.id}/accounting/entries/${exp1.json.entry.id}/reverse`, { reason: "Doble reversa", idempotency_key: "rev-2" }, auth(m.u.token));
    expect(rev2.status).toBe(409);

    // Refund on paid order
    const ref = await call("POST", `/v1/sites/${m.site.id}/accounting/refunds`, { order_id: o1.order.id, amount_cents: 500, memo: "Descuento post-venta", idempotency_key: "ref-1", simulated: true }, auth(m.u.token));
    expect(ref.status).toBe(201);

    // Reconciliation passes cleanly (AR matches open orders, every entry balanced)
    const rec = (await call("GET", `/v1/sites/${m.site.id}/accounting/reconcile`, undefined, auth(m.u.token))).json;
    expect(rec.ok).toBe(true);
    expect(rec.ar_mismatch_cents).toBe(0);
    expect(rec.unbalanced_entries).toEqual([]);

    // Append-only triggers block UPDATE/DELETE on ledger_entries & ledger_lines
    expect(() => db.query("DELETE FROM ledger_entries").run()).toThrow(/append-only/);
    expect(() => db.query("UPDATE ledger_lines SET debit_cents = 1").run()).toThrow(/append-only/);
  }, 30_000);

  test("LED-06: agent cannot mutate ledger (403), cross-tenant reads blocked (404), CSV neutralizes formula injection", async () => {
    const { call, auth, makeMerchant } = setup();
    const m1 = await makeMerchant("danny", "led-sec-1");
    const m2 = await makeMerchant("intruder", "led-sec-2");

    // Mint an agent token bound to m1's provider
    const ag = await call("POST", "/v1/tokens/agent", { label: "bot", provider_id: m1.prov.id, scopes: ["site:write"] }, auth(m1.u.token));
    expect(ag.status).toBe(201);
    // Agent CANNOT record expenses or refunds
    expect((await call("POST", `/v1/sites/${m1.site.id}/accounting/expenses`, { amount_cents: 500, memo: "bot", idempotency_key: "bot-1" }, auth(ag.json.token))).status).toBe(403);

    // Record an expense with formula payload to verify CSV escaping
    await call("POST", `/v1/sites/${m1.site.id}/accounting/expenses`, { amount_cents: 500, memo: "=HYPERLINK(\"http://evil\")", idempotency_key: "csv-1" }, auth(m1.u.token));
    const csv = await call("GET", `/v1/sites/${m1.site.id}/accounting/export.csv`, undefined, auth(m1.u.token));
    expect(csv.status).toBe(200);
    expect(csv.text).toContain("'=HYPERLINK");

    // Tenant 2 cannot read summary, entries, reconcile or export CSV of Tenant 1
    expect((await call("GET", `/v1/sites/${m1.site.id}/accounting/summary`, undefined, auth(m2.u.token))).status).toBe(404);
    expect((await call("GET", `/v1/sites/${m1.site.id}/accounting/export.csv`, undefined, auth(m2.u.token))).status).toBe(404);
  });
});
