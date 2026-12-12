// ---------- primera visita: aviso único de privacidad y cookies (Entrega B) ----------
// Módulo compartido por la portada (app.js) y las entradas directas
// (descubre/facil/studio/tienda vía first_visit.js): la aceptación, su versión y las
// preferencias de cookies viven en las mismas claves de localStorage en todas las páginas.
// Hay un solo aviso: el documento canónico de privacidad (/privacidad, PR #23) se lee
// dentro de la misma tarjeta, junto con las preferencias de cookies. No se exige aceptar
// Términos que todavía no tienen texto aprobado; el modo (prueba o real) sale de /v1/config.

export const CONSENT_VERSION = "2026-12-11";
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
export function openLegal(kind, draft, onSave) {
  const prefs = draft || readCookies();
  const dlg = h("dialog", { class: "legal-dlg", "aria-labelledby": "legal-title" });
  const close = h("button", { type: "button", class: "ghost", onclick: () => dlg.close() }, "Cerrar");
  const body = [];
  if (kind === "cookies") {
    body.push(
      h("p", { class: "legal-lead" }, "Las cookies indispensables guardan tu aceptación y tus preferencias. Las opcionales están apagadas hasta que las elijas y no cargan contenido de terceros."),
      h("div", { class: "cookie-list" },
        cookieToggle(prefs, "essential", "Indispensables", "Guardan tu aceptación y tus preferencias. Siempre activas.", true),
        cookieToggle(prefs, "analytics", "Opcionales: medición", "Nos dirían cómo se usa la app. Hoy no hay ninguna activa."),
        cookieToggle(prefs, "media", "Opcionales: video", "Permiten cargar el reproductor del comercial cuando exista.")));
  } else {
    const doc = LEGAL[kind];
    body.push(
      h("p", { class: "legal-pending" }, icon("alert"), "Pendiente de aprobación: no es el texto legal definitivo."),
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
 *  «Aviso de privacidad» abre el documento canónico (/privacidad, PR #23) DENTRO de esta
 *  tarjeta, con «Volver»; no navega ni abre pestañas, y las preferencias conservan lo
 *  marcado porque las vistas sólo se muestran y ocultan, nunca se re-renderizan.
 *  No hay casilla de Términos pendientes; el modo (prueba/real) sale de /v1/config. */
export function showConsent(onAccept, knownMode) {
  if (document.getElementById("consent-layer")) return;
  const draft = readCookies();
  let mode = knownMode || null;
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
    lead.textContent = (description ? description + " " : "") + "Antes de continuar, revisa quién trata tus datos y elige tus cookies.";
    if (layer) layer.dataset.mode = label ? mode : "unknown";
  };
  if (mode == null) {
    fetch("/v1/config", { headers: { accept: "application/json" } })
      .then((r) => (r.ok ? r.json() : null))
      .then((cfg) => { if (cfg && typeof cfg.payments_mode === "string") { mode = cfg.payments_mode; paintMode(); } })
      .catch(() => {});
  }
  const home = h("div", { class: "consent-home" },
    kicker,
    h("h2", { id: "consent-title", tabindex: "-1" }, "Antes de entrar"),
    lead,
    h("div", { class: "consent-links" },
      h("button", { type: "button", class: "consent-link", onclick: () => showDoc() }, "Aviso de privacidad"),
      h("button", { type: "button", class: "consent-link", onclick: () => openLegal("cookies", draft) }, "Preferencias de cookies")),
    h("div", { class: "cookie-list consent-cookies" },
      cookieRow("essential", "Indispensables", "Guardan tu aceptación y tus preferencias. Siempre activas.", true),
      cookieRow("analytics", "Opcionales: medición", "Nos dirían cómo se usa la app. Hoy no hay ninguna activa.", false),
      cookieRow("media", "Opcionales: video", "Permiten cargar el reproductor del comercial cuando exista.", false)),
    h("p", { class: "consent-note" }, "Puedes cambiar las cookies después desde «Preferencias de privacidad»."));
  const foot = h("div", { class: "consent-foot" },
    h("div", { class: "consent-actions" }, accept));
  const showDoc = async () => {
    home.hidden = true; foot.hidden = true; docHost.hidden = false;
    if (privLoaded) { docHost.querySelector(".consent-doc-back").focus(); return; }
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
        docHost.scrollTop = 0;
        docHost.querySelector(".consent-doc-back").focus();
        return;
      } catch {}
    }
    docHost.append(
      h("p", { class: "consent-doc-error" }, "No pudimos mostrar el aviso aquí. Ábrelo directo: "),
      h("a", { href: privUrls[privUrls.length - 1], target: "_blank", rel: "noopener" }, "Aviso de privacidad"));
  };

  layer = h("div", { class: "consent-layer", id: "consent-layer", role: "dialog", "aria-modal": "true", "aria-labelledby": "consent-title" },
    h("div", { class: "consent-card" },
      h("div", { class: "consent-body" }, home, docHost),
      foot));
  paintMode();
  document.body.append(layer);
  document.documentElement.classList.add("consent-open");
  layer.querySelector("h2").focus();
}
