// Destino tras el aviso y al cerrar el comercial: una sola regla.
// URL parseada, mismo origen y ruta interna válida; vacío o rechazado devuelve null
// y quien navega vuelve al inicio de la app. Sin DOM, para probarla con bun test.

const ROUTED = /^\/(tienda|pedido)\/[A-Za-z0-9_-]+$/;
const PUBLISHED = /^\/s\/[A-Za-z0-9_-]+\/?$/;
const PAGES = new Set(["/", "/index.html", "/descubre", "/facil", "/studio", "/privacidad"]);
const PAGES_HTML = /^\/(index|descubre|facil|studio|tienda|privacidad)\.html$/;

// Rutas que el build de GitHub Pages genera de verdad dentro de /ISyMarket/.
// Las rutas limpias del servidor Bun (/descubre, /tienda/<slug>) no existen como
// archivos: en Pages se traducen a su .html (con ?slug= / ?order= cuando toca).
const PAGES_FILES = new Map([
  ["/", "/"],
  ["/index.html", "/index.html"],
  ["/descubre", "/descubre.html"],
  ["/descubre.html", "/descubre.html"],
  ["/facil", "/facil.html"],
  ["/facil.html", "/facil.html"],
  ["/studio", "/studio.html"],
  ["/studio.html", "/studio.html"],
  ["/privacidad", "/privacidad.html"],
  ["/privacidad.html", "/privacidad.html"],
  ["/tienda.html", "/tienda.html"],
]);

/** Destino bajo el prefijo de Pages, o null si la ruta no fue generada. */
function pagesDestination(pathname, search, hash, prefix) {
  let rel = pathname;
  if (prefix && (rel === prefix || rel.startsWith(prefix + "/"))) rel = rel.slice(prefix.length) || "/";
  const page = PAGES_FILES.get(rel);
  if (page) return prefix + page + search + hash;
  let m = /^\/tienda\/([A-Za-z0-9_-]+)$/.exec(rel);
  if (m) {
    const q = new URLSearchParams(search);
    q.set("slug", m[1]);
    return prefix + "/tienda.html?" + q.toString() + hash;
  }
  m = /^\/pedido\/([A-Za-z0-9_-]+)$/.exec(rel);
  if (m) {
    const q = new URLSearchParams(search);
    q.set("order", m[1]);
    return prefix + "/tienda.html?" + q.toString() + hash;
  }
  // El build sólo precompila la tienda de muestra; cualquier otro slug daría 404.
  m = /^\/s\/([A-Za-z0-9_-]+)\/?$/.exec(rel);
  if (m && m[1] === "tacos-lupe") return prefix + "/s/tacos-lupe/" + search + hash;
  return null;
}

/** Ruta de montaje de la app ("" en el servidor Bun, "/ISyMarket" en GitHub Pages). */
export function mountPrefix(href) {
  try {
    const p = new URL("./", href).pathname;
    return p === "/" ? "" : p.replace(/\/+$/, "");
  } catch {
    return "";
  }
}

/** ¿La ruta (ya sin el prefijo de montaje) es una ruta interna de la app? */
export function isInternalRoute(pathname, prefix = "") {
  let p = pathname;
  if (prefix && (p === prefix || p.startsWith(prefix + "/"))) p = p.slice(prefix.length) || "/";
  return PAGES.has(p) || PAGES_HTML.test(p) || ROUTED.test(p) || PUBLISHED.test(p);
}

/** Destino interno normalizado (ruta + búsqueda + fragmento) o null si vacío o rechazado. */
export function internalDestination(dest, { href, prefix } = {}) {
  if (typeof dest !== "string") return null;
  const target = dest.trim();
  if (!target) return null;
  const baseHref = href || (typeof location !== "undefined" ? location.href : "http://localhost/");
  const mount = prefix === undefined ? mountPrefix(baseHref) : prefix;
  let u;
  try {
    u = new URL(target, baseHref);
  } catch {
    return null;
  }
  if (u.protocol !== "http:" && u.protocol !== "https:") return null;
  if (u.username || u.password) return null;
  if (u.origin !== new URL(baseHref).origin) return null;
  // En GitHub Pages todo destino interno se queda dentro del prefijo y sólo puede
  // apuntar a lo que el build generó; si no, se rechaza y se vuelve al inicio.
  if (mount) return pagesDestination(u.pathname, u.search, u.hash, mount);
  if (!isInternalRoute(u.pathname)) return null;
  return u.pathname + u.search + u.hash;
}
