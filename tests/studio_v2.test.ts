import { expect, test } from "bun:test";
import { compileDocumentToHtml, getSiteDocument, patchSiteDocument, undoRedoSiteDocument } from "../src/commerce/document";
import { runStudioOrchestrator } from "../src/agents/orchestrator";
import { ALL_WORKBENCH_TOOLS } from "../src/agents/workbench";
import { authenticate } from "../src/core/auth";
import { getSite } from "../src/commerce/sites";
import { harness } from "./helpers";

async function makeStore() {
  const h = harness();
  const u = await h.user("op_" + Math.random().toString(36).slice(2, 7));
  const prov = await u.call("POST", "/v1/providers", { kind: "HUMAN", display_name: "Café Bruma" });
  const site = await u.call("POST", "/v1/sites", {
    provider_id: prov.json.id,
    slug: "bruma-" + Math.random().toString(36).slice(2, 6),
    name: "Café Bruma",
    tagline: "Café de especialidad en CDMX",
    about: "Tostado en pequeños lotes.",
    theme: "clean-commerce",
    contact: {},
  });
  await u.call("POST", `/v1/sites/${site.json.id}/products`, {
    products: [
      { sku: "GRANO-250", name: "Bolsa Grano Oaxaca 250g", price_cents: 28000, category: "Grano" },
      { sku: "FLAT-12", name: "Flat White 12oz", price_cents: 7500, category: "Barra" },
    ],
  });
  const principal = authenticate(h.db, "Bearer " + u.token);
  return { h, u, principal, siteId: site.json.id as string };
}

test("frameworks: storefront, spa, showcase_3d compile distinct output and spa script is excluded from editor", async () => {
  const { h, principal, siteId } = await makeStore();
  const doc0 = getSiteDocument(h.db, principal, siteId);

  // Invalid build_mode rejected without mutating
  expect(() =>
    patchSiteDocument(h.db, principal, siteId, {
      expected_revision: doc0.revision,
      ops: [{ op: "framework.set", build_mode: "arbitrary_js_eval" }],
    }),
  ).toThrow(/build_mode/);
  expect(getSiteDocument(h.db, principal, siteId).revision).toBe(doc0.revision);

  // Switch to SPA
  const spaRes = patchSiteDocument(h.db, principal, siteId, {
    expected_revision: doc0.revision,
    ops: [{ op: "framework.set", build_mode: "spa", apply_defaults: true }],
  });
  expect(spaRes.document.build_mode).toBe("spa");
  const site = getSite(h.db, principal, siteId);

  const previewHtml = compileDocumentToHtml(spaRes.document, site.spec, site.products, site.order_url);
  expect(previewHtml).toContain("ism-spa-bar");
  expect(previewHtml).toContain("Buscar productos...");

  // Critical security invariant: SPA interactive script NEVER runs inside the Editor iframe
  const editorHtml = compileDocumentToHtml(spaRes.document, site.spec, site.products, site.order_url, {
    editorNonce: "nonce_test_123",
  });
  expect(editorHtml).not.toContain("Buscar productos...");
  expect(editorHtml).toContain('src="/editor_bridge_runtime.js"');
  expect(editorHtml).toContain('data-editor-nonce="nonce_test_123"');

  // Switch to showcase_3d
  const d3Res = patchSiteDocument(h.db, principal, siteId, {
    expected_revision: spaRes.revision,
    ops: [{ op: "framework.set", build_mode: "showcase_3d", apply_defaults: true }],
  });
  const d3Html = compileDocumentToHtml(d3Res.document, site.spec, site.products, site.order_url);
  expect(d3Html).toContain("perspective:1200px");
  expect(d3Html).toContain("backdrop-filter:blur(14px)");
});

test("tactile ops: node.duplicate, node.set_hidden, undo/redo, CAS conflict, and XSS rejection", async () => {
  const { h, principal, siteId } = await makeStore();
  const doc0 = getSiteDocument(h.db, principal, siteId);

  // Duplicate about_section
  const dup = patchSiteDocument(h.db, principal, siteId, {
    expected_revision: doc0.revision,
    ops: [{ op: "node.duplicate", node_id: "about_section" }],
  });
  const ids = (dup.document.root.children ?? []).map((c) => c.id);
  expect(ids).toContain("about_section");
  expect(ids).toContain("about_section_2");

  // Hide duplicated section
  const hid = patchSiteDocument(h.db, principal, siteId, {
    expected_revision: dup.revision,
    ops: [{ op: "node.set_hidden", node_id: "about_section_2", hidden: true }],
  });
  const site = getSite(h.db, principal, siteId);
  const previewHtml = compileDocumentToHtml(hid.document, site.spec, site.products, site.order_url);
  expect(previewHtml).not.toContain('data-node-id="about_section_2"');
  const editorHtml = compileDocumentToHtml(hid.document, site.spec, site.products, site.order_url, {
    editorNonce: "n1",
  });
  expect(editorHtml).toContain('data-node-id="about_section_2"');
  expect(editorHtml).toContain('data-ism-hidden="1"');

  // Stale CAS revision rejected
  expect(() =>
    patchSiteDocument(h.db, principal, siteId, {
      expected_revision: dup.revision,
      ops: [{ op: "node.remove", node_id: "about_section_2" }],
    }),
  ).toThrow(/revision mismatch/i);

  // Undo restores visibility
  const undone = undoRedoSiteDocument(h.db, principal, siteId, "undo", hid.revision);
  const afterUndoHtml = compileDocumentToHtml(undone.document, site.spec, site.products, site.order_url);
  expect(afterUndoHtml).toContain('data-node-id="about_section_2"');

  // XSS & CSS injection blocked
  expect(() =>
    patchSiteDocument(h.db, principal, siteId, {
      expected_revision: undone.revision,
      ops: [{ op: "design.set", design: { custom_css: "@import url(https://evil.example/x.css);" } }],
    }),
  ).toThrow(/forbidden/i);
});

test("orchestrator: runs 3 bounded stages, preserves prices, emits honest placeholders and never publishes", async () => {
  const { h, principal, siteId } = await makeStore();
  expect(ALL_WORKBENCH_TOOLS.some((t) => t.name === "studio_orchestrate")).toBe(true);

  const res = await runStudioOrchestrator(h.db, principal, siteId, {
    goal: "Rediseña Café Bruma en modo SPA interactiva con filtros y prepara placeholders de portada y productos",
    generate_images: false,
  });

  expect(res.status).toBe("READY_FOR_REVIEW");
  expect(res.published).toBe(false);
  expect(res.build_mode).toBe("spa");
  expect(res.stages.map((s) => [s.stage, s.status])).toEqual([
    ["architect", "DONE"],
    ["art_director", "DONE"],
    ["visual_auditor", "DONE"],
  ]);
  expect(res.n).toBeGreaterThanOrEqual(1);
  expect(res.assets.every((a) => a.status === "PLACEHOLDER")).toBe(true);
  expect(res.items?.length).toBe(3); // 1 hero + 2 products

  // Commercial invariants untouched: still DRAFT (unpublished), prices intact
  const site = getSite(h.db, principal, siteId);
  expect(site.published_version).toBeNull();
  expect(site.products.map((p) => p.price_cents)).toEqual([28000, 7500]);
});
