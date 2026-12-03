import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { openDb } from "../src/core/db";
import { createApp } from "../src/api/server";
import { FixturePeyClient } from "../src/payments/fixture_pey";
import type { PaymentsConfig } from "../src/payments/payments";
import { ALL_WORKBENCH_TOOLS, callTool } from "../src/agents/workbench";
import { LocalHosting } from "../src/commerce/hosting";
import { compileDocumentToHtml, DOCUMENT_SCHEMA, sanitizeCustomHtml } from "../src/commerce/document";
import { loadTemplateRegistry, TEMPLATES_ROOT } from "../src/commerce/templates";

const SECRET = "whsec_dGVzdHNlY3JldGZvcnRlbXBsYXRlZW5naW5lMTIzNDU2Nzg5";

function setupApp() {
  const db = openDb(":memory:");
  const pey = new FixturePeyClient();
  const payments: PaymentsConfig = {
    mode: "fixture",
    client: pey,
    webhookSecret: SECRET,
    accountOwnerHandle: "danny",
    platformAuthorized: false,
    qrExpirationS: 900,
  };
  const app = createApp(db, { devSignup: true, payments, hosting: new LocalHosting() });
  const call = async (method: string, path: string, body?: unknown, token?: string, extraHeaders: Record<string, string> = {}) => {
    const headers: Record<string, string> = { ...extraHeaders };
    if (body !== undefined) headers["content-type"] = "application/json";
    if (token) headers.authorization = `Bearer ${token}`;
    const res = await app(new Request(`http://127.0.0.1${path}`, { method, headers, body: body !== undefined ? JSON.stringify(body) : undefined }));
    const txt = await res.text();
    let json: any = null;
    try {
      json = txt ? JSON.parse(txt) : null;
    } catch {
      json = txt;
    }
    return { status: res.status, json, text: txt, headers: res.headers };
  };
  return { db, pey, app, call };
}

describe("ISyMarket Template Library v1 & Visual Document Engine Gates (T02..T11)", () => {
  test("T02: registry validation, 20 published contributions separated from 2 technical fixtures, zero absolute paths, compact catalog", async () => {
    const reg = loadTemplateRegistry();
    expect(reg.counts.reserved).toBe(0);
    expect(reg.counts.technical_fixtures).toBe(2);
    expect(reg.counts.published).toBe(20);
    expect(reg.counts.total).toBe(22);

    const rawCatalog = readFileSync(join(TEMPLATES_ROOT, "catalog.json"), "utf8");
    expect(rawCatalog).not.toContain("/home/");
    expect(rawCatalog).not.toContain("C:\\");

    const { call } = setupApp();
    const listAll = await call("GET", "/v1/templates?limit=50");
    expect(listAll.status).toBe(200);
    expect(listAll.json.counts.reserved).toBe(0);
    expect(listAll.json.counts.technical_fixtures).toBe(2);
    expect(listAll.json.templates.length).toBe(22);
    // Compact metadata only: never dumps raw HTML or full IR trees
    expect(listAll.text).not.toContain("<!doctype html>");
    expect(listAll.text).not.toContain("page_root");

    // Filters: sector + status
    const cafeOnly = await call("GET", "/v1/templates?sector=cafe&status=TECHNICAL_FIXTURE");
    expect(cafeOnly.json.templates.map((t: any) => t.id)).toEqual(["fx_editorial_cafe"]);

    // Details & preview
    const det = await call("GET", "/v1/templates/fx_dark_streetwear");
    expect(det.status).toBe(200);
    expect(det.json.instantiable).toBe(true);
    expect(det.json.node_count).toBeGreaterThan(4);

    const prev = await call("GET", "/v1/templates/fx_editorial_cafe/preview");
    expect(prev.status).toBe(200);
    expect(prev.text).toContain("<!doctype html>");
    expect(prev.headers.get("content-security-policy")).toContain("sandbox allow-scripts");
    expect(prev.headers.get("content-security-policy")).not.toContain("allow-same-origin");

    // Former reserved slot is now a real contribution; unknown ID remains rejected
    const resPrev = await call("GET", "/v1/templates/tpl_01_streetwear/preview");
    expect(resPrev.status).toBe(200);
    expect(resPrev.text).toContain("Asfalto / 01");
    for (const viewport of ["desktop","mobile"]) {
      const thumb = await call("GET", "/v1/templates/tpl_01_streetwear/thumbnail/" + viewport);
      expect(thumb.status).toBe(200);
      expect(thumb.headers.get("content-type")).toBe("image/png");
    }
    expect((await call("GET", "/v1/templates/tpl_not_real/thumbnail/desktop")).status).toBe(404);
    expect((await call("GET", "/v1/templates/tpl_not_real/preview")).status).toBe(404);
  });

  test("All 20 contributions apply to a real draft without changing the commercial catalog or live snapshot", async () => {
    const { db, call } = setupApp();
    try {
      const user = await call("POST", "/v1/users", { handle: "templatecheck", name: "Template Check" });
      const token = user.json.token;
      const prov = await call("POST", "/v1/providers", { display_name: "Template Check", kind: "HUMAN" }, token);
      const site = await call("POST", "/v1/sites", { provider_id: prov.json.id, slug: "template-check", name: "Template Check" }, token);
      const id = site.json.id;
      const base = `/v1/sites/${id}`;
      const data = await call("POST", base + "/products", { products: [
        {sku:"ONE",name:"Real product",price_cents:12345,category:"Test",shippable:false,variants:[{label:"Size",options:["S","M"]}]}
      ] }, token);
      expect(data.status).toBe(201);
      expect((await call("POST", base + "/publish", {}, token)).status).toBe(201);
      const live = (await call("GET","/s/template-check/")).text;
      const before = (await call("GET",base,undefined,token)).json;
      let rev = 0;
      for (const tpl of loadTemplateRegistry().templates.filter(t => t.status === "PUBLISHED")) {
        const applied = await call("POST",base+"/templates/apply",{template_id:tpl.id,expected_revision:rev},token);
        expect(applied.status).toBe(201);
        rev = applied.json.revision;
        const after = (await call("GET",base,undefined,token)).json;
        expect(after.products).toEqual(before.products);
        expect(after.spec).toEqual(before.spec);
        expect((await call("GET","/s/template-check/")).text).toBe(live);
        const doc = (await call("GET",base+"/document",undefined,token)).json.document;
        const html = compileDocumentToHtml(doc,after.spec,after.products,"/tienda/template-check");
        expect(html).toContain("Real product");
        expect(html).toContain("Template Check");
        expect(html).not.toContain("ILUSTRACIÓN DEMO");
        expect(html).not.toContain("data:image/svg+xml;base64,");
      }
    } finally { db.close(); }
  });

  test("T03/T04/T05: template apply preserves commercial data, deterministic IR->HTML roundtrip, move/resize/style & undo/redo", async () => {
    const { call } = setupApp();
    const u = await call("POST", "/v1/users", { handle: "bruma", name: "Café Bruma" });
    const tok = u.json.token;
    const prov = await call("POST", "/v1/providers", { display_name: "Café Bruma", kind: "HUMAN" }, tok);
    const site = await call("POST", "/v1/sites", { provider_id: prov.json.id, slug: "cafe-bruma-tpl", name: "Café Bruma" }, tok);
    const siteId = site.json.id;

    // Seed commercial catalog + shipping
    await call("POST", `/v1/sites/${siteId}/spec`, {
      name: "Café Bruma",
      tagline: "Oaxaca y Veracruz",
      theme: "clean-commerce",
      shipping: {
        pickup_enabled: true,
        pickup_address: "Roma Norte, CDMX",
        delivery_enabled: true,
        flat_fee_cents: 4500,
        free_over_cents: 40000,
        zones: ["Roma Norte"],
        notes: "Solo bolsas de café",
      },
    }, tok);
    await call("POST", `/v1/sites/${siteId}/products`, {
      products: [
        { sku: "ESP", name: "Espresso", price_cents: 4500, category: "Bebidas", shippable: false },
        { sku: "BOLSA", name: "Bolsa 250g", price_cents: 22000, category: "Grano", shippable: true, variants: [{ label: "Presentación", options: ["En grano", "Molido"] }] },
      ],
    }, tok);

    // Publish v1 before template apply
    const pub1 = await call("POST", `/v1/sites/${siteId}/publish`, {}, tok);
    expect(pub1.status).toBe(201);
    const liveBefore = await call("GET", "/s/cafe-bruma-tpl/");

    // Apply technical fixture template to draft (draft-only!)
    const applied = await call("POST", `/v1/sites/${siteId}/templates/apply`, {
      template_id: "fx_editorial_cafe",
      expected_revision: 0,
    }, tok);
    expect(applied.status).toBe(201);
    expect(applied.json.template_id).toBe("fx_editorial_cafe");
    expect(applied.json.diff.commercial_data_preserved).toBe(true);
    expect(applied.json.diff.published).toBe(false);

    // Live site unchanged until explicit publish; commercial products & shipping 100% intact
    const liveAfterApply = await call("GET", "/s/cafe-bruma-tpl/");
    expect(liveAfterApply.text).toBe(liveBefore.text);
    const siteNow = await call("GET", `/v1/sites/${siteId}`, undefined, tok);
    expect(siteNow.json.products.map((p: any) => [p.sku, p.price_cents])).toEqual([["ESP", 4500], ["BOLSA", 22000]]);
    expect(siteNow.json.spec.shipping.flat_fee_cents).toBe(4500);

    // T04: deterministic IR -> HTML & set_text preserves all sibling nodes
    const doc1 = await call("GET", `/v1/sites/${siteId}/document`, undefined, tok);
    const htmlA = compileDocumentToHtml(doc1.json.document, siteNow.json.spec, siteNow.json.products, "/tienda/cafe-bruma-tpl");
    const htmlB = compileDocumentToHtml(doc1.json.document, siteNow.json.spec, siteNow.json.products, "/tienda/cafe-bruma-tpl");
    expect(htmlA).toBe(htmlB);

    const edited = await call("POST", `/v1/sites/${siteId}/document/patch`, {
      expected_revision: doc1.json.revision,
      ops: [
        { op: "node.set_text", node_id: "hero_main", field: "title", value: "Café Bruma Tostadores" },
        { op: "node.resize", node_id: "story_section", width: "medium", breakpoint: "desktop" },
        { op: "node.move", node_id: "story_section", target_parent_id: "page_root", index: 2 },
        { op: "node.set_style", node_id: "story_section", style: { bg: "#FFFDF9", shadow: "sm" } },
      ],
    }, tok);
    expect(edited.status).toBe(201);
    expect(edited.json.document.root.children.length).toBe(doc1.json.document.root.children.length);
    expect(edited.json.document.root.children[2].id).toBe("story_section");
    expect(edited.json.can_undo).toBe(true);

    // T05: Undo & Redo
    const undone = await call("POST", `/v1/sites/${siteId}/document/undo`, { expected_revision: edited.json.revision }, tok);
    expect(undone.status).toBe(201);
    expect(undone.json.document.root.children[1].props.title).toBe("Café Bruma");
    expect(undone.json.can_redo).toBe(true);

    const redone = await call("POST", `/v1/sites/${siteId}/document/redo`, { expected_revision: undone.json.revision }, tok);
    expect(redone.status).toBe(201);
    expect(redone.json.document.root.children[1].props.title).toBe("Café Bruma Tostadores");
  });

  test("T06/T07: concurrency conflict, atomic rollback, tenant isolation, XSS/CSP/postMessage negative controls", async () => {
    const { call } = setupApp();
    const uA = await call("POST", "/v1/users", { handle: "tenanta", name: "Tenant A" });
    const uB = await call("POST", "/v1/users", { handle: "tenantb", name: "Tenant B" });
    const provA = await call("POST", "/v1/providers", { display_name: "A", kind: "HUMAN" }, uA.json.token);
    const site = await call("POST", "/v1/sites", { provider_id: provA.json.id, slug: "tienda-segura", name: "Tienda Segura" }, uA.json.token);
    const siteId = site.json.id;

    // Cross-tenant isolation (404)
    expect((await call("GET", `/v1/sites/${siteId}/document`, undefined, uB.json.token)).status).toBe(404);
    expect((await call("POST", `/v1/sites/${siteId}/templates/apply`, { template_id: "fx_editorial_cafe" }, uB.json.token)).status).toBe(404);

    // Stale expected_revision -> 409 REVISION_CONFLICT
    const stale = await call("POST", `/v1/sites/${siteId}/document/patch`, {
      expected_revision: 99,
      ops: [{ op: "node.set_text", node_id: "hero_main", field: "title", value: "X" }],
    }, uA.json.token);
    expect(stale.status).toBe(409);

    // Atomic batch: op #1 valid, op #2 invalid (XSS/bad color) -> entire batch rolls back!
    const badBatch = await call("POST", `/v1/sites/${siteId}/document/patch`, {
      expected_revision: 0,
      ops: [
        { op: "node.set_text", node_id: "hero_main", field: "title", value: "No debe guardarse" },
        { op: "node.set_style", node_id: "hero_main", style: { bg: "red; } body{background:url(javascript:alert(1))}" } },
      ],
    }, uA.json.token);
    expect(badBatch.status).toBe(400);
    const afterBad = await call("GET", `/v1/sites/${siteId}/document`, undefined, uA.json.token);
    expect(afterBad.json.revision).toBe(0);

    // XSS in text is HTML-escaped in compiled output; dangerous custom_block HTML is rejected
    expect(() => sanitizeCustomHtml("<script>alert(1)</script>")).toThrow();
    expect(() => sanitizeCustomHtml("<form action='https://evil.com'><input></form>")).toThrow();
    expect(() => sanitizeCustomHtml("<div onclick='alert(1)'>x</div>")).toThrow();

    const xssText = await call("POST", `/v1/sites/${siteId}/document/patch`, {
      expected_revision: 0,
      ops: [{ op: "node.set_text", node_id: "hero_main", field: "title", value: "<img src=x onerror=alert(1)>" }],
    }, uA.json.token);
    expect(xssText.status).toBe(201);
    const prev = await call("GET", `/v1/sites/${siteId}/document/preview`, undefined, uA.json.token);
    expect(prev.status).toBe(200);
    expect(prev.json.html).toContain("&lt;img src=x onerror=alert(1)&gt;");
    expect(prev.json.html).not.toContain("<img src=x");
    expect(prev.json.editor_nonce).toMatch(/^edn_/);

    // No publish or payment execution tools leaked into document/template tool surface
    expect(ALL_WORKBENCH_TOOLS.some((t) => /publish|charge|payout/i.test(t.name))).toBe(false);
  });

  test("T09/T10/T11: workbench tools receipts, legacy migration + rollback, Café Bruma & Distrito Sneaker fixtures", async () => {
    const { db, call } = setupApp();
    const u = await call("POST", "/v1/users", { handle: "danny_fx", name: "Danny" });
    const tok = u.json.token;
    const prov = await call("POST", "/v1/providers", { display_name: "Demo", kind: "HUMAN" }, tok);
    const site = await call("POST", "/v1/sites", { provider_id: prov.json.id, slug: "distrito-fx", name: "Distrito Sneaker" }, tok);
    const siteId = site.json.id;

    // Seed Distrito Sneaker 6 exact prices (no invented variants)
    await call("POST", `/v1/sites/${siteId}/products`, {
      products: [
        { sku: "AF1", name: "Nike Air Force 1 blancos", price_cents: 220000, category: "Tenis" },
        { sku: "CAMPUS", name: "Adidas Campus negros", price_cents: 185000, category: "Tenis" },
        { sku: "NB550", name: "New Balance 550", price_cents: 260000, category: "Tenis" },
        { sku: "CT", name: "Converse Chuck Taylor", price_cents: 130000, category: "Tenis" },
        { sku: "VANS", name: "Vans Old Skool", price_cents: 145000, category: "Tenis" },
        { sku: "PANDA", name: "Nike Dunk Low Panda", price_cents: 280000, category: "Tenis" },
      ],
    }, tok);

    // Publish legacy v1 (pre-document)
    const pub1 = await call("POST", `/v1/sites/${siteId}/publish`, {}, tok);
    const v1Id = pub1.json.published_version_id;

    // T09: Workbench tools via callTool
    const tList = (await callTool(db, `Bearer ${tok}`, siteId, "site_list_templates", { sector: "streetwear" })) as any;
    expect(tList.templates.some((t: any) => t.id === "fx_dark_streetwear")).toBe(true);
    expect(JSON.stringify(tList).length).toBeLessThan(8000);

    const tGet = (await callTool(db, `Bearer ${tok}`, siteId, "site_get_template", { template_id: "fx_dark_streetwear" })) as any;
    expect(tGet.id).toBe("fx_dark_streetwear");

    const tPrev = (await callTool(db, `Bearer ${tok}`, siteId, "site_preview_template", { template_id: "fx_dark_streetwear" })) as any;
    expect(tPrev.preview_url).toBe("/v1/templates/fx_dark_streetwear/preview");

    const tDocBefore = (await callTool(db, `Bearer ${tok}`, siteId, "document.get", {})) as any;
    expect(tDocBefore.document.schema).toBe(DOCUMENT_SCHEMA);
    expect(tDocBefore.migrated_on_read).toBe(true);

    const tApply = (await callTool(db, `Bearer ${tok}`, siteId, "site_apply_template", { template_id: "fx_dark_streetwear", expected_revision: 0 })) as any;
    expect(tApply.template_id).toBe("fx_dark_streetwear");

    // T10: Build & publish v2 from DocumentIR, then rollback to v1 cleanly
    const pub2 = await call("POST", `/v1/sites/${siteId}/publish`, {}, tok);
    expect(pub2.status).toBe(201);
    expect(pub2.json.published_version).toBe(2);
    const rb = await call("POST", `/v1/sites/${siteId}/rollback`, { version_id: v1Id }, tok);
    expect(rb.status).toBe(201);
    expect(rb.json.published_version).toBe(1);

    // T11: Café Bruma photo role reuse warning (uploading hero photo & assigning to 2 SKUs triggers explicit warning)
    const tinyPngB64 = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=";
    const heroUp = await call("POST", `/v1/sites/${siteId}/media`, { data_base64: tinyPngB64, filename: "interior-local.png", role: "hero" }, tok);
    expect(heroUp.status).toBe(201);
    expect(heroUp.json.role).toBe("hero");
    const dupRes = await call("POST", `/v1/sites/${siteId}/products`, {
      products: [
        { sku: "ESP", name: "Espresso", price_cents: 4500, image_url: heroUp.json.url, shippable: false },
        { sku: "FLAT", name: "Flat white", price_cents: 6500, image_url: heroUp.json.url, shippable: false },
      ],
    }, tok);
    expect(dupRes.status).toBe(201);
    expect(dupRes.json.warnings?.length).toBeGreaterThanOrEqual(2);
  });

  test("T12: site_recommend_templates ranks matching PUBLISHED templates with thumbnails & Studio exposes 1-click chat pickers", async () => {
    const { db, call } = setupApp();
    try {
      const u = await call("POST", "/v1/users", { handle: "rec_check", name: "Rec Check" });
      const tok = u.json.token;
      const prov = await call("POST", "/v1/providers", { display_name: "Rec Check", kind: "HUMAN" }, tok);
      const site = await call("POST", "/v1/sites", { provider_id: prov.json.id, slug: "rec-check", name: "Café Demo" }, tok);
      const siteId = site.json.id;

      const cafeRec = (await callTool(db, `Bearer ${tok}`, siteId, "site_recommend_templates", {
        query: "quiero una tienda de café de especialidad y espresso",
        limit: 4,
      })) as any;
      expect(cafeRec.templates.length).toBe(4);
      expect(cafeRec.templates[0].id).toBe("tpl_03_cafe_especialidad");
      expect(cafeRec.templates[0].thumbnail_url).toBe("/v1/templates/tpl_03_cafe_especialidad/thumbnail/desktop");

      const snkRec = (await callTool(db, `Bearer ${tok}`, siteId, "site_recommend_templates", {
        query: "tienda de tenis urbanos y sudaderas streetwear",
        limit: 3,
      })) as any;
      expect(snkRec.templates[0].id).toBe("tpl_01_streetwear");

      const studioJs = readFileSync(join(import.meta.dir, "..", "src", "web", "studio.js"), "utf8");
      expect(studioJs).toContain("renderChatTemplatePicker");
      expect(studioJs).toContain("renderChatPhotoPicker");
      expect(studioJs).toContain("site_recommend_templates");

      // T13: isymarket_design applies 3D backdrop, entrance animation & sanitized custom CSS, rejects unsafe CSS
      const designed = (await callTool(db, `Bearer ${tok}`, siteId, "isymarket_design", {
        backdrop: { preset: "grid_3d", intensity: "bold", speed: "normal", accent_color: "#ff6b35" },
        intro_animation: "curtain_reveal",
        custom_css: ".ism-card{transition:transform .25s ease}.ism-card:hover{transform:translateY(-6px)}",
      })) as any;
      expect(designed.ok).toBe(true);
      expect(designed.design.backdrop.preset).toBe("grid_3d");
      expect(designed.design.intro_animation).toBe("curtain_reveal");
      expect(designed.n).toBeGreaterThanOrEqual(1);

      const badDesign = (await callTool(db, `Bearer ${tok}`, siteId, "isymarket_design", {
        custom_css: "body{background:url(https://evil.example/x.png)}",
      })) as any;
      expect(badDesign.error?.code).toBe("INVALID_REQUEST");
    } finally {
      db.close();
    }
  });
});
