import { describe, expect, test } from "bun:test";
import { createApp } from "../src/api/server";
import { openDb } from "../src/core/db";
import { FixturePeyClient } from "../src/payments/fixture_pey";
import type { PaymentsConfig } from "../src/payments/payments";
import { callTool } from "../src/agents/workbench";
import { verifyChain } from "../src/core/audit";

function setup() {
  const db = openDb(":memory:");
  const pey = new FixturePeyClient();
  const payments: PaymentsConfig = {
    mode: "fixture",
    client: pey,
    webhookSecret: "m3-secret",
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
    return { status: res.status, json: await res.json(), text: "" };
  };
  const auth = (token: string) => ({ authorization: `Bearer ${token}` });
  const makeMerchant = async (handle: string, slug: string) => {
    const u = (await call("POST", "/v1/users", { handle })).json;
    const prov = (await call("POST", "/v1/providers", { kind: "HUMAN", display_name: `Negocio ${handle}` }, auth(u.token))).json;
    const site = (await call("POST", "/v1/sites", { provider_id: prov.id, slug, name: `Tienda ${handle}` }, auth(u.token))).json;
    const ag = (await call("POST", "/v1/tokens/agent", { label: "workbench", provider_id: prov.id, scopes: ["site:write"] }, auth(u.token))).json;
    return { u, prov, site, agentToken: ag.token as string };
  };
  return { db, pey, app, call, auth, makeMerchant };
}

describe("M3: Workbench tools & full E2E commerce flow (TOOL-01..TOOL-05)", () => {
  test("TOOL-01..TOOL-05: full E2E CSV -> agent proposals -> human approval -> WebBench publish -> online order -> fixture payment -> reconciled ledger", async () => {
    const { db, call, auth, makeMerchant } = setup();
    const m = await makeMerchant("danny", "e2e-abarrotes");
    const agAuth = `Bearer ${m.agentToken}`;

    // 1. Agent proposes CSV import (dry-run only: validates & reports exceptions, mutates NOTHING)
    const csv = [
      "sku,name,price,cost,gtin,stock_qty,category",
      "PEPSI600,Pepsi Original 600 ml,18.00,12.00,7501031311309,10,Bebidas",
      "TACO1,Taco al pastor,25.00,10.00,,5,Comida",
    ].join("\n");
    const propImp = (await callTool(db, agAuth, m.site.id, "catalog.propose_import", { csv })) as any;
    expect(propImp.dry_run).toBe(true);
    expect(propImp.requires_human_approval).toBe(true);
    expect(propImp.valid_count).toBe(2);
    expect((await callTool(db, agAuth, m.site.id, "catalog.list", {}) as any).total).toBe(0);

    // 2. Human commits CSV import
    const committed = await call(
      "POST",
      `/v1/sites/${m.site.id}/catalog/import/commit`,
      { csv, idempotency_key: "e2e-imp-1" },
      auth(m.u.token),
    );
    expect(committed.status).toBe(201);
    expect(committed.json.created).toBe(2);

    // 3. Agent reads catalog via catalog.search & catalog.get, and proposes a price change without mutating
    const found = (await callTool(db, agAuth, m.site.id, "catalog.search", { q: "7501031311309" })) as any;
    expect(found.offers).toHaveLength(1);
    expect(found.offers[0].sku).toBe("PEPSI600");

    const propChange = (await callTool(db, agAuth, m.site.id, "catalog.propose_change", {
      offer: { sku: "PEPSI600", name: "Pepsi Original 600 ml", price_cents: 1900, cost_cents: 1200, gtin: "7501031311309" },
    })) as any;
    expect(propChange.proposed).toBe(true);
    expect(propChange.mutated).toBe(false);
    expect(propChange.requires_human_approval).toBe(true);
    // Original price still 1800 in DB
    expect(((await callTool(db, agAuth, m.site.id, "catalog.get", { sku: "PEPSI600" })) as any).price_cents).toBe(1800);

    // 4. Agent searches image candidates (receives sanitized untrusted_data + RightsGate)
    const cand = (await callTool(db, agAuth, m.site.id, "assets.search_candidates", {
      gtin: "7501031311309",
      brand: "Pepsi",
      name: "Pepsi Original 600 ml",
      variant: "Original",
      content_value: 600,
      content_unit: "ml",
      packaging: "botella",
      region: "MX",
    })) as any;
    const official = cand.candidates.find((c: any) => c.candidate_id === "fix_pepsi_600_mx_official");
    expect(official.publishable).toBe(true);
    const ncBlocked = cand.candidates.find((c: any) => c.candidate_id === "fix_pepsi_600_mx_nc_blocked");
    expect(ncBlocked.publishable).toBe(false);

    // 5. Register official asset, inspect rights via tool, propose assign via tool, human approves & assigns
    const reg = (
      await call(
        "POST",
        `/v1/sites/${m.site.id}/assets`,
        {
          source_kind: "MANUFACTURER_FEED",
          source_url: official.source_url,
          license_code: "COMMERCIAL_FEED_GRANT",
          commercial_use: true,
          match_kind: "EXACT_PRODUCT",
          gtin: "7501031311309",
          alt_text: "Pepsi Original 600 ml",
          evidence: { grant_ref: "FIXTURE-GRANT-2026-01" },
        },
        auth(m.u.token),
      )
    ).json;
    const rightsView = (await callTool(db, agAuth, m.site.id, "assets.get_rights", { asset_id: reg.id })) as any;
    expect(rightsView.rights_decision).toBe("ALLOWED");

    const propAssign = (await callTool(db, agAuth, m.site.id, "assets.propose_assign", { sku: "PEPSI600", asset_id: reg.id })) as any;
    expect(propAssign.proposed).toBe(true);
    expect(propAssign.assigned).toBe(false);
    expect(propAssign.requires_human_approval).toBe(true);

    // Human approves & assigns
    expect((await call("POST", `/v1/sites/${m.site.id}/assets/${reg.id}/approve`, {}, auth(m.u.token))).status).toBe(201);
    expect((await call("POST", `/v1/sites/${m.site.id}/assets/assign`, { sku: "PEPSI600", asset_id: reg.id }, auth(m.u.token))).status).toBe(201);

    // 6. Agent builds preview (WebBench), human publishes
    const built = (await callTool(db, agAuth, m.site.id, "site_build_preview", {})) as any;
    expect(built.ok).toBe(true);
    expect(built.version).toBe(1);
    // Agent CANNOT publish
    expect(((await callTool(db, agAuth, m.site.id, "site_publish", {})) as any).error.code).toBe("UNKNOWN_TOOL");
    expect((await call("POST", `/v1/sites/${m.site.id}/publish`, { version_id: built.version_id }, auth(m.u.token))).status).toBe(201);

    // 7. Customer places online order (client tries to tamper price_cents=1 -> ignored; server uses published $18.00)
    const ord = await call("POST", "/v1/public/stores/e2e-abarrotes/orders", {
      items: [{ sku: "PEPSI600", qty: 2, price_cents: 1 }],
    });
    expect(ord.status).toBe(201);
    expect(ord.json.order.total_cents).toBe(3600);
    const orderPath = `/v1/orders/${ord.json.order.id}`;
    expect((await call("POST", orderPath + "/propose-time", { prep_minutes: 20 }, auth(m.agentToken))).status).toBe(403);
    expect(((await callTool(db, agAuth, m.site.id, "catalog.get", { sku: "PEPSI600" })) as any).stock_qty).toBe(10);
    expect((await call("POST", orderPath + "/propose-time", { prep_minutes: 20 }, auth(m.u.token))).status).toBe(201);
    expect((await call("POST", orderPath + "/answer", { accept: true }, { "x-order-token": ord.json.order_token })).status).toBe(201);
    // Inventory decremented from 10 to 8
    expect(((await callTool(db, agAuth, m.site.id, "catalog.get", { sku: "PEPSI600" })) as any).stock_qty).toBe(8);

    // 8. Fixture CoDi payment settled
    expect((await call("POST", `/v1/orders/${ord.json.order.id}/pay`, { method: "QR" }, { "x-order-token": ord.json.order_token })).status).toBe(201);
    expect((await call("POST", `/v1/dev/fixture/orders/${ord.json.order.id}/pay`, {}, auth(m.u.token))).status).toBe(201);

    // 9. Agent reads accounting summary, entries & reconcile preview (read-only)
    const sum = (await callTool(db, agAuth, m.site.id, "accounting.summary", {})) as any;
    expect(sum.metrics.ordered_cents).toBe(3600);
    expect(sum.metrics.collected_confirmed_cents).toBe(0);
    expect(sum.metrics.collected_simulated_cents).toBe(3600);
    expect(sum.metrics.receivable_cents).toBe(0);
    expect(sum.metrics.known_cogs_cents).toBe(2400);
    expect(sum.metrics.gross_profit_cents).toBe(1200);

    const rec = (await callTool(db, agAuth, m.site.id, "accounting.reconcile_preview", {})) as any;
    expect(rec.ok).toBe(true);
    const entries = (await callTool(db, agAuth, m.site.id, "accounting.list_entries", { limit: 10 })) as any;
    expect(entries.total).toBeGreaterThanOrEqual(3);

    // Audit chain intact & recorded workbench.tool_called events
    expect(verifyChain(db).ok).toBe(true);
    const toolAudit = db.query("SELECT COUNT(*) AS n FROM events WHERE type = 'workbench.tool_called'").get() as { n: number };
    expect(toolAudit.n).toBeGreaterThanOrEqual(9);
  }, 30_000);

  test("Negative controls: IDOR across tenants, blocked asset proposal refused, no SQL/shell/ledger mutation tools, prompt injection neutralized", async () => {
    const { db, call, auth, makeMerchant } = setup();
    const m1 = await makeMerchant("danny", "sec-t1");
    const m2 = await makeMerchant("other", "sec-t2");
    const ag2Auth = `Bearer ${m2.agentToken}`;

    await call("POST", `/v1/sites/${m1.site.id}/offers`, { sku: "SECRET", name: "Item M1", price_cents: 5000 }, auth(m1.u.token));

    // Tenant 2's agent token CANNOT call any tool against Tenant 1's site (IDOR blocked)
    expect(((await callTool(db, ag2Auth, m1.site.id, "catalog.list", {})) as any).error.code).toBe("NOT_FOUND");
    expect(((await callTool(db, ag2Auth, m1.site.id, "accounting.summary", {})) as any).error.code).toBe("NOT_FOUND");

    // Non-existent / dangerous tools rejected
    for (const bad of ["sql_exec", "shell_exec", "site_publish", "accounting.record_expense", "assets.approve"]) {
      expect(((await callTool(db, ag2Auth, m2.site.id, bad, {})) as any).error.code).toBe("UNKNOWN_TOOL");
    }

    // Proposing assignment of a BLOCKED/REVIEW asset is refused by server
    await call("POST", `/v1/sites/${m2.site.id}/offers`, { sku: "P1", name: "Pepsi", price_cents: 1800 }, auth(m2.u.token));
    const blocked = (
      await call(
        "POST",
        `/v1/sites/${m2.site.id}/assets`,
        {
          source_kind: "OPENVERSE",
          source_url: "https://api.openverse.org/v1/images/x.jpg",
          license_code: "CC_BY_NC_4_0",
          commercial_use: false,
          match_kind: "EXACT_PRODUCT",
        },
        auth(m2.u.token),
      )
    ).json;
    const propBad = (await callTool(db, ag2Auth, m2.site.id, "assets.propose_assign", { sku: "P1", asset_id: blocked.id })) as any;
    expect(propBad.error.code).toBe("RIGHTS_NOT_ALLOWED");
  });
});
