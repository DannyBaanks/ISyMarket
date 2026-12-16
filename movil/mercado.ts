/** Local preview of the public directory. This process never opens the payment clients. */
import { Database } from "bun:sqlite";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { listPublishedStores, publishedSnapshot } from "../src/commerce/sites";
import { listServices } from "../src/market/catalog";
// @ts-expect-error The practice server is a standalone JS module.
import { demo } from "./servidor.js";

const localImage = /^\/media\/(med_[0-9a-z]{26})\.(jpg|png|webp)$/;
const mediaTypes: Record<string,string> = { jpg: "image/jpeg", png: "image/png", webp: "image/webp" };

export function directory(db: Database) {
  return db.transaction(() => {
    const shops = [];
    const services = [];
    // Do not depend on private delivery settings or openDb migrations for older demo databases.
    const published = db.query<{ id:string; published_version_id:string }, [string]>(
      "SELECT id, published_version_id FROM sites WHERE slug=? AND status='PUBLISHED'"
    );
    const owns = db.query<{ id: string }, [string, string, string]>(
      "SELECT id FROM site_media WHERE id=? AND site_id=? AND mime=?"
    );
    for (const store of listPublishedStores(db)) {
      if (!store.types.length) continue;
      const site = published.get(store.slug);
      if (!site) continue;
      const products = [];
      for (const item of publishedSnapshot(db, site.id, site.published_version_id).products) {
        const row = { name: item.name, price: item.price_cents, category: item.category || "" };
        if (item.kind === "SERVICE") {
          services.push({ ...row, provider: store.name, description: item.description || "" });
        } else {
          // Only reference a file owned by this published store. Never request third-party URLs.
          const ref = localImage.exec(item.image_url);
          const photo = ref && owns.get(ref[1]!, site.id, mediaTypes[ref[2]!]!) ? item.image_url : undefined;
          products.push({ ...row, photo });
        }
      }
      if (products.length) shops.push({ name: store.name, tagline: store.tagline || "", products });
    }
    for (const row of listServices(db, {}) as Record<string, unknown>[]) {
      services.push({
        name: row.title, price: row.price_cents, category: "", provider: row.provider_name,
        description: row.description, days: row.delivery_days,
      });
    }
    return { shops, services };
  })();
}

function readImage(db: Database, path: string) {
  const ref = localImage.exec(path);
  if (!ref) return null;
  return db.query<{ content: Uint8Array; mime: string }, [string, string]>(
    "SELECT content, mime FROM site_media WHERE id=? AND mime=?"
  ).get(ref[1]!, mediaTypes[ref[2]!]!);
}

// The phone has no browser network access. Only embed compact thumbnails for the
// current published products, without EXIF, in the optional offline package.
export async function bundledDirectory(db: Database) {
  const data = directory(db);
  let remaining = 6 * 1024 * 1024;
  for (const store of data.shops) {
    for (const item of store.products) {
      if (!item.photo) continue;
      const path = item.photo;
      item.photo = undefined;
      if (remaining <= 0) continue;
      const image = readImage(db, path);
      if (!image) continue;
      try {
        const { default: sharp } = await import("sharp");
        const jpeg = await sharp(image.content, { limitInputPixels: 24_000_000 })
          .rotate().resize(160, 160, { fit: "cover" }).jpeg({ quality: 82 }).toBuffer();
        remaining -= jpeg.length;
        if (remaining >= 0) item.photo = "data:image/jpeg;base64," + jpeg.toString("base64");
      } catch { /* Invalid images use the standard product icon. */ }
    }
  }
  return data;
}

export function mobilePreview(db: Database, request: Request): Response {
  const path = new URL(request.url).pathname;
  if (request.method === "GET" && (path === "/" || path === "/index.html")) {
    const page = demo(request);
    const text = readFileSync(join(import.meta.dir, "index.html"), "utf8");
    return new Response(text.replace("<html ", '<html data-directorio="web" '), { headers: page.headers });
  }
  if (path !== "/directorio.json" && !localImage.test(path)) return demo(request);
  const headers = { "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff", "Cross-Origin-Resource-Policy": "same-origin" };
  if (request.method !== "GET") return new Response(null, { status: 405, headers });
  try {
    const data = directory(db);
    if (path === "/directorio.json") return Response.json(data, { headers });
    // Recheck publication on every request, including requests for stale image URLs.
    if (data.shops.some(shop => shop.products.some(item => item.photo === path))) {
      const image = readImage(db, path);
      if (image) return new Response(new Uint8Array(image.content), { headers: { ...headers, "Content-Type": image.mime } });
    }
    return new Response(null, { status: 404, headers });
  } catch {
    return Response.json(null, { status: 503, headers });
  }
}

if (import.meta.main) {
  const path = Bun.argv[2];
  if (!path) throw new Error("Indica la ruta de la base web de práctica.");
  const db = new Database(path, { readonly: true });
  db.exec("PRAGMA query_only = ON");
  if (Bun.argv[3] === "--exportar") {
    await Bun.write(Bun.stdout, JSON.stringify(await bundledDirectory(db)));
    db.close();
  } else {
    const server = Bun.serve({
      hostname: "127.0.0.1", port: Number(process.env.PORT || 18932), maxRequestBodySize: 1024,
      fetch: req => mobilePreview(db, req),
    });
    console.log("ISyMarket · Directorio público de práctica", server.url.href);
  }
}
