// Builds a self-contained static interactive demo of ISyMarket for GitHub Pages (dist-pages/).
// Usage: bun run scripts/build_pages.ts [outDir]
import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { compileDocumentToHtml, migrateSpecToDocument } from "../src/commerce/document";
import { installEditorBridge } from "../src/web/editor_bridge.js";
import type { ProductRow, SiteSpec } from "../src/commerce/sitegen";

const root = join(import.meta.dir, "..");
const webDir = join(root, "src/web");
const outDir = process.argv[2] ? join(root, process.argv[2]) : join(root, "dist-pages");

rmSync(outDir, { recursive: true, force: true });
mkdirSync(outDir, { recursive: true });
cpSync(webDir, outDir, { recursive: true });
cpSync(join(import.meta.dir, "pages_demo_shim.js"), join(outDir, "pages_demo_shim.js"));
// Lazy browser build of the same document compiler and patch validator used by Bun.
const editor = await Bun.build({
  entrypoints: [join(import.meta.dir, "pages_editor.ts")], target: "browser", format: "esm",
  minify: true, define: { "import.meta.dir": '"/"' },
});
if (!editor.success || !editor.outputs[0]) throw new AggregateError(editor.logs, "Static editor build failed");
writeFileSync(join(outDir, "pages_editor.js"), await editor.outputs[0].text());
writeFileSync(join(outDir, "editor_bridge_runtime.js"), `(${installEditorBridge.toString()})(document.currentScript.dataset.editorNonce);`);
writeFileSync(join(outDir, ".nojekyll"), "");

const rewriteFile = (rel: string, fn: (s: string) => string) => {
  const p = join(outDir, rel);
  writeFileSync(p, fn(readFileSync(p, "utf8")));
};

const commonAssetRewrites = (s: string) =>
  s
    .replaceAll('href="/font-inter.woff2"', 'href="./font-inter.woff2"')
    .replaceAll('href="/font-fraunces.woff2"', 'href="./font-fraunces.woff2"')
    .replaceAll('url("/font-inter.woff2")', 'url("./font-inter.woff2")')
    .replaceAll('url("/font-fraunces.woff2")', 'url("./font-fraunces.woff2")')
    .replaceAll('href="/icon.svg"', 'href="./icon.svg"')
    .replaceAll('href="/app.css"', 'href="./app.css"')
    .replaceAll('href="/descubre.css"', 'href="./descubre.css"')
    .replaceAll('src="/descubre.js"', 'src="./descubre.js"')
    .replaceAll('href="/facil.css"', 'href="./facil.css"')
    .replaceAll('href="/studio.css"', 'href="./studio.css"')
    .replaceAll('href="/tienda.css"', 'href="./tienda.css"')
    .replaceAll('src="/facil.js"', 'src="./facil.js"')
    .replaceAll('src="/studio.js"', 'src="./studio.js"')
    .replaceAll('src="/tienda.js"', 'src="./tienda.js"')
    .replaceAll('href="/facil"', 'href="./facil.html"')
    .replaceAll('href="/descubre"', 'href="./descubre.html"')
    .replaceAll('href="/studio"', 'href="./studio.html"')
    .replaceAll('href="/privacidad"', 'href="./privacidad.html"')
    .replaceAll('href="/privacidad.css"', 'href="./privacidad.css"')
    .replaceAll('href="/avisos.css"', 'href="./avisos.css"')
    .replaceAll('src="/first_visit.js"', 'src="./first_visit.js"')
    .replaceAll('src="/codi-logo-oficial.png"', 'src="./codi-logo-oficial.png"')
    .replaceAll('href="/"', 'href="./"');

// 1. HTML shells: rewrite paths + inject pages_demo_shim.js before module script
// The privacy notice is static (no module script, no demo shim): only its paths are rewritten.
rewriteFile("privacidad.html", commonAssetRewrites);
for (const html of ["index.html", "facil.html", "studio.html", "tienda.html", "descubre.html"]) {
  rewriteFile(html, (s) =>
    commonAssetRewrites(s).replace(
      /<script src="([^"]+)" type="module"><\/script>/,
      '<script src="./pages_demo_shim.js"></script>\n<script src="$1" type="module"></script>',
    ),
  );
}

// 2. CSS files: rewrite @font-face paths
for (const css of ["app.css", "facil.css", "studio.css", "tienda.css", "descubre.css", "privacidad.css", "avisos.css"]) {
  rewriteFile(css, commonAssetRewrites);
}

// 3. JS files: rewrite root-relative route & module paths for subpath hosting (/ISyMarket/)
rewriteFile("app.js", (s) =>
  s
    .replaceAll('href: "/facil"', 'href: "./facil.html"')
    .replaceAll('href: "/descubre"', 'href: "./descubre.html"')
    .replaceAll('href: "/studio"', 'href: "./studio.html"')
    .replaceAll('href: "/privacidad"', 'href: "./privacidad.html"')
    .replaceAll('src: "/pey-logo-blanco.svg"', 'src: "./pey-logo-blanco.svg"')
    .replaceAll('src: "/codi-logo-oficial.png"', 'src: "./codi-logo-oficial.png"')
    .replaceAll('src: "/pey_codi_dark.svg"', 'src: "./pey_codi_dark.svg"')
    .replaceAll('`${location.origin}/tienda/${s.slug}`', 'new URL("./tienda.html?slug=" + encodeURIComponent(s.slug), location.href).href')
    .replaceAll('`/tienda/${encodeURIComponent(demoStore)}`', '`./tienda.html?slug=${encodeURIComponent(demoStore)}`')
    .replaceAll('import("/showcase.js")', 'import("./showcase.js")'),
);

// avisos.js (primera visita compartida) y first_visit.js usan rutas relativas entre sí;
// sólo el enlace a la página de privacidad necesita reescritura en subruta.
rewriteFile("avisos.js", (s) => s.replaceAll('href: "/privacidad"', 'href: "./privacidad.html"'));

rewriteFile("descubre.js", (s) =>
  s.replaceAll('href: "/facil"', 'href: "./facil.html"')
    .replaceAll('`${location.origin}/s/${encodeURIComponent(c.slug)}/`', 'new URL(window.isymarketDemoStoreUrl(c.slug), location.href).href')
    .replaceAll('`/facil?', '`./facil.html?')
    .replaceAll('"/facil?', '"./facil.html?'),
);

rewriteFile("facil.js", (s) =>
  s
    .replaceAll('`/tienda/${state.slug}`', 'window.isymarketDemoStoreUrl(state.slug)')
    .replaceAll('`${location.origin}/s/${slugifyStoreName(d.name || "mi-tienda")}/`', 'new URL(window.isymarketDemoStoreUrl(state.slug || slugifyStoreName(d.name || "mi-tienda")), location.href).href')
    .replaceAll('`${location.origin}/s/${slug}/`', 'new URL(window.isymarketDemoStoreUrl(slug), location.href).href')
    .replaceAll('`${location.origin}/s/${s.slug}/`', 'new URL(window.isymarketDemoStoreUrl(s.slug), location.href).href')
    .replaceAll('`/studio`', '`./studio.html`')
    .replaceAll('"/studio"', '"./studio.html"'),
);

rewriteFile("studio.js", (s) =>
  s
    .replaceAll('`/s/${site.slug}/?v=${encodeURIComponent(site.published_version_id || Date.now())}`', 'window.isymarketDemoStoreUrl(site.slug)')
    .replaceAll('`/s/${site.slug}/`', 'window.isymarketDemoStoreUrl(site.slug)')
    .replaceAll('from "/studio_md.js"', 'from "./studio_md.js"')
    .replaceAll('`/tienda/${encodeURIComponent(String(site.slug || ""))}`', 'window.isymarketDemoStoreUrl(site.slug)')
    .replaceAll('new URL(storeUrl, location.origin)', 'new URL(storeUrl, location.href)')
    .replaceAll('`/facil?site=${encodeURIComponent(state.activeSiteId)}`', '`./facil.html?site=${encodeURIComponent(state.activeSiteId)}`')
    .replaceAll('"/facil"', '"./facil.html"')
    .replaceAll('`/tienda/${encodeURIComponent(slug)}`', '`./tienda.html?slug=${encodeURIComponent(slug)}`')
    .replaceAll('`/s/${encodeURIComponent(slug)}/`', 'window.isymarketDemoStoreUrl(slug)'),
);

// 4. tienda.js: support ?slug= and ?order= query parameters on GitHub Pages
rewriteFile("tienda.js", (s) =>
  s
    .replaceAll('`/s/${encodeURIComponent(m[2])}/`', 'window.isymarketDemoBackUrl(m[2])')
    .replaceAll('`/s/${encodeURIComponent(slug)}/`', 'window.isymarketDemoBackUrl(slug)')
    .replaceAll('setBack("/pedido/" + encodeURIComponent(lastOrder)', 'setBack("./tienda.html?order=" + encodeURIComponent(lastOrder)')
    .replaceAll('setBack("/",', 'setBack("./",')
    .replaceAll('href: "/"', 'href: "./"')
    .replaceAll('`/tienda/${encodeURIComponent(o.store.slug)}`', '`./tienda.html?slug=${encodeURIComponent(o.store.slug)}`')
    .replace(
      'location.assign("/pedido/" + encodeURIComponent(r.order.id))',
      'location.assign("./tienda.html?order=" + encodeURIComponent(r.order.id))',
    )
    .replace(
      '`/s/${encodeURIComponent(o.store.slug)}/`',
      'window.isymarketDemoStoreUrl(o.store.slug)',
    )
    .replace(
      'const m = location.pathname.match(/^\\/(tienda|pedido)\\/([A-Za-z0-9_-]+)$/);',
      'const sp = new URLSearchParams(location.search); const m = sp.get("order") ? ["", "pedido", sp.get("order")] : sp.get("slug") ? ["", "tienda", sp.get("slug")] : location.pathname.match(/^\\/(tienda|pedido)\\/([A-Za-z0-9_-]+)$/) || ["", "tienda", "tacos-lupe"];',
    ),
);

// 5. Pre-compile a real published storefront (/s/tacos-lupe/) via DocumentIR compiler
const demoSpec: SiteSpec = {
  name: "Tacos Doña Lupe",
  tagline: "Pastor, suadero y campechanos recién salidos",
  about: "Desde 1990 en la colonia. Haz tu pedido en línea y paga directo con CoDi.",
  theme: "clean-commerce",
  accent: "#e85d04",
  contact: { whatsapp: "5512345678", phone: "5512345678", email: "", address: "Calle 5 #12, Col. Centro" },
  faq: [{ q: "¿Hacen envíos?", a: "Sí, en toda la colonia en menos de 30 minutos." }],
};
const demoProducts: ProductRow[] = [
  { sku: "PASTOR", name: "Taco al pastor", price_cents: 2500, category: "Tacos", description: "Con piña y salsa verde", image_url: "" },
  { sku: "SUADERO", name: "Taco de suadero", price_cents: 2500, category: "Tacos", description: "Bien dorado en comal", image_url: "" },
  { sku: "AGUA", name: "Agua de horchata", price_cents: 3500, category: "Bebidas", description: "Medio litro con canela", image_url: "" },
];
const doc = migrateSpecToDocument(demoSpec);
const storeHtml = compileDocumentToHtml(doc, demoSpec, demoProducts, "../../tienda.html?slug=tacos-lupe").replace(
  "</head>",
  '<link rel="icon" href="../../icon.svg" type="image/svg+xml">\n</head>',
);
mkdirSync(join(outDir, "s/tacos-lupe"), { recursive: true });
writeFileSync(join(outDir, "s/tacos-lupe/index.html"), storeHtml);

console.log(`Built GitHub Pages interactive demo -> ${outDir}`);
