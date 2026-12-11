// ---------- primera visita: avisos, términos y cookies (Entrega B) ----------
// Módulo compartido por la portada (app.js) y las entradas directas de la demo
// (descubre/facil/studio/tienda vía first_visit.js): la aceptación, su versión y las
// preferencias de cookies viven en las mismas claves de localStorage en todas las páginas.
// El aviso de privacidad es la página /privacidad del repositorio (PR #23); los Términos
// todavía no tienen texto aprobado y se muestran como pendientes, nunca como aprobados.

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
export function hasConsent() { const c = consentState(); return !!c && c.version === CONSENT_VERSION && c.terms === true; }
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
      h("p", { class: "legal-lead" }, "El almacenamiento indispensable guarda tu aceptación. Las opcionales están apagadas hasta que las elijas y no cargan contenido de terceros."),
      h("div", { class: "cookie-list" },
        cookieToggle(prefs, "essential", "Indispensables", "Guardan tu aceptación de los avisos. Siempre activas.", true),
        cookieToggle(prefs, "analytics", "Opcionales: medición", "Nos dirían cómo se usa ISyMarket. Hoy no hay ninguna activa."),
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

/** Capa de primera visita. El pie (casilla + «Aceptar y continuar») queda fijo y visible
 *  incluso a 319×533: el cuerpo hace scroll, la decisión nunca se corta. */
export function showConsent(onAccept) {
  if (document.getElementById("consent-layer")) return;
  const draft = readCookies();
  const check = h("input", { type: "checkbox", id: "consent-read" });
  const accept = h("button", { type: "button", class: "primary consent-accept", disabled: true }, "Aceptar y continuar");
  check.addEventListener("change", () => { accept.disabled = !check.checked; });
  accept.addEventListener("click", () => {
    const chosen = saveCookies(draft);
    try { localStorage.setItem(CONSENT_KEY, JSON.stringify({ version: CONSENT_VERSION, terms: true, cookies: chosen, at: new Date().toISOString() })); } catch {}
    document.documentElement.classList.remove("consent-open");
    layer.remove();
    onAccept?.();
  });
  const cookieRow = (key, label, text, locked) => cookieToggle(draft, key, label, text, locked);
  const modeLabel = h("p", { class: "consent-kicker" }, "ISyMarket");
  const modeDescription = h("p", { class: "consent-lead" }, "Comprueba el modo de pagos antes de confirmar un cobro.");
  // La página de inicio y los enlaces directos comparten la misma fuente pública de verdad.
  // Mientras se carga, conserva un aviso válido también para servidores de cobro real.
  fetch("/v1/config").then(async (response) => {
    if (!response.ok) return;
    const { payments_mode } = await response.json();
    const modes = {
      fixture: ["Modo prueba", "Los cobros son simulados y no mueven dinero."],
      live: ["Cobros reales", "Autorizar un pago en tu banco puede mover dinero."],
      off: ["Cobros desactivados", "Este servidor no puede generar cobros."],
    };
    if (!Object.hasOwn(modes, payments_mode)) return;
    const [label, description] = modes[payments_mode];
    modeLabel.textContent = "ISyMarket · " + label;
    modeDescription.textContent = description;
  }).catch(() => {});
  const layer = h("div", { class: "consent-layer", id: "consent-layer", role: "dialog", "aria-modal": "true", "aria-labelledby": "consent-title" },
    h("div", { class: "consent-card" },
      h("div", { class: "consent-body" },
        modeLabel,
        h("h2", { id: "consent-title", tabindex: "-1" }, "Antes de entrar"),
        modeDescription,
        h("div", { class: "consent-links" },
          h("button", { type: "button", class: "consent-link", onclick: () => openLegal("terms") }, "Términos"),
          h("a", { class: "consent-link", href: "/privacidad", target: "_blank", rel: "noopener" }, "Aviso de privacidad"),
          h("button", { type: "button", class: "consent-link", onclick: () => openLegal("cookies", draft) }, "Preferencias de cookies")),
        h("div", { class: "cookie-list consent-cookies" },
          cookieRow("essential", "Indispensables", "Guardan tu aceptación de los avisos. Siempre activas.", true),
          cookieRow("analytics", "Opcionales: medición", "Nos dirían cómo se usa ISyMarket. Hoy no hay ninguna activa.", false),
          cookieRow("media", "Opcionales: video", "Permiten cargar el reproductor del comercial cuando exista.", false)),
        h("p", { class: "consent-note" }, "Puedes cambiar las cookies después desde «Preferencias de privacidad»."),
        h("p", { class: "consent-pending" }, "Los Términos definitivos están pendientes de aprobación. El Aviso de privacidad se lee en su página.")),
      h("div", { class: "consent-foot" },
        h("label", { class: "consent-check", for: "consent-read" }, check, h("span", {}, "He leído y acepto los Términos y el Aviso de privacidad.")),
        h("div", { class: "consent-actions" }, accept))));
  document.body.append(layer);
  document.documentElement.classList.add("consent-open");
  layer.querySelector("h2").focus();
}
