import { describe, expect, test } from "bun:test";
import { openDb } from "../src/core/db";
import { createApp } from "../src/api/server";
import { FixturePeyClient } from "../src/payments/fixture_pey";
import type { PaymentsConfig } from "../src/payments/payments";
import { ALL_WORKBENCH_TOOLS, buildSystemPrompt, callTool, WORKBENCH_TOOLS } from "../src/agents/workbench";
import { buildDeploymentCapabilities } from "../src/core/capabilities";
import { LocalHosting } from "../src/commerce/hosting";
import { isSafeLinkUrl, renderMarkdown } from "../src/web/studio_md.js";

const SECRET = "whsec_dGVzdHNlY3JldGZvcnN0dWRpb2F1ZGl0MTIzNDU2Nzg5";

/** Minimal DOM stub for testing studio_md.js XSS & table rendering hermetically in Bun. */
function miniDom() {
  class Node {
    children: Node[] = [];
    appendChild(c: Node) {
      if (c.tag === "#fragment") this.children.push(...c.children);
      else this.children.push(c);
      return c;
    }
    constructor(public tag: string, public text = "", public attrs: Record<string, string> = {}) {}
    setAttribute(k: string, v: string) { this.attrs[k] = v; }
  }
  const doc = {
    createDocumentFragment: () => new Node("#fragment"),
    createElement: (tag: string) => new Node(tag.toLowerCase()),
    createTextNode: (t: string) => new Node("#text", t),
  };
  const walk = (n: Node, fn: (x: Node) => void) => { fn(n); for (const c of n.children) walk(c, fn); };
  const textOf = (n: Node): string => (n.tag === "#text" ? n.text : n.children.map(textOf).join(""));
  return { doc, walk, textOf };
}

describe("ISyMarket Studio Audit Gates (STU-01..STU-11)", () => {
  test("STU-04/STU-05/STU-06/STU-09: server-owned capability registry & commercial Mexican Spanish prompt", () => {
    const pey = new FixturePeyClient();
    const payments: PaymentsConfig = {
      mode: "fixture",
      client: pey,
      webhookSecret: SECRET,
      accountOwnerHandle: "danny",
      platformAuthorized: false,
      qrExpirationS: 900,
    };
    const caps = buildDeploymentCapabilities({ payments, hosting: new LocalHosting(), publicUrl: null });
    expect(caps.payments.provider).toBe("pey");
    expect(caps.payments.status).toBe("demo");
    expect(caps.payments.unsupported_gateways).toContain("Stripe");
    expect(caps.payments.unsupported_gateways).toContain("PayPal");
    expect(caps.hosting.free_subdomain_isymarket_mx).toBe("unavailable");
    expect(caps.hosting.custom_domains).toBe("unavailable");
    expect(caps.storefront.product_variants_selector).toBe("available");
    expect(caps.storefront.shipping_and_delivery).toBe("available");
    expect(caps.storefront.custom_palette).toBe("available");
    expect(caps.storefront.scroll_animations).toBe("available");
    expect(caps.storefront.logo_upload).toBe("available");
    expect(caps.storefront.human_only_publish).toBe(true);
    expect(caps.catalog_and_assets.rights_gate_enforced).toBe(true);
    expect(caps.catalog_and_assets.chat_file_attachments).toBe("available");

    const prompt = buildSystemPrompt(caps);
    expect(prompt).toContain("<capacidades_reales>");
    expect(prompt).toContain("Stripe");
    expect(prompt).toContain("PayPal");
    expect(prompt).toContain("tenis");
    expect(prompt).toContain("site_set_products");
    expect(prompt).toContain("price_cents");

    // STU-03: no publish tool exists in agent tool surface
    expect(WORKBENCH_TOOLS.some((t) => t.name.includes("publish"))).toBe(false);
    expect(ALL_WORKBENCH_TOOLS.some((t) => t.name.includes("publish"))).toBe(false);
  });

  test("STU-07: safe Markdown renders tables/<br>/lists/links and neutralizes XSS payloads", () => {
    expect(isSafeLinkUrl("https://example.com/a")).toBe(true);
    expect(isSafeLinkUrl("/tienda/distrito-sneaker")).toBe(true);
    expect(isSafeLinkUrl("javascript:alert(1)")).toBe(false);
    expect(isSafeLinkUrl("data:text/html,<script>alert(1)</script>")).toBe(false);
    expect(isSafeLinkUrl("//evil.com/x")).toBe(false);

    const { doc, walk, textOf } = miniDom();
    const md = [
      "## Resumen",
      "",
      "| Tema | Qué hacer |",
      "|---|---|",
      "| **Pagos** | Usa pey<br>Modo prueba |",
      "| XSS | <script>alert(1)</script> <img src=x onerror=alert(1)> [malo](javascript:alert(1)) [ok](https://pey.mx) |",
      "",
      "- Nike Air Force 1 **$2,200 MXN**",
      "- `sin-html`",
    ].join("\n");

    const frag = renderMarkdown(md, doc as unknown as Document) as any;
    const tags: string[] = [];
    const hrefs: string[] = [];
    walk(frag, (n) => {
      if (n.tag !== "#text" && n.tag !== "#fragment") tags.push(n.tag);
      if (n.attrs.href) hrefs.push(n.attrs.href);
    });

    expect(tags).toContain("table");
    expect(tags).toContain("thead");
    expect(tags).toContain("tbody");
    expect(tags).toContain("br");
    expect(tags).toContain("ul");
    expect(tags).toContain("strong");
    expect(tags).toContain("code");
    // Zero injected HTML elements or dangerous links
    expect(tags).not.toContain("script");
    expect(tags).not.toContain("img");
    expect(tags).not.toContain("svg");
    expect(hrefs).toEqual(["https://pey.mx"]);
    // Raw script tag preserved safely as text, never executed
    expect(textOf(frag)).toContain("<script>alert(1)</script>");
  });

  test("STU-01/STU-02/STU-10/STU-11: Distrito Sneaker exact 6 MXN prices, live sidebar name sync, draft isolation, preview CSP", async () => {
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
    const app = createApp(db, { devSignup: true, payments, publicUrl: "http://127.0.0.1:8798" });
    const call = async (method: string, path: string, body?: unknown, tok?: string) => {
      const headers: Record<string, string> = { "content-type": "application/json" };
      if (tok) headers.authorization = `Bearer ${tok}`;
      const res = await app(new Request(`http://127.0.0.1${path}`, { method, headers, body: body ? JSON.stringify(body) : undefined }));
      return { status: res.status, headers: res.headers, json: await res.json().catch(() => null), text: async () => res.text() };
    };

    // GET /v1/capabilities is public and returns real server-owned truth
    const capRes = await call("GET", "/v1/capabilities");
    expect(capRes.status).toBe(200);
    expect(capRes.json.payments.provider).toBe("pey");
    expect(capRes.json.payments.status).toBe("demo");

    // Tenant A creates site with initial slug "hola-x4le" then renames to "Distrito Sneaker"
    const uA = await call("POST", "/v1/users", { handle: "danny", name: "Danny" });
    const tokA = uA.json.token;
    const provA = await call("POST", "/v1/providers", { display_name: "Mi Negocio", kind: "HUMAN" }, tokA);
    const site = await call("POST", "/v1/sites", { provider_id: provA.json.id, slug: "hola-x4le", name: "Mi nueva tienda" }, tokA);

    await call("POST", `/v1/sites/${site.json.id}/spec`, {
      name: "Distrito Sneaker",
      tagline: "Tu estilo, tu paso",
      theme: "dark",
    }, tokA);

    const expectedProducts = [
      { sku: "NIKE-AF1", name: "Nike Air Force 1 blancos", price_cents: 220000, category: "Tenis" },
      { sku: "ADI-CAMPUS", name: "Adidas Campus negros", price_cents: 185000, category: "Tenis" },
      { sku: "NB-550", name: "New Balance 550 blancos con verde", price_cents: 260000, category: "Tenis" },
      { sku: "CONV-CT", name: "Converse Chuck Taylor negros", price_cents: 130000, category: "Tenis" },
      { sku: "VANS-OS", name: "Vans Old Skool negros", price_cents: 145000, category: "Tenis" },
      { sku: "NIKE-PANDA", name: "Nike Dunk Low Panda", price_cents: 280000, category: "Tenis" },
    ];
    await call("POST", `/v1/sites/${site.json.id}/products`, { products: expectedProducts }, tokA);

    // STU-10: sidebar listMySites reflects updated name without changing immutable slug/id
    const mySites = await call("GET", "/v1/sites", undefined, tokA);
    expect(mySites.json[0].id).toBe(site.json.id);
    expect(mySites.json[0].slug).toBe("hola-x4le");
    expect(mySites.json[0].name).toBe("Distrito Sneaker");

    // STU-11: unpublished draft is NOT public
    const pubBefore = await call("GET", "/v1/public/stores/hola-x4le");
    expect(pubBefore.status).toBe(404);

    // STU-02: build preview works & serves with frame-ancestors 'self'
    const ver = await call("POST", `/v1/sites/${site.json.id}/versions`, {}, tokA);
    expect(ver.status).toBe(201);
    const prevRes = await app(new Request(`http://127.0.0.1${ver.json.preview_url}`));
    expect(prevRes.status).toBe(200);
    expect(prevRes.headers.get("content-security-policy")).toContain("frame-ancestors 'self'");

    // STU-01: publish and verify all 6 products + exact centavos MXN on published snapshot
    const pub = await call("POST", `/v1/sites/${site.json.id}/publish`, {}, tokA);
    expect(pub.status).toBe(201);
    const cat = await call("GET", "/v1/public/stores/hola-x4le");
    expect(cat.status).toBe(200);
    expect(cat.json.currency).toBe("MXN");
    expect(cat.json.products.map((p: any) => p.price_cents).sort((a: number, b: number) => a - b)).toEqual([
      130000, 145000, 185000, 220000, 260000, 280000,
    ]);

    // STU-11: Tenant B cannot access Tenant A's site
    const uB = await call("POST", "/v1/users", { handle: "otro_comercio", name: "Otro" });
    const cross = await call("GET", `/v1/sites/${site.json.id}`, undefined, uB.json.token);
    expect(cross.status).toBe(404);

    // studio_capabilities tool works via callTool
    const capsTool = await callTool(db, `Bearer ${tokA}`, site.json.id, "studio_capabilities", {}, capRes.json);
    expect((capsTool as any).payments.provider).toBe("pey");
  });

  test("Café Bruma capabilities: photo/logo upload, product variants, shipping rules, custom palette & animations", async () => {
    const db = openDb(":memory:");
    const pey = new FixturePeyClient();
    const payments: PaymentsConfig = {
      mode: "fixture",
      client: pey,
      webhookSecret: SECRET,
      accountOwnerHandle: "bruma",
      platformAuthorized: false,
      qrExpirationS: 900,
    };
    const app = createApp(db, { devSignup: true, payments, hosting: new LocalHosting() });
    const call = async (method: string, path: string, body?: unknown, token?: string) => {
      const headers: Record<string, string> = {};
      if (body !== undefined) headers["content-type"] = "application/json";
      if (token) headers.authorization = `Bearer ${token}`;
      const res = await app(new Request(`http://127.0.0.1${path}`, { method, headers, body: body !== undefined ? JSON.stringify(body) : undefined }));
      const txt = await res.text();
      return { status: res.status, json: txt ? JSON.parse(txt) : null, headers: res.headers };
    };

    const u = await call("POST", "/v1/users", { handle: "bruma", name: "Café Bruma" });
    const tok = u.json.token;
    const prov = await call("POST", "/v1/providers", { display_name: "Café Bruma", kind: "HUMAN" }, tok);
    const site = await call("POST", "/v1/sites", { provider_id: prov.json.id, slug: "cafe-bruma", name: "Café Bruma" }, tok);
    const siteId = site.json.id;

    // 1. Photo upload: valid 1x1 PNG accepted; fake SVG/text rejected
    const tinyPngB64 = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=";
    const up = await call("POST", `/v1/sites/${siteId}/media`, { data_base64: tinyPngB64, filename: "bolsa-cafe.png", mime: "image/png" }, tok);
    expect(up.status).toBe(201);
    expect(up.json.url).toMatch(/^\/media\/med_[0-9a-z]{26}\.png$/);

    const badUp = await call("POST", `/v1/sites/${siteId}/media`, { data_base64: Buffer.from("<svg onload=alert(1)>").toString("base64"), filename: "evil.svg" }, tok);
    expect(badUp.status).toBe(400);

    // Public media serves with nosniff
    const mediaRes = await app(new Request(`http://127.0.0.1${up.json.url}`));
    expect(mediaRes.status).toBe(200);
    expect(mediaRes.headers.get("content-type")).toBe("image/png");
    expect(mediaRes.headers.get("x-content-type-options")).toBe("nosniff");

    // site_list_media workbench tool lists uploaded photo
    const listed = await callTool(db, `Bearer ${tok}`, siteId, "site_list_media", {});
    expect((listed as any).media.length).toBe(1);
    expect((listed as any).media[0].url).toBe(up.json.url);

    // 2. Custom palette (crema, café, verde olivo) + logo + shipping + animations; reject CSS injection
    const badPal = await call("POST", `/v1/sites/${siteId}/spec`, {
      name: "Café Bruma",
      theme: "clean-commerce",
      palette: { bg: "#F5F0E6; body{display:none}" },
    }, tok);
    expect(badPal.status).toBe(400);

    const specRes = await call("POST", `/v1/sites/${siteId}/spec`, {
      name: "Café Bruma",
      tagline: "Productores de Oaxaca y Veracruz",
      about: "Un espacio para relajarse y trabajar.",
      theme: "clean-commerce",
      logo_url: up.json.url,
      palette: { bg: "#F5F0E6", surface: "#FFFDF9", primary: "#5C3D2E", accent: "#556B2F", text: "#2C221E" },
      animations: "subtle",
      shipping: {
        pickup_enabled: true,
        pickup_address: "Av. Álvaro Obregón 120, Roma Norte, CDMX",
        delivery_enabled: true,
        flat_fee_cents: 4500,
        free_over_cents: 40000,
        zones: ["Roma Norte", "Condesa"],
        notes: "Solo enviamos bolsas de café; bebidas solo para recoger en tienda.",
      },
    }, tok);
    expect(specRes.status).toBe(201);

    // 3. Products with variants (En grano / Molido) + shippable: false for drinks
    const prodRes = await call("POST", `/v1/sites/${siteId}/products`, {
      products: [
        { sku: "ESPRESSO", name: "Espresso", price_cents: 4500, category: "Bebidas", shippable: false },
        { sku: "FLAT-WHITE", name: "Flat white", price_cents: 6500, category: "Bebidas", shippable: false },
        {
          sku: "BOLSA-250",
          name: "Bolsa de café 250 g",
          price_cents: 22000,
          category: "Café en bolsa",
          image_url: up.json.url,
          shippable: true,
          variants: [{ label: "Presentación", options: ["En grano", "Molido"] }],
        },
      ],
    }, tok);
    expect(prodRes.status).toBe(201);

    // Publish and verify materialized HTML includes palette colors & subtle scroll animations
    const pub = await call("POST", `/v1/sites/${siteId}/publish`, {}, tok);
    expect(pub.status).toBe(201);
    const htmlRes = await app(new Request("http://127.0.0.1/s/cafe-bruma/"));
    const html = await htmlRes.text();
    expect(html).toContain("#F5F0E6");
    expect(html).toContain("#5C3D2E");
    expect(html).toContain("#556B2F");
    expect(html).toContain("data-isymarket-anim");

    // Public catalog returns variants, shippable, shipping, logo_url, palette
    const cat = await call("GET", "/v1/public/stores/cafe-bruma");
    expect(cat.status).toBe(200);
    expect(cat.json.shipping.flat_fee_cents).toBe(4500);
    expect(cat.json.products.find((p: any) => p.sku === "BOLSA-250").variants[0].options).toEqual(["En grano", "Molido"]);
    expect(cat.json.products.find((p: any) => p.sku === "ESPRESSO").shippable).toBe(false);

    // 4. Online orders: reject invalid variant, reject DELIVERY with non-shippable drink, compute server-side shipping
    const badVar = await call("POST", "/v1/public/stores/cafe-bruma/orders", {
      items: [{ sku: "BOLSA-250", qty: 1, variant: { Presentación: "Soluble" } }],
    });
    expect(badVar.status).toBe(400);

    const badShipDrink = await call("POST", "/v1/public/stores/cafe-bruma/orders", {
      items: [{ sku: "ESPRESSO", qty: 1 }],
      delivery: { mode: "DELIVERY", address: "Colima 150, Roma Norte" },
    });
    expect(badShipDrink.status).toBe(400);

    // 1 bag ($220) + delivery ($45) = $265 MXN
    const ordPaidShip = await call("POST", "/v1/public/stores/cafe-bruma/orders", {
      items: [{ sku: "BOLSA-250", qty: 1, variant: { Presentación: "En grano" } }],
      delivery: { mode: "DELIVERY", address: "Colima 150, Roma Norte" },
    });
    expect(ordPaidShip.status).toBe(201);
    expect(ordPaidShip.json.order.subtotal_cents).toBe(22000);
    expect(ordPaidShip.json.order.shipping_cents).toBe(4500);
    expect(ordPaidShip.json.order.total_cents).toBe(26500);
    expect(ordPaidShip.json.order.items[0].variant).toEqual({ Presentación: "En grano" });

    // 2 bags with different variants ($440 >= $400) -> free shipping ($0)
    const ordFreeShip = await call("POST", "/v1/public/stores/cafe-bruma/orders", {
      items: [
        { sku: "BOLSA-250", qty: 1, variant: { Presentación: "En grano" } },
        { sku: "BOLSA-250", qty: 1, variant: { Presentación: "Molido" } },
      ],
      delivery: { mode: "DELIVERY", address: "Colima 150, Roma Norte" },
    });
    expect(ordFreeShip.status).toBe(201);
    expect(ordFreeShip.json.order.items.length).toBe(2);
    expect(ordFreeShip.json.order.subtotal_cents).toBe(44000);
    expect(ordFreeShip.json.order.shipping_cents).toBe(0);
    expect(ordFreeShip.json.order.total_cents).toBe(44000);
  });
});
