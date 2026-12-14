// bun run scripts/preview_pages.ts [carpeta generada con build_pages.ts] [puerto]
// Vista local de la demo con el modelo del servidor, sin base de datos ni cuentas reales.
import { join, resolve } from "node:path";
import { analyzeCatalogPhoto, CATALOG_PHOTO_INPUT_BYTES } from "../src/commerce/catalog_photo_ai";

export function previewPages(directory: string, port = 0) {
  const root = resolve(directory);
  const files = new Set(Array.from(new Bun.Glob("**/*").scanSync({ cwd: root, onlyFiles: true }),
    path => path.replaceAll("\\", "/")));
  if (!files.has("index.html") || !files.has("pages_demo_shim.js") || files.has("package.json"))
    throw new Error("Indica una copia compilada de Pages.");
  return Bun.serve({
    hostname: "127.0.0.1", port, maxRequestBodySize: CATALOG_PHOTO_INPUT_BYTES + 1,
    async fetch(req, server) {
      const { pathname: path, search } = new URL(req.url);
      if (req.headers.get("host") !== server.url.host) return new Response(null, { status: 403 });
      const headers = { "Cache-Control": "no-store", "Cross-Origin-Resource-Policy": "same-origin" };
      // Las rutas compartidas del servidor deben abrir el mismo HTML que el botón de Pages.
      // Redirigir también la variante con barra para resolver bien los recursos relativos.
      if ((req.method === "GET" || req.method === "HEAD") && files.has("descubre.html") &&
          (path === "/descubre" || path === "/descubre/")) {
        return new Response(null, { status: 302, headers: { ...headers, Location: "/descubre.html" + search } });
      }
      if (path === "/__preview/assist") {
        if (req.method !== "POST" || req.headers.get("origin") !== server.url.origin)
          return new Response(null, { status: 403 });
        if (req.headers.get("content-type") !== "application/octet-stream" ||
          Number(req.headers.get("content-length")) !== CATALOG_PHOTO_INPUT_BYTES)
          return new Response(null, { status: 400 });
        const rgb = new Uint8Array(await req.arrayBuffer());
        if (rgb.length !== CATALOG_PHOTO_INPUT_BYTES) return new Response(null, { status: 400 });
        try {
          const { mask, bounds } = await analyzeCatalogPhoto(rgb);
          return Response.json({ mask_base64: Buffer.from(mask).toString("base64"), bounds }, { headers });
        } catch {
          return Response.json({ error: { message: "CoDIA no pudo analizar esta foto. Prueba el ajuste manual." } },
            { status: 503, headers });
        }
      }
      const rel = path.slice(1) + (path.endsWith("/") ? "index.html" : "");
      if (req.method !== "GET" && req.method !== "HEAD" || !files.has(rel))
        return new Response(null, { status: 404 });
      const file = Bun.file(join(root, rel));
      if (rel === "index.html") {
        const html = (await file.text()).replace("<head>", '<head><meta name="ism-local-assist" content="1">');
        return new Response(html, { headers: { ...headers, "Content-Type": "text/html; charset=utf-8" } });
      }
      return new Response(file, { headers });
    },
  });
}

if (import.meta.main) {
  const server = previewPages(process.argv[2] || "dist-pages", Number(process.argv[3] || 8797));
  console.log("ISyMarket · demo local con CoDIA", server.url.href);
}
