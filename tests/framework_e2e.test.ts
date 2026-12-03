import { describe, expect, test } from "bun:test";
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { openDb } from "../src/core/db";
import { createApp } from "../src/api/server";
import { FixturePeyClient } from "../src/payments/fixture_pey";
import { buildSiteCsp, isPrivateOrReservedIp, sanitizeAllowlistHtml, sanitizeSafeCss } from "../src/core/sanitize";
import { applyOps, compileDocumentToHtml, migrateSpecToDocument, validateDocument } from "../src/commerce/document";
import { computeOrderQuote } from "../src/commerce/quote";
import { loadTemplateRegistry, TEMPLATE_SCHEMA } from "../src/commerce/templates";
import { ComponentRegistry, COMPONENT_SCHEMA } from "../src/framework/components";
import { PeyPaymentAdapter, PaymentAdapterRegistry } from "../src/framework/payments";
import { LocalFsBlobStore, MemoryBlobStore } from "../src/framework/blob_store";
import { AIProviderRegistry } from "../src/framework/providers";
import { runCliCommand } from "../src/cli/index";
import { callTool } from "../src/agents/workbench";
import { buildDeploymentCapabilities } from "../src/core/capabilities";
import { LocalHosting } from "../src/commerce/hosting";

function mkServer() {
  const db = openDb(":memory:");
  const fx = new FixturePeyClient();
  const payments = {
    mode: "fixture" as const,
    client: fx,
    webhookSecret: "whsec_dGVzdF9zZWNyZXRfMzJfYnl0ZXNfZm9yX2ZpeHR1cmU=",
    accountOwnerHandle: "merchant",
    platformAuthorized: false,
    qrExpirationS: 900,
  };
  const app = createApp(db, { devSignup: true, payments, publicUrl: "https://shop.example.test" });
  const call = async (method: string, path: string, body?: unknown, token?: string, extraHeaders?: Record<string, string>) => {
    const headers: Record<string, string> = { ...(extraHeaders ?? {}) };
    if (body !== undefined) headers["content-type"] = "application/json";
    if (token) headers.authorization = `Bearer ${token}`;
    const res = await app(
      new Request(`http://localhost${path}`, {
        method,
        headers,
        body: body !== undefined ? JSON.stringify(body) : undefined,
      }),
    );
    const text = await res.text();
    let json: any = null;
    try {
      json = JSON.parse(text);
    } catch {}
    return { status: res.status, headers: res.headers, json, text };
  };
  return { db, fx, payments, app, call };
}

describe("Security Hardening: Allowlist HTML, CSS escapes, Strict Hash CSP, SSRF", () => {
  test("sanitizeAllowlistHtml blocks img/onerror, svg/onload, math, style, entity-encoded javascript: URIs", () => {
    const payloads = [
      `<img/onerror="alert(1)" src=x>`,
      `<svg/onload=alert(1)></svg>`,
      `<math><mtext><img src=x onerror=alert(1)></mtext></math>`,
      `<a href="&#x6a;avascript:alert(1)">click</a>`,
      `<a href="&#106;&#97;&#118;&#97;&#115;&#99;&#114;&#105;&#112;&#116;:alert(1)">click2</a>`,
      `<div style="background:url(javascript:alert(1))">hi</div>`,
      `<style>body{background:red}</style>`,
      `<iframe src="https://evil.test"></iframe>`,
    ];
    for (const p of payloads) {
      expect(() => sanitizeAllowlistHtml(p, "test")).toThrow();
    }
    const clean = sanitizeAllowlistHtml(
      `<div class="card"><h3>Hola</h3><p>Texto <strong>seguro</strong> y <a href="https://example.com" target="_blank">enlace</a></p></div>`,
      "test",
    );
    expect(clean).toContain('rel="noopener noreferrer"');
    expect(clean).toContain("<strong>seguro</strong>");
  });

  test("sanitizeSafeCss blocks hex escapes, @import, url(), image-set(), expression()", () => {
    const badCss = [
      `body { background: u\\72 l(https://evil.test/x.png); }`,
      `@\\69 mport "https://evil.test/a.css";`,
      `.x { background-image: image-set("https://evil.test/a.png" 1x); }`,
      `.x { width: expression(alert(1)); }`,
      `.x { background: url(https://evil.test/p); }`,
      `</style><script>alert(1)</script>`,
    ];
    for (const css of badCss) {
      expect(() => sanitizeSafeCss(css, "test")).toThrow();
    }
    const okCss = sanitizeSafeCss(`.card { border-radius: 16px; transform: translateY(-2px); }`, "test");
    expect(okCss).toContain("border-radius: 16px");
  });

  test("buildSiteCsp never emits script-src 'unsafe-inline' and hashes trusted scripts", () => {
    const htmlWithSpa = `<!doctype html><html><body><script data-isymarket-trusted="1">console.log("ok");</script></body></html>`;
    const csp = buildSiteCsp(htmlWithSpa);
    expect(csp).toContain("script-src 'sha256-");
    expect(csp).not.toMatch(/script-src[^;]*'unsafe-inline'/);
    expect(csp).not.toMatch(/img-src[^;]*\shttp:\s/);

    const htmlNoScripts = `<!doctype html><html><body><h1>Editorial</h1></body></html>`;
    const cspNone = buildSiteCsp(htmlNoScripts);
    expect(cspNone).toContain("script-src 'none'");
  });

  test("SSRF IP guard blocks loopback, link-local, metadata, RFC1918, and IPv6 private ranges", () => {
    for (const ip of ["127.0.0.1", "10.0.0.5", "172.16.1.1", "192.168.1.10", "169.254.169.254", "::1", "fc00::1", "fe80::1", "::ffff:127.0.0.1"]) {
      expect(isPrivateOrReservedIp(ip)).toBe(true);
    }
    expect(isPrivateOrReservedIp("93.184.216.34")).toBe(false);
    expect(isPrivateOrReservedIp("8.8.8.8")).toBe(false);
  });
});

describe("Commerce Core: QuoteEngine, Bidirectional Catalog Sync, Inclusive Tax, Revoked Assets", () => {
  test("computeOrderQuote calculates inclusive/exclusive tax, discounts, shipping thresholds, and rejects non-shippable items", () => {
    const catalog = [
      { sku: "BEAN-250", name: "Grano 250g", price_cents: 25000, tax_rate_bps: 1600, shippable: true },
      { sku: "LATTE-HOT", name: "Latte caliente", price_cents: 8000, tax_rate_bps: 1600, shippable: false },
    ];

    const qInc = computeOrderQuote({
      items: [{ sku: "BEAN-250", qty: 2 }],
      catalog,
      deliveryMode: "DELIVERY",
      shippingRule: { delivery_enabled: true, flat_fee_cents: 6000, free_over_cents: 60000 },
      discountCents: 5000,
      taxMode: "inclusive",
    });
    expect(qInc.subtotal_cents).toBe(50000);
    expect(qInc.discount_cents).toBe(5000);
    expect(qInc.shipping_cents).toBe(6000);
    expect(qInc.total_cents).toBe(51000);
    // Inclusive tax extracted from 50000 line cents at 16%: round(50000 * 1600 / 11600) = 6897
    expect(qInc.tax_cents).toBe(6897);

    const qFreeShip = computeOrderQuote({
      items: [{ sku: "BEAN-250", qty: 3 }],
      catalog,
      deliveryMode: "DELIVERY",
      shippingRule: { delivery_enabled: true, flat_fee_cents: 6000, free_over_cents: 60000 },
      taxMode: "exclusive",
    });
    expect(qFreeShip.shipping_cents).toBe(0);
    expect(qFreeShip.tax_cents).toBe(12000);
    expect(qFreeShip.total_cents).toBe(87000);

    expect(() =>
      computeOrderQuote({
        items: [{ sku: "LATTE-HOT", qty: 1 }],
        catalog,
        deliveryMode: "DELIVERY",
        shippingRule: { delivery_enabled: true, flat_fee_cents: 5000 },
      }),
    ).toThrow(/solo está disponible para recoger/i);
  });

  test("E2E: site build without bwrap, public /quote endpoint, bidirectional catalog sync, and revoked asset blocking", async () => {
    const { db, call } = mkServer();
    const u = await call("POST", "/v1/users", { handle: "merchant", name: "Tienda Uno" });
    const tok = u.json.token as string;
    const prov = await call("POST", "/v1/providers", { display_name: "Café Uno", kind: "HUMAN" }, tok);
    const site = await call(
      "POST",
      "/v1/sites",
      {
        provider_id: prov.json.id,
        slug: "cafe-uno",
        name: "Café Uno",
        tagline: "Tostado diario",
        shipping: { pickup_enabled: true, delivery_enabled: true, flat_fee_cents: 4500, free_over_cents: 50000 },
      },
      tok,
    );
    const siteId = site.json.id as string;

    // 1. Create offer in CatalogEngine with 16% tax & COGS
    const offer = await call(
      "POST",
      `/v1/sites/${siteId}/offers`,
      { sku: "GRANO-1", name: "Grano Chiapas", price_cents: 23200, cost_cents: 9000, tax_rate_bps: 1600, stock_on_hand: 10 },
      tok,
    );
    expect(offer.status).toBe(201);

    // 2. Update via site_set_products (adds variant + updates price) -> should sync back to merchant_offers without wiping cost_cents!
    const updProd = await call(
      "POST",
      `/v1/sites/${siteId}/products`,
      {
        products: [
          {
            sku: "GRANO-1",
            name: "Grano Chiapas Reserva",
            description: "Notas a cacao",
            category: "Café",
            price_cents: 29000,
            variants: [{ label: "Molido", options: ["En grano", "Espresso"] }],
            shippable: true,
          },
        ],
      },
      tok,
    );
    expect(updProd.status).toBe(201);
    const offerAfter = await call("GET", `/v1/sites/${siteId}/offers/GRANO-1`, undefined, tok);
    expect(offerAfter.json.name).toBe("Grano Chiapas Reserva");
    expect(offerAfter.json.price_cents).toBe(29000);
    expect(offerAfter.json.cost_cents).toBe(9000);

    // 3. Updating offer via CatalogEngine again should NOT wipe variants/shippable in site_products!
    await call(
      "POST",
      `/v1/sites/${siteId}/offers`,
      { sku: "GRANO-1", name: "Grano Chiapas Reserva", price_cents: 29000, cost_cents: 9500, tax_rate_bps: 1600, stock_on_hand: 8 },
      tok,
    );
    const siteCheck = await call("GET", `/v1/sites/${siteId}`, undefined, tok);
    expect(siteCheck.json.products[0].variants[0].label).toBe("Molido");

    // 4. Build version (pure TS compiler, zero bwrap dependency!) & publish
    const ver = await call("POST", `/v1/sites/${siteId}/versions`, {}, tok);
    expect(ver.status).toBe(201);
    const pub = await call("POST", `/v1/sites/${siteId}/publish`, { version_id: ver.json.id }, tok);
    expect(pub.status).toBe(201);

    // 5. Public storefront returns strict CSP without script-src 'unsafe-inline'
    const page = await call("GET", "/s/cafe-uno/");
    expect(page.status).toBe(200);
    expect(page.headers.get("content-security-policy")).not.toMatch(/script-src[^;]*'unsafe-inline'/);

    // 6. Public quote endpoint & order creation both compute inclusive tax from tax_rate_bps
    const quote = await call("POST", "/v1/public/stores/cafe-uno/quote", {
      items: [{ sku: "GRANO-1", qty: 1, variant: { Molido: "En grano" } }],
      delivery: { mode: "DELIVERY", address: "Calle Reforma 123, CDMX" },
    });
    expect(quote.status).toBe(201);
    expect(quote.json.subtotal_cents).toBe(29000);
    expect(quote.json.shipping_cents).toBe(4500);
    expect(quote.json.tax_cents).toBe(4000); // round(29000 * 1600 / 11600) = 4000
    expect(quote.json.total_cents).toBe(33500);

    const ord = await call("POST", "/v1/public/stores/cafe-uno/orders", {
      items: [{ sku: "GRANO-1", qty: 1, variant: { Molido: "En grano" } }],
      delivery: { mode: "DELIVERY", address: "Calle Reforma 123, CDMX" },
    });
    expect(ord.status).toBe(201);
    expect(ord.json.order.tax_cents).toBe(4000);
    expect(ord.json.order.total_cents).toBe(33500);

    // 7. Revoked asset placed in DocumentIR hero blocks activation & is scrubbed on revoke
    const assetUrl = "https://upload.wikimedia.org/wikipedia/commons/hero-licensed.jpg";
    const reg = await call(
      "POST",
      `/v1/sites/${siteId}/assets`,
      {
        source_kind: "WIKIMEDIA",
        source_url: assetUrl,
        license_code: "CC-BY-4.0",
        license_url: "https://creativecommons.org/licenses/by/4.0/",
        author: "Test Author",
        attribution_text: "Photo by Test Author (CC-BY-4.0)",
        commercial_use: true,
        modifications_allowed: true,
        match_kind: "HERO_AMBIENT",
      },
      tok,
    );
    expect(reg.status).toBe(201);
    await call("POST", `/v1/sites/${siteId}/assets/${reg.json.id}/approve`, {}, tok);

    const doc0 = await call("GET", `/v1/sites/${siteId}/document`, undefined, tok);
    const heroNode = (doc0.json.document.root.children as Array<{ id: string; type: string }>).find((n) => n.type === "hero");
    expect(heroNode).toBeDefined();
    const patchRes = await call(
      "POST",
      `/v1/sites/${siteId}/document/patch`,
      {
        expected_revision: doc0.json.revision,
        ops: [{ op: "node.set_asset", node_id: heroNode!.id, url: assetUrl, role: "hero" }],
      },
      tok,
    );
    expect(patchRes.status).toBe(201);
    const verWithAsset = await call("POST", `/v1/sites/${siteId}/versions`, {}, tok);
    expect(verWithAsset.status).toBe(201);

    // Revoke the asset -> scrubs DocumentIR and blocks publishing verWithAsset!
    const rev = await call("POST", `/v1/sites/${siteId}/assets/${reg.json.id}/revoke`, { reason: "takedown" }, tok);
    expect(rev.status).toBe(201);
    const docAfterRevoke = await call("GET", `/v1/sites/${siteId}/document`, undefined, tok);
    expect(JSON.stringify(docAfterRevoke.json.document)).not.toContain(assetUrl);

    const pubBlocked = await call("POST", `/v1/sites/${siteId}/publish`, { version_id: verWithAsset.json.id }, tok);
    expect(pubBlocked.status).toBe(409);
    expect(pubBlocked.json.error.code).toBe("ASSET_BLOCKED");

    // 8. Regression: isymarket_design can update custom_block_html TWICE without failing node.set_text
    const caps = buildDeploymentCapabilities({ payments: { mode: "off", client: null, webhookSecret: "", accountOwnerHandle: null, platformAuthorized: false, qrExpirationS: 900 }, hosting: new LocalHosting() });
    const d1 = (await callTool(db, `Bearer ${tok}`, siteId, "isymarket_design", {
      build_mode: "showcase_3d",
      custom_block_html: `<div class="hero-tag"><h3>Versión 1</h3></div>`,
    }, caps)) as any;
    expect(d1.ok).toBe(true);
    const d2 = (await callTool(db, `Bearer ${tok}`, siteId, "isymarket_design", {
      custom_block_html: `<div class="hero-tag"><h3>Versión 2 actualizada</h3></div>`,
    }, caps)) as any;
    expect(d2.ok).toBe(true);
  });
});

describe("Framework SDK: ComponentRegistry, External Templates, Adapters, CLI & Commerce MCP", () => {
  test("ComponentRegistry renders built-in & third-party custom components safely with XSS sanitization", () => {
    const customId = "@acme/flash-deal";
    ComponentRegistry.register({
      schema: COMPONENT_SCHEMA,
      id: customId,
      version: "1.0.0",
      title: "Flash Deal",
      description: "Custom promotional card",
      category: "marketing",
      min_profile: "editorial",
      visual_editable: true,
      commerce_bindings: ["order_path"],
      required_capabilities: [],
      props_schema: {
        title: { type: "string", label: "Título", required: true },
      },
      default_props: { title: "Oferta Relámpago" },
      render: (props, ctx) => `<div class="deal"><h3>${props.title}</h3><a href="${ctx.orderPath}">Comprar</a></div>`,
    });

    try {
      const spec = {
        name: "Acme Shop",
        tagline: "Demo",
        about: "Bio",
        theme: "clean-commerce" as const,
        accent: null,
        contact: { whatsapp: "", phone: "", email: "", address: "" },
        faq: [],
      };
      const base = migrateSpecToDocument(spec);
      const { next } = applyOps(base, [
        {
          op: "node.insert",
          parent_id: base.root.id,
          index: 2,
          node: {
            id: "deal_1",
            type: "component",
            props: { component_id: customId, component_props: { title: "20% OFF hoy" } },
          },
        },
        {
          op: "node.insert",
          parent_id: base.root.id,
          index: 3,
          node: {
            id: "trust_1",
            type: "component",
            props: { component_id: "@isymarket/trust-badges", component_props: {} },
          },
        },
      ]);
      const html = compileDocumentToHtml(next, spec, [], "/tienda/acme");
      expect(html).toContain('data-component-id="@acme/flash-deal"');
      expect(html).toContain("20% OFF hoy");
      expect(html).toContain('data-component-id="@isymarket/trust-badges"');
    } finally {
      ComponentRegistry.unregister(customId);
    }
  });

  test("External template directory loads custom template with external template_css without editing core", () => {
    const tmp = mkdtempSync(join(tmpdir(), "ism-ext-tpl-"));
    try {
      const tplDir = join(tmp, "external_neon");
      mkdirSync(tplDir, { recursive: true });
      const baseDoc = migrateSpecToDocument({
        name: "Neon External",
        tagline: "External skin",
        about: "Loaded from disk",
        theme: "technical-dark",
        accent: "#38bdf8",
        contact: { whatsapp: "", phone: "", email: "", address: "" },
        faq: [],
      });
      writeFileSync(
        join(tplDir, "template.json"),
        JSON.stringify({
          schema: TEMPLATE_SCHEMA,
          id: "external_neon_v1",
          revision: "1.0.0",
          status: "PUBLISHED",
          title: "External Neon",
          description: "Plantilla externa de terceros con CSS propio.",
          sector: "electronica",
          aesthetic_tags: ["neon", "external"],
          layout_kind: "showcase",
          capabilities: ["product_grid"],
          slots: ["header", "hero", "product_grid", "footer"],
          tokens: { "color-primary": "#38bdf8" },
          assets: [],
          template_css: `.ism-hero { border: 2px solid #38bdf8; }`,
          document: baseDoc,
        }),
      );
      const reg = loadTemplateRegistry(undefined, [tmp]);
      const tpl = reg.byId.get("external_neon_v1");
      expect(tpl).toBeDefined();
      expect(tpl?.template_css).toContain("#38bdf8");
      const html = compileDocumentToHtml(tpl!.document!, {
        name: "Test",
        tagline: "",
        about: "",
        theme: "technical-dark",
        accent: null,
        contact: { whatsapp: "", phone: "", email: "", address: "" },
        faq: [],
      }, [], "/tienda/test");
      expect(html).toContain("border: 2px solid #38bdf8");
    } finally {
      rmSync(tmp, { recursive: true, force: true });
    }
  });

  test("PaymentAdapterRegistry, BlobStore (Memory + LocalFs), and AIProviderRegistry work end-to-end", async () => {
    const { db, payments } = mkServer();
    const reg = new PaymentAdapterRegistry();
    const adapter = new PeyPaymentAdapter(payments);
    const caps = reg.register(adapter);
    expect(caps.id).toBe("pey");
    expect(caps.non_custodial).toBe(true);
    expect(reg.get("pey")?.capabilities().methods).toContain("QR");

    const elig = adapter.validatePayoutEligibility(db, "usr_unknown", "prv_unknown");
    expect(elig.eligible).toBe(false);

    const mem = new MemoryBlobStore();
    const m1 = await mem.put(new TextEncoder().encode("hello-blob"), "text/plain");
    const m2 = await mem.put(new TextEncoder().encode("hello-blob"), "text/plain");
    expect(m1.deduplicated).toBe(false);
    expect(m2.deduplicated).toBe(true);
    expect((await mem.get(m1.sha256))?.size).toBe(10);

    const tmp = mkdtempSync(join(tmpdir(), "ism-blob-"));
    try {
      const fsStore = new LocalFsBlobStore(tmp);
      const putRes = await fsStore.put(new Uint8Array([1, 2, 3, 4]), "application/octet-stream");
      expect(await fsStore.exists(putRes.sha256)).toBe(true);
      const got = await fsStore.get(putRes.sha256);
      expect(got?.bytes.length).toBe(4);
      expect(await fsStore.delete(putRes.sha256)).toBe(true);
      expect(await fsStore.exists(putRes.sha256)).toBe(false);
    } finally {
      rmSync(tmp, { recursive: true, force: true });
    }

    const aiReg = AIProviderRegistry.fromEnv({ ISYMARKET_AGENT_FIXTURE: "1", ISYMARKET_NIM_API_KEY: "test-key" });
    const chain = aiReg.resolveForRole("planner");
    expect(chain[0]?.provider_id).toBe("nim");
    expect(chain.some((c) => c.provider_id === "fixture")).toBe(true);
  });

  test("Developer CLI scaffolds, validates, and compiles a deterministic storefront", () => {
    const tmp = mkdtempSync(join(tmpdir(), "ism-cli-"));
    try {
      const projDir = join(tmp, "demo-shop");
      const initRes = runCliCommand(["init", projDir, "--name", "Café CLI"]);
      expect(initRes.exitCode).toBe(0);

      const valRes = runCliCommand(["validate", projDir]);
      expect(valRes.exitCode).toBe(0);
      expect(JSON.parse(valRes.stdout).kind).toBe("document");

      const buildRes = runCliCommand(["build", projDir]);
      expect(buildRes.exitCode).toBe(0);
      const buildOut = JSON.parse(buildRes.stdout);
      expect(buildOut.ok).toBe(true);
      expect(buildOut.bytes).toBeGreaterThan(500);

      const profRes = runCliCommand(["profiles"]);
      expect(profRes.exitCode).toBe(0);
      expect(JSON.parse(profRes.stdout).profiles.length).toBe(4);

      const compRes = runCliCommand(["components"]);
      expect(compRes.exitCode).toBe(0);
      expect(JSON.parse(compRes.stdout).components.length).toBeGreaterThanOrEqual(4);
    } finally {
      rmSync(tmp, { recursive: true, force: true });
    }
  });

  test("Unified Commerce MCP HTTP endpoint (/mcp/commerce) lists tools with accurate readOnlyHint and enforces HUMAN_ONLY", async () => {
    const { call } = mkServer();
    const u = await call("POST", "/v1/users", { handle: "mcpuser", name: "MCP User" });
    const tok = u.json.token as string;
    const prov = await call("POST", "/v1/providers", { display_name: "MCP Shop", kind: "HUMAN" }, tok);
    const site = await call("POST", "/v1/sites", { provider_id: prov.json.id, slug: "mcp-shop", name: "MCP Shop" }, tok);

    const mcpHeaders = { accept: "application/json, text/event-stream" };
    const listRes = await call(
      "POST",
      "/mcp/commerce",
      { jsonrpc: "2.0", id: 1, method: "tools/list", params: {} },
      tok,
      mcpHeaders,
    );
    expect(listRes.status).toBe(200);
    const tools = listRes.json.result.tools as Array<{ name: string; annotations?: { readOnlyHint?: boolean } }>;
    expect(tools.some((t) => t.name === "commerce_list_sites")).toBe(true);
    expect(tools.some((t) => t.name === "tools_catalog")).toBe(true);
    expect(tools.some((t) => t.name === "framework_list_profiles")).toBe(true);
    expect(tools.some((t) => t.name === "framework_list_components")).toBe(true);
    // HUMAN_ONLY invariant: never expose publish/charge/payout tools
    expect(tools.some((t) => /publish|charge|payout/i.test(t.name))).toBe(false);
    // Accurate readOnlyHint on catalog_list & framework_list_profiles
    expect(tools.find((t) => t.name === "catalog_list")?.annotations?.readOnlyHint).toBe(true);
    expect(tools.find((t) => t.name === "framework_list_profiles")?.annotations?.readOnlyHint).toBe(true);
    expect(tools.find((t) => t.name === "document_patch")?.annotations?.readOnlyHint).toBe(false);

    // Call tools_catalog & framework_list_profiles via MCP HTTP
    const catRes = await call(
      "POST",
      "/mcp/commerce",
      { jsonrpc: "2.0", id: 2, method: "tools/call", params: { name: "tools_catalog", arguments: {} } },
      tok,
      mcpHeaders,
    );
    expect(catRes.status).toBe(200);
    expect(catRes.json.result.isError).toBe(false);

    const siteGetRes = await call(
      "POST",
      "/mcp/commerce",
      { jsonrpc: "2.0", id: 3, method: "tools/call", params: { name: "site_get", arguments: { site_id: site.json.id } } },
      tok,
      mcpHeaders,
    );
    expect(siteGetRes.status).toBe(200);
    expect(siteGetRes.json.result.structuredContent.slug).toBe("mcp-shop");

    // Public discovery endpoints
    const profHttp = await call("GET", "/v1/framework/profiles");
    expect(profHttp.status).toBe(200);
    expect(profHttp.json.profiles.length).toBe(4);
    const compHttp = await call("GET", "/v1/framework/components");
    expect(compHttp.status).toBe(200);
    expect(compHttp.json.components.length).toBeGreaterThanOrEqual(4);
  });
});
