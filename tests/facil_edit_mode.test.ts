import { describe, expect, test } from "bun:test";
import { harness } from "./helpers";
import { clampPhotoFraming, conditionLabel, defaultPhotoFraming, FIXTURE_PAYOUT, isHeicFile, normalizeOfferKind, parseStockAmount, validateClabe } from "../src/web/facil_logic.js";
import { convertHeicToJpeg, isHeicUpload } from "../src/commerce/image_convert";
import { servePublicFile, setProducts } from "../src/commerce/sites";
import { upsertMerchantOffer } from "../src/commerce/catalog_engine";
import { authenticate } from "../src/core/auth";
import { canonical, sha256Hex } from "../src/core/util";

// A 32×32 solid-color image encoded with libheif. Native HEIC codecs are optional on CI.
const HEIC_SAMPLE = "AAAAHGZ0eXBoZWljAAAAAG1pZjFoZWljbWlhZgAAAX1tZXRhAAAAAAAAACFoZGxyAAAAAAAAAABwaWN0AAAAAAAAAAAAAAAAAAAAACJpbG9jAAAAAERAAAEAAQAAAAABoQABAAAAAAAAABwAAAAjaWluZgAAAAAAAQAAABVpbmZlAgAAAAABAABodmMxAAAAAA5waXRtAAAAAAABAAAA/WlwcnAAAADdaXBjbwAAAHZodmNDAQNwAAAAkAAAAAAAHvAA/P34+AAADwNgAAEAGEABDAH//wNwAAADAJAAAAMAAAMAHroCQGEAAQAqQgEBA3AAAAMAkAAAAwAAAwAeoCCBBZbq5Ka5uAhoMCAAAAMDIAAAAwAhYgABAAZEAcFzwIkAAAATY29scm5jbHgAAQANAAaAAAAAFGlzcGUAAAAAAAAAQAAAAEAAAAAoY2xhcAAAACAAAAABAAAAIAAAAAH////gAAAAAv///+AAAAACAAAAEHBpeGkAAAAAAwgICAAAABhpcG1hAAAAAAAAAAEAAQWBAgMFhAAAACRtZGF0AAAAGCgBrxOA+BDhp//7EqK/XNX/YwK/OikM+A==";

describe("Editor posterior: lógica pura de fichas y fotos", () => {
  test("producto y servicio se normalizan; stock vacío significa sin límite", () => {
    expect(normalizeOfferKind("service")).toBe("service");
    expect(normalizeOfferKind("product")).toBe("product");
    expect(normalizeOfferKind(undefined)).toBe("product");
    expect(parseStockAmount("")).toEqual({ ok: true, amount: null, error: null });
    expect(parseStockAmount("0")).toEqual({ ok: true, amount: 0, error: null });
    expect(parseStockAmount("12")).toEqual({ ok: true, amount: 12, error: null });
    expect(parseStockAmount("1.5").ok).toBe(false);
    expect(parseStockAmount("-1").ok).toBe(false);
    expect(conditionLabel("usado")).toBe("Usado");
    expect(conditionLabel(undefined)).toBe("Nuevo");
  });

  test("encuadre se limita a zoom 1–2.5 y posición 0–100", () => {
    expect(clampPhotoFraming({ zoom: 99, x: -4, y: 140 })).toEqual({ zoom: 2.5, x: 0, y: 100 });
    expect(clampPhotoFraming({ zoom: "1.25", x: "40", y: "60" })).toEqual({ zoom: 1.25, x: 40, y: 60 });
    expect(clampPhotoFraming(null)).toEqual(defaultPhotoFraming());
  });

  test("HEIC se detecta por tipo o extensión; la cuenta fixture es una CLABE válida", () => {
    expect(isHeicFile({ name: "foto.HEIC", type: "" })).toBe(true);
    expect(isHeicFile({ name: "foto.bin", type: "image/heif" })).toBe(true);
    expect(isHeicFile({ name: "foto.jpg", type: "image/jpeg" })).toBe(false);
    expect(validateClabe(FIXTURE_PAYOUT.clabe).valid).toBe(true);
  });
});

describe("Editor posterior: persistencia de stock/condición en el servidor", () => {
  test("setProducts guarda y devuelve kind, stock_qty y condition; el servicio no lleva stock", async () => {
    const h = harness();
    const u = await h.user("edit_" + Math.random().toString(36).slice(2, 8));
    const prov = await u.call("POST", "/v1/providers", { display_name: "Editor", kind: "HUMAN", capabilities: ["commerce"] });
    const site = await u.call("POST", "/v1/sites", { provider_id: prov.json.id, slug: "editor-" + Math.random().toString(36).slice(2, 7), name: "Editor" });
    const id = site.json.id;
    const set = await u.call("POST", `/v1/sites/${id}/products`, {
      products: [
        { sku: "PLAYERA", name: "Playera", price_cents: 19900, kind: "PRODUCT", stock_qty: 7, condition: "USED" },
        { sku: "REPARACION", name: "Reparación", price_cents: 25000, kind: "SERVICE" },
      ],
    });
    expect(set.status).toBe(201);
    const got = await u.call("GET", `/v1/sites/${id}`);
    const bySku = Object.fromEntries(got.json.products.map((p: any) => [p.sku, p]));
    expect(bySku.PLAYERA.kind).toBeUndefined();
    expect(bySku.PLAYERA.stock_qty).toBe(7);
    expect(bySku.PLAYERA.condition).toBe("USED");
    expect(bySku.REPARACION.kind).toBe("SERVICE");
    expect(bySku.REPARACION.stock_qty).toBeUndefined();
    expect(bySku.REPARACION.condition).toBeUndefined();
    h.db.close();
  });

  test("el inventario ya rastreado en merchant_offers manda: el editor no lo duplica ni lo reemplaza", async () => {
    const h = harness();
    const u = await h.user("inv_" + Math.random().toString(36).slice(2, 8));
    const prov = await u.call("POST", "/v1/providers", { display_name: "Inventario", kind: "HUMAN", capabilities: ["commerce"] });
    const site = await u.call("POST", "/v1/sites", { provider_id: prov.json.id, slug: "inv-" + Math.random().toString(36).slice(2, 7), name: "Inventario" });
    const id = site.json.id;
    // Inventario existente en el servidor (otra sesión / terminal): 40 piezas rastreadas.
    const p = authenticate(h.db, "Bearer " + u.token);
    await upsertMerchantOffer(h.db, p, id, { sku: "PLAYERA", name: "Playera", price_cents: 19900, track_inventory: true, stock_qty: 40 });

    // El editor guarda su ficha con stock=7 y condición=usado.
    const set = await u.call("POST", `/v1/sites/${id}/products`, {
      products: [{ sku: "PLAYERA", name: "Playera edición", price_cents: 19900, stock_qty: 7, condition: "USED" }],
    });
    expect(set.status).toBe(201);
    const got = await u.call("GET", `/v1/sites/${id}`);
    const prod = got.json.products.find((x: any) => x.sku === "PLAYERA");
    expect(prod.stock_qty).toBe(40); // inventario del servidor, no el 7 del editor
    expect(prod.condition).toBe("USED");
    const offer = h.db.query("SELECT stock_qty, track_inventory, available FROM merchant_offers WHERE site_id = ? AND sku = 'PLAYERA'").get(id) as any;
    expect(Number(offer.stock_qty)).toBe(40);
    expect(Number(offer.track_inventory)).toBe(1);
    expect(Number(offer.available)).toBe(1);
    expect(h.db.query("SELECT count(*) AS n FROM merchant_offers WHERE site_id = ? AND sku = 'PLAYERA'").get(id)).toEqual({ n: 1 });

    // Actualización parcial (sin stock ni condición) conserva metadatos e inventario.
    await setProducts(h.db, p, id, { products: [{ sku: "PLAYERA", name: "Playera edición 2", price_cents: 21900 }] });
    const got2 = await u.call("GET", `/v1/sites/${id}`);
    const prod2 = got2.json.products.find((x: any) => x.sku === "PLAYERA");
    expect(prod2.name).toBe("Playera edición 2");
    expect(prod2.stock_qty).toBe(40);
    expect(prod2.condition).toBe("USED");
    h.db.close();
  });
});
describe("Editor posterior: carga HEIC y vitrinas publicadas", () => {
  test("una foto HEIC se sube convertida a JPEG por la API de medios", async () => {
    const heic = Uint8Array.from(Buffer.from(HEIC_SAMPLE, "base64"));
    expect(isHeicUpload(heic, "image/heic", "foto.heic")).toBe(true);
    const jpeg = await convertHeicToJpeg(heic);
    expect(Array.from(jpeg.slice(0, 3))).toEqual([255, 216, 255]);

    const h = harness();
    const u = await h.user("heic_" + Math.random().toString(36).slice(2, 8));
    const prov = await u.call("POST", "/v1/providers", { display_name: "HEIC", kind: "HUMAN", capabilities: ["commerce"] });
    const site = await u.call("POST", "/v1/sites", { provider_id: prov.json.id, slug: "heic-" + Math.random().toString(36).slice(2, 7), name: "HEIC" });
    const res = await u.call("POST", `/v1/sites/${site.json.id}/media`, {
      data_base64: Buffer.from(heic).toString("base64"),
      filename: "foto.heic",
      mime: "image/heic",
      role: "logo",
    });
    expect(res.status).toBe(201);
    expect(res.json.mime).toBe("image/jpeg");
    expect(res.json.url).toMatch(/^\/media\/med_[0-9a-z]{26}\.jpg$/);
    h.db.close();
  });

  test("una vitrina publicada sin enlace recibe «Comprar en ISyMarket» al servirse, sin cambiar el snapshot", async () => {
    const h = harness();
    const u = await h.user("pub_" + Math.random().toString(36).slice(2, 8));
    const prov = await u.call("POST", "/v1/providers", { display_name: "Publicada", kind: "HUMAN", capabilities: ["commerce"] });
    const slug = "vieja-" + Math.random().toString(36).slice(2, 7);
    const site = await u.call("POST", "/v1/sites", { provider_id: prov.json.id, slug, name: "Vieja" });
    const id = site.json.id;
    const versionId = "ver_" + crypto.randomUUID().replaceAll("-", "").slice(0, 26);
    const oldHtml = `<!doctype html><html><head><style>:root{--color-accent:#b45309}.ism-nav a{color:#111}</style></head><body><header class="ism-header"><div class="ism-brand">Vieja</div><nav class="ism-nav" aria-label="Principal"><a href="#productos">Productos</a><a href="#contacto">Contacto</a><a class="ism-btn" href="/tienda/${slug}">Hacer pedido</a></nav></header><main>Contenido intacto</main></body></html>`;
    const bytes = new TextEncoder().encode(oldHtml);
    const now = new Date().toISOString();
    h.db.query("INSERT INTO site_versions (id, site_id, n, spec, products, build_sha256, build_ms, created_by, created_at) VALUES (?,?,1,?,?,?,0,?,?)")
      .run(versionId, id, canonical({ name: "Vieja" }), canonical([]), sha256Hex(bytes), u.id, now);
    h.db.query("INSERT INTO site_version_files (version_id, path, mime, content, sha256) VALUES (?,?,?,?,?)")
      .run(versionId, "index.html", "text/html; charset=utf-8", bytes, sha256Hex(bytes));
    h.db.query("UPDATE sites SET status = 'PUBLISHED', published_version_id = ? WHERE id = ?").run(versionId, id);

    const first = servePublicFile(h.db, slug, "index.html")!;
    const html = await first.text();
    expect(html).toContain(`href="/tienda/${slug}"`);
    expect(html).toContain("Comprar en ISyMarket");
    expect(html).toContain("Contenido intacto");
    expect(html).toContain("Hacer pedido");
    expect((html.match(/Comprar en ISyMarket/g) || []).length).toBe(1);

    const second = await servePublicFile(h.db, slug, "index.html")!.text();
    expect((second.match(/Comprar en ISyMarket/g) || []).length).toBe(1);
    // El snapshot publicado sigue sin el enlace inyectado.
    const stored = h.db.query("SELECT content FROM site_version_files WHERE version_id = ? AND path = 'index.html'").get(versionId) as { content: Uint8Array };
    expect(new TextDecoder().decode(stored.content)).not.toContain("Comprar en ISyMarket");
    h.db.close();
  });
});
