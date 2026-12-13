// ---------- primera visita: aviso de privacidad (demo y operaciones reales) y cookies ----------
// Módulo compartido por la portada (app.js) y las entradas directas
// (descubre/facil/studio/tienda vía first_visit.js): la aceptación, su versión y las
// preferencias de cookies viven en las mismas claves de localStorage en todas las páginas.
// Dos avisos, sin duplicar texto: en demo (fixture/off o GitHub Pages) se muestra el aviso
// de la DEMOSTRACIÓN (aviso_demo.js); en modo real — y también mientras el modo siga
// desconocido (sin /v1/config) — se lee íntegro el documento canónico de operaciones
// reales (/privacidad, PR #23) dentro de la misma tarjeta. No se exige aceptar Términos
// que todavía no tienen texto aprobado.

import { DEMO_GUIDE, demoInfoRows, demoNoticeDoc } from "./aviso_demo.js";

export const CONSENT_VERSION = "2026-12-12";
const CONSENT_KEY = "ism.consent";
const COOKIE_KEY = "ism.cookies";
const COOKIE_DEFAULTS = { essential: true, analytics: false, media: false };

const keep = (k) => k != null && k !== false && k !== "";
function h(tag, attrs = {}, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false) continue;
    if (k.startsWith("on")) el.addEventListener(k.slice(2), v);
    else if (k === "class") el.className = v;
    else el.setAttribute(k, v === true ? "" : v);
  }
  for (const k of kids.flat()) if (keep(k)) el.append(k instanceof Node ? k : document.createTextNode(String(k)));
  return el;
}
const icon = (name) => h("span", { class: `i i-${name}`, "aria-hidden": "true" });
function avisosToast(msg) {
  let t = document.getElementById("toast");
  if (!t) { t = h("div", { id: "toast", role: "status", "aria-live": "polite" }); document.body.append(t); }
  t.textContent = msg;
  t.className = "show";
  setTimeout(() => { t.className = ""; t.textContent = ""; }, 3200);
}

const LEGAL = {
  terms: {
    title: "Términos de uso",
    intro: "El texto definitivo está pendiente de aprobación. Este espacio queda preparado para incorporarlo; el resumen de abajo es de trabajo y no sustituye al documento aprobado.",
    points: [
      "Consulta el modo de pagos antes de confirmar un cobro. En modo real, autorizar un pago en tu banco puede mover dinero.",
      "En modo de prueba los cobros son simulados. Si los cobros están desactivados, el servidor no puede generarlos.",
    ],
  },
};

export function readCookies() {
  try { return { ...COOKIE_DEFAULTS, ...(JSON.parse(localStorage.getItem(COOKIE_KEY) || "null") || {}), essential: true }; }
  catch { return { ...COOKIE_DEFAULTS }; }
}
function consentState() { try { return JSON.parse(localStorage.getItem(CONSENT_KEY) || "null"); } catch { return null; } }
// La aceptación nueva es del aviso de privacidad; se sigue aceptando el registro
// anterior con terms:true para no romper recorridos ya pre-aceptados en pruebas.
export function hasConsent() { const c = consentState(); return !!c && c.version === CONSENT_VERSION && (c.privacy === true || c.terms === true); }
// Configuración efectiva: sólo «live» es la versión real; «fixture» y «off» son demo.
export function isRealMode(cfg) {
  const mode = typeof cfg === "string" ? cfg : cfg && cfg.payments_mode;
  return mode === "live" || (!!cfg && cfg.payments_real === true);
}
// Demo CONFIRMADA: sólo cuando /v1/config (o quien llama, ya con el modo en la mano)
// dice fixture/off o browser_demo (Pages). Un modo desconocido NO es demo: hasta saber
// lo contrario se muestra el aviso de producción.
export function isDemoMode(cfg) {
  if (!cfg || isRealMode(cfg)) return false;
  if (typeof cfg === "string") return cfg === "fixture" || cfg === "off";
  return cfg.payments_mode === "fixture" || cfg.payments_mode === "off" || cfg.browser_demo === true;
}
// /v1/config se pide una vez por página y queda en caché del módulo; también sirve
// quien ya tenga el objeto completo (setLegalConfig, pruebas sin red).
let cfgPromise = null;
export function setLegalConfig(cfg) {
  if (cfg && typeof cfg === "object") cfgPromise = Promise.resolve(cfg);
}
export function ensureConfig() {
  if (!cfgPromise) {
    cfgPromise = fetch("/v1/config", { headers: { accept: "application/json" } })
      .then((r) => (r.ok ? r.json() : null))
      .catch(() => null);
  }
  return cfgPromise;
}
export function saveCookies(next) {
  const clean = { essential: true, analytics: !!next.analytics, media: !!next.media };
  try { localStorage.setItem(COOKIE_KEY, JSON.stringify(clean)); } catch {}
  const c = consentState();
  if (c) { try { localStorage.setItem(CONSENT_KEY, JSON.stringify({ ...c, cookies: clean })); } catch {} }
  return clean;
}
function cookieToggle(prefs, key, label, text, locked = false) {
  const input = h("input", { type: "checkbox", checked: prefs[key] ? true : null, disabled: locked ? true : null });
  input.addEventListener("change", () => { prefs[key] = input.checked; });
  return h("label", { class: "cookie-row" + (locked ? " locked" : "") }, input,
    h("span", {}, h("b", {}, label), h("em", {}, text)));
}
export async function openLegal(kind, draft, onSave) {
  const prefs = draft || readCookies();
  // El contenido del diálogo de cookies depende del modo real (/v1/config, en caché): en demo
  // muestra dónde viven los datos y cómo controlarlos, sin casillas que no existan.
  let cfg = null;
  if (kind === "cookies") {
    try { cfg = await Promise.race([ensureConfig(), new Promise((res) => setTimeout(() => res(null), 900))]); } catch { cfg = null; }
  }
  const demo = isDemoMode(cfg);
  // «Indispensables» siempre; «video» sólo si hay comercial (en demo, /v1/config lo dice).
  const showMedia = demo ? !!cfg?.video_url : (cfg == null || !!cfg?.video_url);
  const dlg = h("dialog", { class: "legal-dlg", "aria-labelledby": "legal-title" });
  const close = h("button", { type: "button", class: "ghost", onclick: () => dlg.close() }, "Cerrar");
  const body = [];
  if (kind === "cookies") {
    body.push(
      h("p", { class: "legal-lead" }, demo
        ? DEMO_GUIDE
        : "Las cookies indispensables guardan tu aceptación y tus preferencias. Las opcionales están apagadas hasta que las elijas y no cargan contenido de terceros."));
    if (demo) body.push(h("ul", { class: "consent-info" },
      demoInfoRows(cfg).map((r) => h("li", {}, h("b", {}, r.t), h("span", {}, r.x)))));
    body.push(h("div", { class: "cookie-list" },
      cookieToggle(prefs, "essential", "Indispensables", "Guardan tu aceptación y tus preferencias. Siempre activas.", true),
      showMedia && cookieToggle(prefs, "media", "Opcionales: video", "Permiten cargar el reproductor del comercial cuando exista.", false)));
  } else {
    const doc = LEGAL[kind];
    body.push(
      h("p", { class: "legal-lead" }, doc.intro),
      h("ul", { class: "legal-points" }, doc.points.map((p) => h("li", {}, p))));
  }
  dlg.append(
    h("div", { class: "legal-head" }, h("h2", { id: "legal-title" }, kind === "cookies" ? "Preferencias de cookies" : LEGAL[kind].title), close),
    ...body,
    h("div", { class: "legal-actions" },
      kind === "cookies"
        ? h("button", { type: "button", class: "primary", onclick: () => { saveCookies(prefs); avisosToast("Preferencias de cookies guardadas"); onSave?.(prefs); dlg.close(); } }, "Guardar preferencias")
        : h("button", { type: "button", class: "primary", onclick: () => dlg.close() }, "Entendido")));
  document.body.append(dlg);
  dlg.showModal();
  dlg.addEventListener("close", () => dlg.remove());
  close.focus();
}

/** Capa de primera visita. El pie («Aceptar y continuar») queda fijo y visible incluso
 *  a 319×533: el cuerpo hace scroll, la decisión nunca se corta.
 *  «Aviso de privacidad» abre el aviso DENTRO de esta tarjeta, con «Volver»; no navega ni
 *  abre pestañas. En demo CONFIRMADA (fixture/off o browser_demo) la tarjeta es la de la
 *  demostración (aviso_demo.js): texto guía, filas con datos reales y aviso integral
 *  propio, sin cláusulas de cobros reales ni de Pey como procesador. En modo real —y
 *  también mientras el modo siga desconocido— se lee íntegro el documento canónico de
 *  operaciones reales (/privacidad, PR #23), que nunca se elimina.
 *  No hay casilla de Términos pendientes; el modo sale de /v1/config. */
export function showConsent(onAccept, knownMode) {
  if (document.getElementById("consent-layer")) return;
  const draft = readCookies();
  let mode = knownMode || null;        // payments_mode, si quien llama ya lo sabe (app.js)
  let cfg = null;                      // /v1/config completo (llega una vez, en caché)
  let demo = isDemoMode(mode);         // modo desconocido => todavía NO es demo
  let layer;
  const accept = h("button", { type: "button", class: "primary consent-accept" }, "Aceptar y continuar");
  accept.addEventListener("click", () => {
    const chosen = saveCookies(draft);
    try { localStorage.setItem(CONSENT_KEY, JSON.stringify({ version: CONSENT_VERSION, privacy: true, cookies: chosen, at: new Date().toISOString() })); } catch {}
    document.documentElement.classList.remove("consent-open");
    layer.remove();
    onAccept?.();
  });
  const cookieRow = (key, label, text, locked) => cookieToggle(draft, key, label, text, locked);

  // ---- documento de privacidad dentro de la tarjeta ----
  // Mismo documento canónico, cero texto duplicado: se descarga /privacidad (o su
  // equivalente relativo en subruta de GitHub Pages) y se reconstruye nodo por nodo,
  // copiando SÓLO texto y enlaces seguros. Nunca innerHTML.
  let privLoaded = false;
  let privCanonical = false;   // true si el documento cargado es el de operaciones reales
  const privUrls = (() => {
    const dir = location.pathname.replace(/[^/]*$/, "");
    const urls = [];
    if (/\.html$/.test(location.pathname)) urls.push(new URL("privacidad.html", location.href).href);
    urls.push(new URL("privacidad.html", location.origin + dir).href, new URL("/privacidad", location.origin).href);
    return [...new Set(urls)];
  })();
  const ALLOWED = { H1: "h1", H2: "h2", H3: "h3", H4: "h4", P: "p", UL: "ul", OL: "ol", LI: "li", TABLE: "table", THEAD: "thead", TBODY: "tbody", TR: "tr", TH: "th", TD: "td", STRONG: "strong", EM: "em", B: "b", I: "i", BR: "br", A: "a", DIV: "div" };
  const CLASS_MAP = { "pv-table-wrap": "consent-doc-tablewrap", "pv-meta": "consent-doc-meta", "pv-foot": "consent-doc-foot" };
  const safeHref = (u) => {
    try { const x = new URL(u, location.href); return /^https?:$/.test(x.protocol) || u.startsWith("mailto:") ? x.href : null; }
    catch { return null; }
  };
  // Reconstruye el documento canónico nodo por nodo: sólo texto y enlaces seguros. Nunca innerHTML.
  const rebuild = (node, target) => {
    for (const child of node.childNodes) {
      if (child.nodeType === Node.TEXT_NODE) { target.append(document.createTextNode(child.textContent)); continue; }
      if (child.nodeType !== Node.ELEMENT_NODE) continue;
      const tag = ALLOWED[child.tagName];
      if (!tag) { rebuild(child, target); continue; }        // contenedor sin rol: se atraviesa
      const el = document.createElement(tag);
      if (tag === "a") {
        const href = safeHref(child.getAttribute("href"));
        if (!href) { rebuild(child, target); continue; }     // enlace no seguro: sólo su texto
        el.href = href; el.target = "_blank"; el.rel = "noopener noreferrer";
      }
      const cls = CLASS_MAP[child.className];
      if (cls) el.className = cls;
      target.append(el);
      rebuild(child, el);
    }
  };
  const back = () => { docHost.hidden = true; home.hidden = false; foot.hidden = false; document.getElementById("consent-title")?.focus(); };
  const docHost = h("div", { class: "consent-doc", hidden: true },
    h("button", { type: "button", class: "consent-doc-back", onclick: back }, "« Volver"));
  // Vista principal: se construye una vez; leer el aviso sólo oculta/muestra, nunca
  // re-renderiza, así las preferencias conservan lo marcado.
  const kicker = h("p", { class: "consent-kicker" }, "ISyMarket");
  const lead = h("p", { class: "consent-lead" }, "Antes de continuar, revisa quién trata tus datos y elige tus cookies.");
  const paintMode = () => {
    const modes = {
      fixture: ["Modo prueba", "Los cobros son simulados y no mueven dinero."],
      live: ["Cobros reales", "Autorizar un pago en tu banco puede mover dinero."],
      off: ["Cobros desactivados", "Este servidor no puede generar cobros."],
    };
    const [label, description] = Object.hasOwn(modes, mode) ? modes[mode] : ["", ""];
    kicker.textContent = label ? "ISyMarket · " + label : "ISyMarket";
    lead.textContent = demo
      ? DEMO_GUIDE
      : (description ? description + " " : "") + "Antes de continuar, revisa quién trata tus datos y elige tus cookies.";
    if (layer) layer.dataset.mode = demo ? "demo" : label ? mode : "unknown";
  };
  // Cuerpo central: kicker/h2/lead/botones se crean una sola vez; infoHost cambia según
  // el modo CONFIRMADO (filas reales de la demo o lista de cookies), conservando draft.
  const infoHost = h("div");
  const note = h("p", { class: "consent-note" });
  const paintInfo = () => {
    infoHost.replaceChildren();
    note.textContent = demo && cfg
      ? "Todo lo anterior se borra desde la configuración de tu navegador; las preferencias se cambian en «Preferencias de privacidad»."
      : "Puedes cambiar las cookies después desde «Preferencias de privacidad».";
    if (demo && cfg) {
      infoHost.className = "";
      infoHost.append(h("ul", { class: "consent-info" },
        demoInfoRows(cfg).map((r) => h("li", {}, h("b", {}, r.t), h("span", {}, r.x)))));
    } else {
      infoHost.className = "cookie-list consent-cookies";
      infoHost.append(
        cookieRow("essential", "Indispensables", "Guardan tu aceptación y tus preferencias. Siempre activas.", true),
        (cfg == null || !!cfg.video_url) && cookieRow("media", "Opcionales: video", "Permiten cargar el reproductor del comercial cuando exista.", false));
    }
  };
  const home = h("div", { class: "consent-home" },
    kicker,
    h("h2", { id: "consent-title", tabindex: "-1" }, "Antes de entrar"),
    lead,
    h("div", { class: "consent-links" },
      h("button", { type: "button", class: "consent-link", onclick: () => showDoc() }, "Aviso de privacidad"),
      h("button", { type: "button", class: "consent-link", onclick: () => openLegal("cookies", draft) }, "Preferencias de cookies")),
    infoHost,
    note);
  const foot = h("div", { class: "consent-foot" },
    h("div", { class: "consent-actions" }, accept));
  // En demo confirmada el aviso integral de la DEMO se construye localmente desde
  // aviso_demo.js (sin fetch); el canónico de operaciones reales sólo se descarga en
  // modo real o desconocido. Nunca se mezclan: una vez confirmado el modo no vuelve a
  // cambiarse, y el de operaciones reales sigue accesible por su enlace.
  // Enlace al aviso de operaciones reales: mismo hermano relativo que privUrls ya calcula
  // (GitHub Pages bajo /ISyMarket/ y servidor, que también sirve /privacidad.html) + ?real=1.
  const realNoticeHref = () => {
    const raw = privUrls[0];
    return raw + (raw.includes("?") ? "&" : "?") + "real=1";
  };
  const mountDemoDoc = () => {
    docHost.querySelector(".consent-doc-main, .consent-doc-error")?.remove();
    docHost.append(demoNoticeDoc(cfg || { payments_mode: mode || "fixture" }, realNoticeHref()));
    privLoaded = true;
    privCanonical = false;
    docHost.scrollTop = 0;
  };
  const showDoc = async () => {
    home.hidden = true; foot.hidden = true; docHost.hidden = false;
    if (privLoaded) { docHost.querySelector(".consent-doc-back").focus(); return; }
    if (demo && cfg) { mountDemoDoc(); docHost.querySelector(".consent-doc-back").focus(); return; }
    for (const url of privUrls) {
      try {
        const res = await fetch(url, { credentials: "same-origin" });
        const text = await res.text();
        if (!res.ok || !text.includes("<h1>Aviso de privacidad</h1>") || !text.includes("1. Quién es responsable")) throw new Error("respuesta no canónica");
        const parsed = new DOMParser().parseFromString(text, "text/html");
        const main = parsed.querySelector("main.pv-main") || parsed.querySelector("main");
        if (!main) throw new Error("sin contenido");
        const doc = h("div", { class: "consent-doc-main" });
        rebuild(main, doc);
        docHost.append(doc);
        privLoaded = true;
        privCanonical = true;
        docHost.scrollTop = 0;
        docHost.querySelector(".consent-doc-back").focus();
        return;
      } catch {}
    }
    docHost.append(
      h("p", { class: "consent-doc-error" }, "No pudimos mostrar el aviso aquí. Ábrelo directo: "),
      h("a", { href: privUrls[privUrls.length - 1], target: "_blank", rel: "noopener" }, "Aviso de privacidad"));
  };

  // El modo llega de /v1/config (una vez, en caché). Al confirmarlo se repinta la tarjeta:
  // unknown => nada cambia (aviso de producción); demo => tarjeta de demostración. Si el
  // documento canónico ya se hubiera abierto antes de confirmar demo, se sustituye (ocurre
  // en milisegundos tras abrir la capa; nadie alcanza a leerlo a medias).
  const settle = (c) => {
    if (c && typeof c === "object") cfg = c;
    if (cfg && typeof cfg.payments_mode === "string") mode = cfg.payments_mode;
    demo = isDemoMode(cfg) || isDemoMode(mode);
    paintMode();
    paintInfo();
    if (demo && cfg && privLoaded && privCanonical) mountDemoDoc();
  };

  layer = h("div", { class: "consent-layer", id: "consent-layer", role: "dialog", "aria-modal": "true", "aria-labelledby": "consent-title" },
    h("div", { class: "consent-card" },
      h("div", { class: "consent-body" }, home, docHost),
      foot));
  paintMode();
  paintInfo();
  ensureConfig().then(settle).catch(() => {});
  document.body.append(layer);
  document.documentElement.classList.add("consent-open");
  layer.querySelector("h2").focus();
}
