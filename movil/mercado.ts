/** Local preview of the public directory. This process never opens the payment clients. */
import { Database } from "bun:sqlite";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { listPublishedStores, publishedSnapshot } from "../src/commerce/sites";
import { listServices } from "../src/market/catalog";
// @ts-expect-error The practice server is a standalone JS module.
import { demo } from "./servidor.js";

export function directory(db: Database) {
  return db.transaction(() => {
    const shops = [];
    const services = [];
    // Do not depend on private delivery settings or openDb migrations for older demo databases.
    const published = db.query<{ id:string; published_version_id:string }, [string]>(
      "SELECT id, published_version_id FROM sites WHERE slug=? AND status='PUBLISHED'"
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
          products.push(row);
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

export function mobilePreview(db: Database, request: Request): Response {
  const path = new URL(request.url).pathname;
  if (request.method === "GET" && (path === "/" || path === "/index.html")) {
    const page = demo(request);
    const text = readFileSync(join(import.meta.dir, "index.html"), "utf8");
    return new Response(text.replace("<html ", '<html data-directorio="web" '), { headers: page.headers });
  }
  if (path !== "/directorio.json") return demo(request);
  const headers = { "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff", "Cross-Origin-Resource-Policy": "same-origin" };
  if (request.method !== "GET") return new Response(null, { status: 405, headers });
  try {
    return Response.json(directory(db), { headers });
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
    await Bun.write(Bun.stdout, JSON.stringify(directory(db)));
    db.close();
  } else {
    const server = Bun.serve({
      hostname: "127.0.0.1", port: Number(process.env.PORT || 18932), maxRequestBodySize: 1024,
      fetch: req => mobilePreview(db, req),
    });
    console.log("ISyMarket · Directorio público de práctica", server.url.href);
  }
}
