// ISyMarket web client. Every string from the server is inserted as text (never innerHTML):
// task descriptions, bids, deliverables, product names and agent output are untrusted content.
// Icons are CSS masks (no <svg>/<img> markup in #view), so injected markup stays detectable.

// Hackatón §6 «Cobrar con CoDi»: encoder de QR (paulmillr/qr, ver licencia en qr.js).
// Los QR presenciales codifican URLs REALES de la tienda publicada; el QR CoDi con importe
// lo genera Pey por operación cuando el cliente paga. Ningún QR marca pagos por escaneo.
import { initialConfig } from "./config_inicio.js";
import { renderGallery } from "./galeria.js";
// Primera visita, términos y cookies: compartidos con las entradas directas de la demo (first_visit.js).
// El Aviso de privacidad es la página real /privacidad (PR #23); nunca el borrador local.
import { hasConsent, openLegal, readCookies, showConsent } from "./avisos.js";
import { internalDestination } from "./destino.js";

const $ = (s) => document.querySelector(s);
const view = $("#view");
const store = {
  get accounts() { return JSON.parse(localStorage.getItem("ism.accounts") || "{}"); },
  set accounts(v) { localStorage.setItem("ism.accounts", JSON.stringify(v)); },
  get current() { return localStorage.getItem("ism.current") || ""; },
  set current(v) { localStorage.setItem("ism.current", v); },
};
const token = () => store.accounts[store.current]?.token;

// ---------- cuentas de demostración: adopción de Studio/CoDIA y etiquetas de tienda ----------
// CoDIA, Modo Fácil y Studio guardan su acceso válido en «ism.studio.v1» (mismo origen);
// la portada usa «ism.accounts». Se adopta esa cuenta de forma aditiva — nunca se borra
// una cuenta ni se cambia la cuenta elegida — y el selector se etiqueta con el nombre de
// la tienda principal de cada cuenta, leído con SU propia sesión.
const META_KEY = "ism.accountMeta";
const META_TTL_MS = 10 * 60_000;
const accountMeta = () => { try { return JSON.parse(localStorage.getItem(META_KEY) || "{}") || {}; } catch { return {}; } };
const saveAccountMeta = (m) => { try { localStorage.setItem(META_KEY, JSON.stringify(m)); } catch {} };

function adoptStudioAccounts() {
  let acc = null;
  try { acc = JSON.parse(localStorage.getItem("ism.studio.v1") || "null")?.account || null; } catch {}
  if (!acc?.token || !acc?.handle) return;
  const accounts = store.accounts;
  const meta = accountMeta();
  let changed = false;
  if (!accounts[acc.handle]) { accounts[acc.handle] = { token: acc.token, id: acc.providerId || "" }; changed = true; }
  if (acc.name && !(meta[acc.handle] || {}).providerName) { meta[acc.handle] = { ...(meta[acc.handle] || {}), providerName: acc.name }; changed = true; }
  if (changed) { store.accounts = accounts; saveAccountMeta(meta); }
}

/** Etiqueta del selector: tienda principal (o perfil de CoDIA); @usuario si no hay;
 *  si dos etiquetas empatan, el @ distingue. */
function accountLabels() {
  const meta = accountMeta();
  const handles = Object.keys(store.accounts);
  const labels = {};
  for (const hd of handles) {
    const m = meta[hd] || {};
    labels[hd] = m.siteName || m.providerName || "@" + hd;
  }
  const counts = {};
  for (const hd of handles) counts[labels[hd]] = (counts[labels[hd]] || 0) + 1;
  for (const hd of handles) {
    if (counts[labels[hd]] > 1 && !labels[hd].startsWith("@")) labels[hd] = `${labels[hd]} (@${hd})`;
  }
  return labels;
}

/** Refresca el nombre de la tienda principal de cada cuenta con SU sesión (aditivo,
 *  sin cambiar la cuenta activa). 401 marca sesión no válida; fallo de red reintenta después. */
async function refreshAccountMeta() {
  const accounts = store.accounts;
  const meta = accountMeta();
  let changed = false;
  for (const [handle, acc] of Object.entries(accounts)) {
    if (!acc?.token) continue;
    const m = meta[handle] || {};
    if (m.checkedAt && Date.now() - new Date(m.checkedAt).getTime() < META_TTL_MS) continue;
    try {
      const res = await fetch("/v1/sites", { headers: { authorization: "Bearer " + acc.token } });
      if (res.status === 401) { meta[handle] = { ...m, expired: true, checkedAt: new Date().toISOString() }; changed = true; continue; }
      const sites = res.ok ? await res.json().catch(() => []) : [];
      const main = Array.isArray(sites) ? sites[0] : null;
      meta[handle] = { ...m, siteId: main?.id ?? null, siteName: main?.name ?? null, expired: false, checkedAt: new Date().toISOString() };
      changed = true;
    } catch { /* sin red: se reintenta en el siguiente arranque */ }
  }
  if (changed) { saveAccountMeta(meta); renderAccounts(); }
}

/** Cuentas de este navegador con tienda conocida (abierta con su sesión; nunca por nombre). */
function accountsWithStores() {
  const meta = accountMeta();
  return Object.keys(store.accounts)
    .map((handle) => ({ handle, m: meta[handle] || {} }))
    .filter((x) => x.m.siteId && x.m.siteName && !x.m.expired)
    .map((x) => ({ handle: x.handle, siteId: x.m.siteId, siteName: x.m.siteName }));
}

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
// replaceChildren() turns null/false into the text "null"/"false"; fill() drops them like h() does.
const fill = (el, ...kids) => el.replaceChildren(...kids.flat().filter(keep).map((k) => (k instanceof Node ? k : String(k))));
const icon = (name, cls = "") => h("span", { class: `i i-${name} ${cls}`, "aria-hidden": "true" });
const fmtMoney = (c) => (c / 100).toLocaleString("es-MX", { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + " MXN";
const money = (c) => h("span", { class: "money" }, fmtMoney(c));
const KIND = { HUMAN: "Persona", COMPUTE: "Cómputo", AGENT: "Agente" };
const kind = (k) => (k ? h("span", { class: "kind " + k, title: k }, KIND[k] || k) : h("span", { class: "kind" }, "Cualquiera"));
const STATE = {
  OPEN: "Abierto", AWARDED: "Asignado", CLOSED: "Cerrado", CANCELLED: "Cancelado", PROPOSED: "Propuesto", ACTIVE: "Activo", COMPLETED: "Completado",
  NOT_STARTED: "Sin empezar", DELIVERED: "Entregado", ACCEPTED: "Aceptado", REJECTED: "Rechazado", PENDING_REVIEW: "En revisión", PENDING: "Pendiente",
  HUMAN: "Revisión humana", HYBRID: "Híbrida", DETERMINISTIC: "Automática", DRAFT: "Borrador", PUBLISHED: "En línea", PAID: "Pagado", SUSPENDED: "Suspendido",
};
const TONE = { ACTIVE: "live", PUBLISHED: "live", PAID: "ok", ACCEPTED: "ok", COMPLETED: "ok", CONFIRMED: "ok", REJECTED: "danger", CANCELLED: "danger", FAILED: "danger", EXPIRED: "danger", PENDING_REVIEW: "warn", UNKNOWN: "warn" };
const state = (s) => h("span", { class: "chip " + (TONE[s] || ""), title: s }, STATE[s] || s);
const rtf = new Intl.RelativeTimeFormat("es", { numeric: "auto" });
function rel(iso) {
  const time = iso == null || iso === "" ? NaN : new Date(iso).getTime();
  if (!Number.isFinite(time)) return "fecha no disponible";
  const s = (time - Date.now()) / 1000;
  const a = Math.abs(s);
  if (a < 45) return "hace un momento";
  if (a < 3600) return rtf.format(Math.round(s / 60), "minute");
  if (a < 86400) return rtf.format(Math.round(s / 3600), "hour");
  return rtf.format(Math.round(s / 86400), "day");
}
const when = (iso) => {
  const time = iso == null || iso === "" ? NaN : new Date(iso).getTime();
  return Number.isFinite(time)
    ? h("time", { datetime: new Date(time).toISOString(), title: new Date(time).toLocaleString("es-MX") }, rel(iso))
    : h("span", { class: "meta" }, "Fecha no disponible");
};

let toastTimer = null;
function toast(msg, kind = "") {
  const t = $("#toast");
  t.textContent = msg;
  t.className = "show " + kind;
  t.setAttribute("role", kind === "error" ? "alert" : "status");
  t.setAttribute("aria-live", kind === "error" ? "assertive" : "polite");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { t.className = kind; t.textContent = ""; }, kind === "error" ? 6000 : 3200);
}

/** Modal confirmation for outward-facing or destructive actions. Focus starts on Cancel. */
function confirmDialog({ title, body, confirm, danger = false }) {
  return new Promise((resolve) => {
    const cancel = h("button", { type: "button", class: "ghost" }, "Cancelar");
    const ok = h("button", { type: "button", class: danger ? "danger" : "primary" }, confirm);
    const d = h("dialog", { class: "confirm", "aria-labelledby": "dlg-t" }, h("h3", { id: "dlg-t" }, title), h("p", {}, body), h("div", { class: "actions" }, cancel, ok));
    const done = (v) => { d.close(); d.remove(); resolve(v); };
    cancel.addEventListener("click", () => done(false));
    ok.addEventListener("click", () => done(true));
    d.addEventListener("cancel", (e) => { e.preventDefault(); done(false); });
    document.body.append(d);
    d.showModal();
    cancel.focus();
  });
}

async function api(method, path, body) {
  const headers = { "content-type": "application/json" };
  if (token()) headers.authorization = "Bearer " + token();
  if (method === "POST") headers["idempotency-key"] = "web-" + crypto.randomUUID();
  const r = await fetch(path, { method, headers, body: body ? JSON.stringify(body) : undefined });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) { const e = new Error(j.error?.message || r.statusText); e.code = j.error?.code; e.status = r.status; throw e; }
  return j;
}
/** Wraps a handler: busy state on the pressed button, errors as a toast (never swallowed). */
const run = (fn) => async (e) => {
  e?.preventDefault?.();
  const btn = e?.currentTarget instanceof HTMLButtonElement ? e.currentTarget : e?.submitter ?? null;
  if (btn?.getAttribute("aria-busy") === "true") return;
  btn?.setAttribute("aria-busy", "true");
  try { await fn(e); } catch (err) { toast(err.message, "error"); } finally { btn?.removeAttribute("aria-busy"); }
};
const formData = (f) => Object.fromEntries(new FormData(f).entries());
const safeUrl = (url) => /^https:\/\//i.test(String(url || "")) ? String(url) : null;
// QR images only ever go into <img src>, where SVG cannot run scripts. SVG is still accepted only in
// test mode (the pey fixture draws an SVG placeholder); real pey QRs are PNG.
const QR_DATA_URI = /^data:image\/(?:png|jpeg|jpg);base64,[A-Za-z0-9+/=]+$/;
const QR_FIXTURE_SVG = /^data:image\/svg\+xml;base64,[A-Za-z0-9+/=]+$/;
const normalizeQrImage = (value) => QR_DATA_URI.test(String(value || "")) || (!CONFIG.payments_real && QR_FIXTURE_SVG.test(String(value || ""))) ? String(value) : /^[A-Za-z0-9+/=]+$/.test(String(value || "")) ? "data:image/png;base64," + value : null;
const openPreview = (url) => { const safe = linkUrl(url); if (safe) window.open(safe, "_blank", "noopener"); else toast("La vista previa no tiene un enlace válido", "error"); };
// A relative path served by this app (/s/slug/, /tienda/slug): same-origin, no scheme, no "//" host.
const appPath = (p) => { const v = String(p || ""); return /^\/[^/\\]/.test(v) && !v.includes("..") ? v : null; };
// Links the API hands back: absolute https (external hosting) or a path on this same origin.
const linkUrl = (u) => safeUrl(u) || appPath(u);
const openAppPath = (p, fallback) => { const safe = appPath(p); if (safe) window.open(safe, "_blank", "noopener"); else toast(fallback || "Ese enlace todavía no existe", "error"); };
const versionNumber = (v) => v?.n ?? v?.version ?? v?.published_version ?? "—";
const previewToast = (v) => toast(v.reused ? `Sin cambios desde la versión ${versionNumber(v)}: abrí su vista previa en otra pestaña` : `Versión ${versionNumber(v)} lista: se abrió la vista previa en otra pestaña`);

// ---------- Hackatón §4+§8: notificaciones persistentes y sonidos oficiales ----------
// Sonidos oficiales (assets del repo; los originales viven en FRONTED/…/AUDIOS del propietario).
const SOUNDS = { request: new URL("./ISyMarket_01_Vitrina.mp3", import.meta.url).href, sale: new URL("./ISyMarket_02_Alcancia.mp3", import.meta.url).href, notConcluded: new URL("./ISyMarket_05_Retro_original.mp3", import.meta.url).href };
// Intervalo de repetición configurable (s) — clamped 5..300; por omisión 20 s.
const REMIND_MS = (() => { const s = Number(localStorage.getItem("ism_remind_s")); return Number.isFinite(s) && s >= 5 && s <= 300 ? s * 1000 : 20000; })();
const notify = { siteId: null, timer: 0, lastRing: 0, playing: false, unlocked: false, seen: loadSeen(), bell: null, baseTitle: document.title };
function loadSeen() { try { return new Set(JSON.parse(localStorage.getItem("ism_sounds_seen") || "[]")); } catch { return new Set(); } }
function saveSeen() { try { localStorage.setItem("ism_sounds_seen", JSON.stringify([...notify.seen].slice(-500))); } catch {} }
// Autoplay: el navegador exige un gesto del usuario antes de dejar sonar audio. El primer toque
// de la sesión lo desbloquea; hasta entonces la notificación es visual (limitación documentada).
document.addEventListener("pointerdown", () => { notify.unlocked = true; }, { once: true, capture: true });
function playSound(key) {
  if (!notify.unlocked || notify.playing) return;          // sin solapamiento: un sonido a la vez
  try { const a = new Audio(SOUNDS[key]); notify.playing = true; a.onended = a.onerror = () => { notify.playing = false; }; a.play().catch(() => { notify.playing = false; }); } catch { notify.playing = false; }
}
function paintBell(res) {
  const n = res.pending_requests ?? 0;
  document.title = n ? `(${n}) ¡Te están tocando! — ${notify.baseTitle}` : notify.baseTitle;
  if (!notify.bell) return;
  fill(notify.bell,
    n ? h("button", { class: "bell ringing", "aria-label": `${n} solicitudes esperando respuesta`, onclick: run(async () => { for (const x of res.notifications.filter((x) => !x.read_at)) await api("POST", `/v1/sites/${notify.siteId}/notifications/${x.id}/read`).catch(() => {}); toast(n > 1 ? `${n} clientes esperando tu respuesta` : "Un cliente está esperando tu respuesta"); pollNow(); }) }, icon("bell"), h("b", {}, String(n)))
      : h("span", { class: "bell quiet", role: "img", "aria-label": "Sin solicitudes pendientes" }, icon("bell")),
    h("ul", { class: "bell-list" }, res.notifications.slice(0, 8).map((x) =>
      h("li", { class: "bell-item " + (x.status === "PENDING" && x.kind === "ORDER_REQUEST" ? "hot" : "") },
        h("b", {}, x.title), h("span", { class: "meta" }, when(x.created_at)), x.read_at ? null : h("span", { class: "dot" })))));
}
async function pollNow() {
  if (!notify.siteId) return;
  let res; try { res = await api("GET", `/v1/sites/${notify.siteId}/notifications`); } catch { return; }
  const now = Date.now();
  for (const x of res.notifications) {
    if (x.kind === "SALE_CONFIRMED" && !notify.seen.has(x.id)) { notify.seen.add(x.id); saveSeen(); playSound("sale"); }      // 02: exactly-once por venta
    if (x.kind === "NOT_CONCLUDED" && !notify.seen.has(x.id)) { notify.seen.add(x.id); saveSeen(); if ((res.pending_requests ?? 0) === 0) playSound("notConcluded"); } // 05: sólo si ya no puede completarse
  }
  if ((res.pending_requests ?? 0) > 0 && now - notify.lastRing >= REMIND_MS) { notify.lastRing = now; playSound("request"); } // 01: repite mientras espere
  paintBell(res);
}
/** Activa la campana de un sitio. clear al salir de la vista (route cleanup). */
function startSiteNotifier(siteId, bellHost) {
  notify.siteId = siteId;
  notify.bell = bellHost ?? null;
  if (!notify.timer) { notify.timer = setInterval(pollNow, 10_000); pollNow(); }
}
function stopSiteNotifier() { notify.siteId = null; notify.bell = null; document.title = notify.baseTitle; }

// ---------- accounts ----------
function renderAccounts() {
  const sel = $("#account"); fill(sel);
  const accs = store.accounts;
  if (!Object.keys(accs).length) sel.append(h("option", { value: "" }, "Sin cuenta"));
  const labels = accountLabels();
  for (const handle of Object.keys(accs)) sel.append(h("option", { value: handle, selected: handle === store.current }, labels[handle]));
}
$("#account").addEventListener("change", (e) => { store.current = e.target.value; route(); });
$("#signup").addEventListener("click", run(async () => {
  const handle = prompt("Nombre de usuario para la cuenta de demostración:");
  if (!handle) return;
  const r = await api("POST", "/v1/users", { handle });
  store.accounts = { ...store.accounts, [r.user.handle]: { token: r.token, id: r.user.id } };
  store.current = r.user.handle; renderAccounts(); toast("Cuenta @" + r.user.handle + " creada"); route();
}));

// ---------- routing ----------
// Encabezado compacto: en móvil sólo logo y «Menú»; las rutas y la cuenta viven en el panel.
function setMenu(open) {
  const header = document.querySelector(".app-header");
  if (!header) return;
  header.dataset.menu = open ? "open" : "closed";
  $("#menu-toggle")?.setAttribute("aria-expanded", String(!!open));
  document.documentElement.classList.toggle("menu-open", !!open);
}
function wireMenu() {
  const toggle = $("#menu-toggle");
  const header = document.querySelector(".app-header");
  if (!toggle || !header) return;
  toggle.addEventListener("click", () => setMenu(header.dataset.menu !== "open"));
  $("#privacy-prefs")?.addEventListener("click", () => { setMenu(false); openLegal("cookies"); });
  document.querySelectorAll("#app-menu a").forEach((a) => a.addEventListener("click", () => setMenu(false)));
  document.querySelectorAll('#app-menu a[href="#descargar"]').forEach((a) => a.addEventListener("click", (e) => {
    e.preventDefault();
    setMenu(false);
    const go = () => document.getElementById("descargar")?.scrollIntoView({ behavior: REDUCED_MOTION() ? "auto" : "smooth" });
    if (current === "market") go();
    else route("market").then(() => setTimeout(go, 300));
  }));
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && header.dataset.menu === "open") { setMenu(false); toggle.focus(); }
  });
  document.addEventListener("click", (e) => {
    if (header.dataset.menu === "open" && !header.contains(e.target)) setMenu(false);
  });
}
wireMenu();

let current = "market";
let leaveGuard = null;       // set by editors with unsaved changes
const cleanup = [];          // timers, 3D scene: disposed on every route change
document.querySelectorAll("nav.main button").forEach((b) => b.addEventListener("click", () => route(b.dataset.view)));
async function route(name = current, arg, opts) {
  if (leaveGuard && !(await leaveGuard())) return;
  leaveGuard = null;
  setMenu(false);
  for (const f of cleanup.splice(0)) { try { f(); } catch {} }
  const isBrand = name === "brand" && (arg === "pey" || arg === "codi" || arg === "pey-codi");
  if (isBrand) {
    if (location.hash !== "#" + arg) history.replaceState(null, "", location.pathname + location.search + "#" + arg);
  } else if (location.hash === "#pey" || location.hash === "#codi" || location.hash === "#pey-codi") {
    history.replaceState(null, "", location.pathname + location.search);
  }
  current = name;
  const top = { task: "market", contract: "contracts", site: "business" }[name] || name;
  document.querySelectorAll("nav.main button").forEach((b) => { const on = b.dataset.view === top; b.classList.toggle("on", on); if (on) b.setAttribute("aria-current", "page"); else b.removeAttribute("aria-current"); });
  revealActiveNav();
  try {
    await ({ market, publish, contracts, provider, task, contract, business, site, brand })[name](arg, opts);
    const titles = { market: "Inicio", publish: "Publicar encargo", contracts: "Mis contratos", provider: "Ser proveedor", task: "Encargo", contract: "Contrato", business: "Mi negocio", site: "Sitio", brand: arg === "codi" ? "CoDi" : arg === "pey-codi" ? "Pey + CoDi" : "Pey" };
    document.title = (titles[name] || "ISyMarket") + " — ISyMarket";
    if (!opts?.initial) view.focus({ preventScroll: true });
  } catch (err) {
    fill(view, h("div", { class: "empty enter" }, icon("alert", "lg"), h("b", {}, "No pudimos cargar esta pantalla"), h("span", {}, err.message), h("button", { onclick: () => route(name, arg, opts ? { ...opts, initial: false } : undefined) }, "Reintentar")));
  }
}
const askLeave = () => confirmDialog({ title: "Tienes cambios sin guardar", body: "Si sales ahora, se pierden.", confirm: "Salir sin guardar", danger: true });
window.addEventListener("beforeunload", (e) => { if (leaveGuard) e.preventDefault(); });
const page = (...kids) => fill(view, h("div", { class: "enter" }, ...kids));
// A view that needs an account still shows its own heading and a way out of the dead end.
const needAccount = (title, lead) => page(
  h("div", { class: "page-head" }, h("h1", {}, title), lead ? h("p", {}, lead) : null),
  h("div", { class: "empty" }, icon("lock", "lg"), h("b", {}, "Crea o elige una cuenta"),
    h("span", {}, "La cuenta de demostración no pide datos personales ni correo."),
    h("button", { class: "primary", onclick: () => $("#signup").click() }, "Crear cuenta de demostración")));
const goKey = (fn) => (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); fn(); } };

// Un solo punto para el destino tras el aviso: URL parseada, mismo origen y ruta interna
// válida (destino.js). Vacío o rechazado -> null y la portada se queda en el inicio.
function pendingDestination() {
  const u = new URL(location.href);
  const next = internalDestination(u.searchParams.get("next") || "");
  if (next) return next;
  if (u.pathname !== "/" && u.pathname !== "/index.html") return u.pathname + u.search + u.hash;
  return null;
}
function resumeAfterConsent() {
  const dest = pendingDestination();
  if (canAutoVideo()) { openVideo(dest); return; }
  if (dest && dest !== location.pathname + location.search && dest !== location.pathname + location.search + location.hash) location.assign(dest);
  else window.scrollTo({ top: 0 });
}


// ---------- video del comercial: fuente propia o insertable, sin prometer vistas ----------
function videoSeen() { try { return localStorage.getItem("ism.videoSeen:" + (CONFIG.video_url || "")) === "1"; } catch { return false; } }
function markVideoSeen() { try { localStorage.setItem("ism.videoSeen:" + (CONFIG.video_url || ""), "1"); } catch {} }
function videoNeedsConsent() {
  try { return CONFIG.video_embed || new URL(CONFIG.video_url, location.href).origin !== location.origin; }
  catch { return true; }
}
function canAutoVideo() { return !!CONFIG.video_url && !videoSeen() && (!videoNeedsConsent() || readCookies().media); }
function openVideo(dest) {
  if (!CONFIG.video_url || $("#video-modal") || (videoNeedsConsent() && !readCookies().media)) return;
  let done = false;
  let onKey = null;
  const finish = () => {
    if (done) return;
    done = true;
    if (!CONFIG.video_embed) video.pause();
    document.removeEventListener("keydown", onKey);
    markVideoSeen();
    modal.remove();
    // Misma regla que tras el aviso: sólo se navega a un destino interno validado;
    // vacío o rechazado deja al usuario en el inicio de la app.
    const safeDest = internalDestination(dest);
    if (safeDest && safeDest !== location.pathname + location.search + location.hash) location.assign(safeDest);
  };
  const closeBtn = h("button", { type: "button", class: "video-close", "aria-label": "Cerrar video", onclick: () => finish() }, icon("x"));
  const sound = h("button", { type: "button", class: "primary video-sound", onclick: async () => { video.muted = false; try { await video.play(); sound.remove(); } catch { toast("El navegador sigue bloqueando el audio: usa los controles del video", "error"); } } }, "Reproducir con sonido");
  const video = CONFIG.video_embed
    ? h("iframe", { class: "video-media", title: "Video de ISyMarket", src: CONFIG.video_url, referrerpolicy: "strict-origin", allowfullscreen: true, style: "aspect-ratio:16/9;border:0" })
    : h("video", { class: "video-media", src: CONFIG.video_url, controls: true, playsinline: true, preload: "metadata" });
  const modal = h("div", { class: "video-modal", id: "video-modal", role: "dialog", "aria-modal": "true", "aria-label": "Video: cómo funciona ISyMarket" },
    h("div", { class: "video-box" }, closeBtn, h("div", { class: "video-frame" }, video),
      h("p", { class: "video-hint" }, "Cierra el video para continuar.")));
  document.body.append(modal);
  if (!CONFIG.video_embed) {
    video.addEventListener("ended", finish);
    video.addEventListener("error", () => { toast("El video no cargó; puedes continuar", "error"); finish(); });
    video.play().catch(() => { if (!modal.contains(sound)) modal.querySelector(".video-box").append(sound); });
  }
  closeBtn.focus();
  onKey = (e) => { if (e.key === "Escape") { e.preventDefault(); finish(); } };
  document.addEventListener("keydown", onKey);
}

// ---------- espacios de marca: Pey, CoDi y Pey + CoDi, cada uno con su ficha ----------
const BRANDS = {
  pey: {
    name: "Pey", theme: "pey",
    lead: "La conexión de ISyMarket con los cobros CoDi.",
    what: "Pey es el servicio que genera los cobros CoDi y avisa cuando el banco confirma el pago.",
    does: "Dentro de ISyMarket crea el cobro y el QR de cada venta; tu tienda muestra el estado sin tocar el dinero.",
    charge: "El cliente paga desde la app de su banco. Pey confirma el resultado y el comercio lo ve en sus pedidos.",
    links: [["Conoce Pey", "https://pey.mx/"], ["Documentación CoDi de Pey (técnica)", "https://docs.pey.mx/docs/api/codi-api/"]],
  },
  codi: {
    name: "CoDi", theme: "codi",
    lead: "Paga desde la app de tu banco, sin comisiones.",
    what: "CoDi es la plataforma de Banco de México para cobrar y pagar desde el celular con transferencias, sin comisiones.",
    does: "En ISyMarket el comprador elige CoDi al pagar: escanea el QR de la venta o abre el cobro desde la app de su banco.",
    charge: "El dinero va directo del banco del cliente a la cuenta del comercio; ISyMarket muestra cuándo Pey confirma el cobro.",
    links: [["Conoce CoDi", "https://www.codi.org.mx/"], ["Cómo pagar con CoDi", "https://www.codi.org.mx/secundarias/pagar.html"]],
  },
  "pey-codi": {
    name: "Pey + CoDi", theme: "pey",
    lead: "Cómo trabaja Pey con CoDi dentro de ISyMarket.",
    steps: [
      ["Pey genera el cobro CoDi", "Al confirmar el pedido, Pey crea el cobro con su QR y su referencia."],
      ["El cliente autoriza desde su banco", "Escanea el QR o abre el cobro en la app de su banco y aprueba el pago."],
      ["Pey notifica la confirmación", "Pey avisa que el banco confirmó y ISyMarket actualiza el pedido como pagado."],
    ],
    links: [["Conoce Pey", "https://pey.mx/"], ["Conoce CoDi", "https://www.codi.org.mx/"]],
  },
};
// Logos oficiales, sin modificar: Pey (blanco), CoDi (codi.org.mx) y el combinado
// «Pey | CoDi (inverse)» de docs.pey.mx/brand-assets para fondo oscuro.
const BRAND_MARKS = {
  pey: () => h("span", { class: "brand-marks" },
    h("img", { src: "/pey-logo-blanco.svg", alt: "Pey", class: "brand-space-logo" }),
    h("img", { src: "/pey_codi_dark.svg", alt: "Pey + CoDi", class: "brand-space-logo combo" })),
  codi: () => h("img", { src: "/codi-logo-oficial.png", alt: "CoDi", class: "brand-space-logo codi" }),
  "pey-codi": () => h("img", { src: "/pey_codi_dark.svg", alt: "Pey + CoDi", class: "brand-space-logo combo" }),
};
function brandSpace(key) {
  const b = BRANDS[key] || BRANDS.pey;
  const steps = b.steps
    ? h("ol", { class: "brand-steps" }, b.steps.map(([t, d], i) => h("li", {},
        h("span", { class: "brand-step-num", "aria-hidden": "true" }, String(i + 1)),
        h("div", {}, h("b", {}, t), h("p", {}, d)))))
    : null;
  const sections = steps ? null : h("div", { class: "brand-space-grid" },
    h("section", {}, h("h2", {}, "Qué es"), h("p", {}, b.what)),
    h("section", {}, h("h2", {}, "Qué hace en ISyMarket"), h("p", {}, b.does)),
    h("section", {}, h("h2", {}, key === "codi" ? "Cómo se confirma el cobro" : "Cómo interviene en un cobro"), h("p", {}, b.charge)));
  return page(h("article", { class: `brand-space brand-space--${b.theme}` },
    h("div", { class: "brand-space-inner" },
      h("button", { type: "button", class: "ghost brand-back", onclick: () => { history.pushState(null, "", location.pathname + location.search); route("market"); } }, icon("back", "sm"), "Volver a la portada"),
      h("header", { class: "brand-space-head" }, BRAND_MARKS[key]?.() ?? "", h("h1", {}, b.name), h("p", { class: "brand-space-lead" }, b.lead)),
      steps,
      sections,
      h("div", { class: "brand-space-links" }, b.links.map(([label, url], i) => h("a", { class: i === 0 ? "brand-link is-primary" : "brand-link", href: url, target: "_blank", rel: "noopener" }, label, icon("ext", "sm")))),
      h("p", { class: "brand-space-note" }, "ISyMarket es independiente: no tiene afiliación oficial con Pey ni con Banco de México."))));
}

// ---------- instalación desde el navegador y descargas nativas ----------
let webInstallPrompt = null;
const installWebAppButton = h("button", {
  type: "button", class: "primary", hidden: true, onclick: async () => {
    const prompt = webInstallPrompt;
    if (!prompt) return;
    webInstallPrompt = null;
    installWebAppButton.hidden = true;
    $(".dl-install-help summary")?.focus();
    try {
      await prompt.prompt();
    } catch {
      toast("Sigue los pasos de tu navegador para instalar ISyMarket.", "error");
    }
  },
}, "Instalar versión web");
window.addEventListener("beforeinstallprompt", (event) => {
  event.preventDefault();
  webInstallPrompt = event;
  installWebAppButton.hidden = false;
});
window.addEventListener("appinstalled", () => {
  webInstallPrompt = null;
  installWebAppButton.hidden = true;
});

function downloadsSection() {
  const d = CONFIG.downloads || {};
  const webHome = new URL("./", location.href).href;
  const row = (label, state, note, action) => h("li", { class: "dl-item" + (action ? "" : " off") },
    h("div", {}, h("b", {}, label), h("span", {}, note)), action || h("span", { class: "dl-off" }, state));
  const linkFor = (key) => { const u = appPath(d[key]) || safeUrl(d[key]); return u ? h("a", { class: "primary", href: u, ...(safeUrl(d[key]) ? { target: "_blank", rel: "noopener" } : {}) }, "Descargar") : null; };
  return h("section", { class: "im-downloads", id: "descargar", "aria-labelledby": "dl-title" },
    h("h2", { id: "dl-title" }, "Descargar la app"),
    h("p", { class: "im-downloads-lead" }, "Puedes instalar ISyMarket como app web desde tu navegador."),
    h("div", { class: "dl-web-install" },
      installWebAppButton,
      h("details", { class: "dl-install-help" },
        h("summary", {}, "Cómo instalar la versión web"),
        h("ul", {},
          h("li", {}, h("b", {}, "Android"), " · En Chrome, toca Más → Instalar y crear acceso directo → Instalar."),
          h("li", {}, h("b", {}, "iPhone"), " · En Safari, toca Compartir → Agregar a pantalla de inicio. Activa Abrir como app web y toca Agregar."),
          h("li", {}, h("b", {}, "PC"), " · En Chrome, abre Más → Transmitir, guardar y compartir → Instalar página como app.")))),
    h("ul", { class: "dl-list" },
      row("Android", "No disponible", "Descarga nativa.", linkFor("android")),
      row("iOS", "No disponible", "Descarga nativa.", linkFor("ios")),
      row("PC", "No disponible", "Instalador nativo.", linkFor("pc")),
      row("Versión web", "", "Funciona en este navegador.", h("a", { class: "ghost", href: webHome }, "Usar la versión web"))));
}

async function brand(key) { brandSpace(key); }

// ---------- market ----------
function svgEl(tag, attrs = {}, kids = []) {
  const el = document.createElementNS("http://www.w3.org/2000/svg", tag);
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, String(v));
  for (const k of kids) if (k) el.append(k);
  return el;
}

function buildHeroOrbitalTelemetry() {
  const svg = svgEl("svg", { class: "console-orbit-svg", viewBox: "0 0 360 156", "aria-hidden": "true" }, [
    svgEl("ellipse", { cx: "282", cy: "78", rx: "118", ry: "52", fill: "none", stroke: "#47e59a", "stroke-opacity": ".14", "stroke-width": "1", transform: "rotate(-12 282 78)" }),
    svgEl("ellipse", { cx: "282", cy: "78", rx: "84", ry: "36", fill: "none", stroke: "#47e59a", "stroke-opacity": ".24", "stroke-width": "1", transform: "rotate(-12 282 78)" }),
    svgEl("ellipse", { cx: "282", cy: "78", rx: "50", ry: "20", fill: "none", stroke: "#faeb9e", "stroke-opacity": ".28", "stroke-width": "1", transform: "rotate(-12 282 78)" }),
    svgEl("circle", { cx: "282", cy: "78", r: "14", fill: "#47e59a", "fill-opacity": ".92" }),
    svgEl("circle", { cx: "224", cy: "54", r: "4.5", fill: "#faeb9e" }),
    svgEl("circle", { cx: "338", cy: "102", r: "3.5", fill: "#e2dbff" }),
    svgEl("path", { d: "M12 126 L48 118 L78 122 L108 92 L138 104 L168 68 L196 82 L226 48", fill: "none", stroke: "#47e59a", "stroke-width": "2.2", "stroke-linecap": "round", "stroke-linejoin": "round" }),
    svgEl("path", { d: "M12 126 L48 118 L78 122 L108 92 L138 104 L168 68 L196 82 L226 48 L226 144 L12 144 Z", fill: "#47e59a", "fill-opacity": ".08" }),
  ]);

  return h("aside", { class: "console-card", "aria-label": "Flujo de cobro CoDi vía Pey sin custodia" },
    h("div", { class: "console-head" },
      h("span", { class: "console-live" }, h("span", { class: "pulse-dot" }), "COBRO CON PEY / CODI"),
    ),
    h("div", { class: "console-metric-row" },
      h("div", {},
        h("div", { class: "console-figure" }, "0% custodia"),
        h("div", { class: "console-sub" }, "El dinero viaja directo del cliente a tu CLABE"),
      ),
      h("div", { class: "console-pill-stack" },
        h("span", { class: "console-pill" }, "QR CoDi + Push"),
        h("span", { class: "console-pill subtle" }, "Pago confirmado por Pey"),
      ),
    ),
    h("div", { class: "console-viz" }, svg),
    h("div", { class: "console-steps" },
      h("div", {}, h("b", {}, "01"), h("span", {}, "Pedido firmado")),
      h("div", {}, h("b", {}, "02"), h("span", {}, "Cobro CoDi vía Pey")),
      h("div", {}, h("b", {}, "03"), h("span", {}, "Recibo y póliza")),
    ),
  );
}

// Cloudex × Nebius + Antigravity motion helpers (CSP-safe, native scroll, prefers-reduced-motion aware)
const REDUCED_MOTION = () => window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches ?? false;
let activeFieldCleanup = null;

function buildOdometer(text) {
  const wrap = h("strong", {}, h("span", { class: "sr" }, text));
  const visual = h("span", { "aria-hidden": "true" });
  wrap.append(visual);
  let digitIdx = 0;
  for (const ch of String(text)) {
    if (ch >= "0" && ch <= "9") {
      const strip = h("span", { class: "odo-strip" },
        ...Array.from({ length: 10 }, (_, d) => h("i", { "aria-hidden": "true" }, String(d))),
      );
      strip.style.setProperty("--odo-val", ch);
      strip.style.setProperty("--odo-delay", `${digitIdx * 65}ms`);
      visual.append(h("span", { class: "odo-digit" }, strip));
      digitIdx += 1;
    } else {
      visual.append(document.createTextNode(ch));
    }
  }
  return wrap;
}

function mountMagneticField() {
  if (activeFieldCleanup) { activeFieldCleanup(); activeFieldCleanup = null; }
  let canvas = document.getElementById("im-bg-field");
  if (!canvas) {
    canvas = h("canvas", { id: "im-bg-field", class: "im-bg-field", "aria-hidden": "true" });
    document.body.prepend(canvas);
  }
  const ctx = canvas.getContext("2d");
  if (!ctx) return;

  const darkQuery = window.matchMedia?.("(prefers-color-scheme: dark)");
  let isDark = darkQuery?.matches ?? false;
  const onColorScheme = (e) => { isDark = e.matches; };
  const darkPalette = ["#47e59a", "#3a8ef5", "#f5b841", "#a78bfa", "#fb7185"];
  const lightPalette = ["#0d5c50", "#1e9b74", "#a64b2a", "#3a6f7d"];
  let w = 0, hgt = 0, dpr = 1, pts = [], raf = 0;
  let targetX = 0.52, targetY = 0.38, curX = 0.52, curY = 0.38;
  let vx = 0, vy = 0, pointerActive = false;

  const buildGrid = () => {
    w = Math.max(1, window.innerWidth);
    hgt = Math.max(1, window.innerHeight);
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(hgt * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    pts = [];
    const step = w < 640 ? 40 : 34;
    for (let y = step * 0.5; y < hgt + step; y += step) {
      for (let x = step * 0.5; x < w + step; x += step) {
        const jx = (Math.sin(x * 12.9898 + y * 78.233) * 43758.5453) % 1;
        const jy = (Math.sin(x * 39.346 + y * 11.135) * 24634.6345) % 1;
        pts.push({
          x: x + (jx - 0.5) * 18,
          y: y + (jy - 0.5) * 18,
          ci: Math.abs(Math.floor(x * 7 + y * 13)) % 5,
        });
      }
    }
  };

  const draw = (t) => {
    ctx.clearRect(0, 0, w, hgt);
    const time = t * 0.001;
    const dark = isDark;
    const palette = dark ? darkPalette : lightPalette;

    if (!pointerActive) {
      targetX = 0.70 + Math.cos(time * 0.30) * 0.14;
      targetY = 0.34 + Math.sin(time * 0.24) * 0.11;
    }
    // Smooth spring-damper physics following cursor across entire viewport
    const ax = (targetX - curX) * 0.12;
    const ay = (targetY - curY) * 0.12;
    vx = (vx + ax) * 0.76;
    vy = (vy + ay) * 0.76;
    curX += vx;
    curY += vy;

    const mx = curX * w;
    const my = curY * hgt;
    const maxR = Math.min(w, hgt) * 0.44;
    const ringR = maxR * 0.52;
    const ambientDot = dark ? "rgba(71, 229, 154, 0.07)" : "rgba(13, 92, 80, 0.06)";

    for (let i = 0; i < pts.length; i += 1) {
      const p = pts[i];
      const dx = p.x - mx;
      const dy = p.y - my;
      const dist = Math.hypot(dx, dy);
      if (dist > maxR * 1.18) {
        ctx.fillStyle = ambientDot;
        ctx.fillRect(p.x - 0.75, p.y - 0.75, 1.5, 1.5);
        continue;
      }
      const ringBell = Math.exp(-Math.pow((dist - ringR) / (maxR * 0.34), 2));
      const coreFade = Math.min(1, dist / 52);
      const strength = ringBell * coreFade;
      if (strength < 0.03) continue;

      const angle = Math.atan2(dy, dx);
      const len = 2.6 + strength * 9.5;
      const thick = 1.4 + strength * 1.5;
      const push = strength * 10;

      ctx.save();
      ctx.translate(p.x + Math.cos(angle) * push, p.y + Math.sin(angle) * push);
      ctx.rotate(angle);
      ctx.globalAlpha = (dark ? 0.09 : 0.05) + strength * (dark ? 0.38 : 0.24);
      ctx.fillStyle = palette[p.ci % palette.length];
      ctx.beginPath();
      ctx.roundRect(-len * 0.5, -thick * 0.5, len, thick, thick * 0.5);
      ctx.fill();
      ctx.restore();
    }
  };

  const loop = (t) => {
    if (document.hidden) { raf = 0; return; }
    draw(t);
    raf = requestAnimationFrame(loop);
  };

  const onMove = (e) => {
    if (!w || !hgt) return;
    targetX = Math.max(0, Math.min(1, e.clientX / w));
    targetY = Math.max(0, Math.min(1, e.clientY / hgt));
    pointerActive = true;
  };
  const onLeave = () => { pointerActive = false; };
  const onResize = () => { buildGrid(); if (REDUCED_MOTION()) draw(0); };
  const onVis = () => { if (!document.hidden && !REDUCED_MOTION() && !raf) raf = requestAnimationFrame(loop); };

  buildGrid();
  window.addEventListener("pointermove", onMove, { passive: true });
  document.addEventListener("pointerleave", onLeave, { passive: true });
  window.addEventListener("resize", onResize, { passive: true });
  document.addEventListener("visibilitychange", onVis);
  darkQuery?.addEventListener("change", onColorScheme);

  if (REDUCED_MOTION()) draw(0);
  else raf = requestAnimationFrame(loop);

  activeFieldCleanup = () => {
    if (raf) cancelAnimationFrame(raf);
    window.removeEventListener("pointermove", onMove);
    document.removeEventListener("pointerleave", onLeave);
    window.removeEventListener("resize", onResize);
    document.removeEventListener("visibilitychange", onVis);
    darkQuery?.removeEventListener("change", onColorScheme);
  };
}

function attachScrollReveals(root) {
  const targets = [...root.querySelectorAll(".im-reveal")];
  if (!targets.length) return;
  if (REDUCED_MOTION() || typeof IntersectionObserver === "undefined") {
    targets.forEach((el) => el.classList.add("is-in"));
    return;
  }
  const io = new IntersectionObserver((entries) => {
    for (const entry of entries) {
      if (entry.isIntersecting) {
        entry.target.classList.add("is-in");
        io.unobserve(entry.target);
      }
    }
  }, { threshold: 0.12, rootMargin: "0px 0px -24px 0px" });
  document.documentElement.classList.add("im-scroll-reveal");
  targets.forEach((el) => io.observe(el));
}

// Sticky header scroll elevation (native passive scroll)
const appHeader = document.querySelector(".app-header");
if (appHeader) {
  const syncHeader = () => appHeader.classList.toggle("scrolled", window.scrollY > 12);
  window.addEventListener("scroll", syncHeader, { passive: true });
  syncHeader();
}
// The nav strip scrolls on small screens; keep the current section visible without moving the page.
const navMain = document.querySelector("nav.main");
function revealActiveNav() {
  const on = navMain?.querySelector("button.on");
  if (!navMain || !on) return;
  const left = on.offsetLeft, right = left + on.offsetWidth;
  const viewLeft = navMain.scrollLeft, viewRight = viewLeft + navMain.clientWidth;
  if (left < viewLeft) navMain.scrollLeft = Math.max(0, left - 12);
  else if (right > viewRight - 36) navMain.scrollLeft = Math.min(right - navMain.clientWidth + 36, navMain.scrollWidth - navMain.clientWidth);
}
revealActiveNav();

// Carátula: cada palabra que la gente no conoce se explica tocándola.
// <details> = pica y se despliega; el texto siempre va por textContent (h()).
function explainChip(label, text) {
  return h("details", { class: "im-chip" },
    h("summary", {}, label, h("span", { class: "chip-plus", "aria-hidden": "true" }, "¿?")),
    h("p", {}, text));
}

function market() {
  // Portada del hackatón (Entrega A, 10.12.2026): móvil primero, fondo petróleo mate, sin confeti.
  // Logos oficiales de Pey/CoDi (docs.pey.mx/brand-assets) con ayuda independiente por marca.
  document.body.classList.add("home-cover");
  cleanup.push(() => document.body.classList.remove("home-cover"));
  const demoStore = CONFIG.demo_store;
  const goMarket = () => {
    if (demoStore) { location.assign(`/tienda/${encodeURIComponent(demoStore)}`); return; }
    const target = document.getElementById("mercado-vivo");
    if (!target) return;
    target.scrollIntoView({ behavior: REDUCED_MOTION() ? "auto" : "smooth" });
  };
  const brandChip = (key, summary, help) => h("details", { class: "im-brand-chip im-brand-" + key },
    h("summary", {}, summary),
    h("div", { class: "im-brand-help" },
      h("p", {}, help),
      h("button", { type: "button", class: "im-brand-more", onclick: () => { location.hash = key; } }, "Más sobre " + BRANDS[key].name, icon("arrow", "sm"))));

  const cover = h("section", { class: "im-cover", "aria-labelledby": "cover-title" },
    h("div", { class: "im-cover-inner" },
      h("div", { class: "im-cover-brands", "aria-label": "Pagos con Pey y CoDi" },
        h("span", { class: "im-brands-label" }, "Pagos con"),
        brandChip("pey", h("img", { src: "/pey-logo-blanco.svg", alt: "Pey", class: "im-brand-logo", decoding: "async" }),
          "Pey genera los cobros CoDi de ISyMarket."),
        brandChip("codi", h("img", { src: "/codi-logo-oficial.png", alt: "CoDi", class: "im-brand-logo codi", decoding: "async" }),
          "CoDi permite pagar desde la app de un banco compatible, por ejemplo al escanear un QR."),
        brandChip("pey-codi", h("img", { src: "/pey_codi_dark.svg", alt: "Pey + CoDi", class: "im-brand-logo combo", decoding: "async" }),
          "Pey genera el cobro CoDi; tu banco lo autoriza y Pey avisa cuando quedó pagado.")),
      h("h1", { id: "cover-title", class: "im-cover-title" }, "Tu tienda, a la vuelta de un clic."),
      h("p", { class: "im-intro" }, "Vende en tu colonia, cobra con CoDi y lleva la cuenta de cada abono."),
      h("div", { class: "im-cover-actions" },
        h("button", { type: "button", class: "im-access", onclick: goMarket },
          h("span", { class: "im-access-icon", "aria-hidden": "true" }, icon("box")),
          h("span", { class: "im-access-copy" },
            h("strong", {}, demoStore ? "Probar una compra" : "Comprar"),
            h("span", {}, demoStore ? "Catálogo de prueba" : "Encuentra productos y servicios de comercios cercanos")),
          icon("arrow", "sm")),
        h("button", { type: "button", class: "im-access", onclick: () => route("business") },
          h("span", { class: "im-access-icon", "aria-hidden": "true" }, icon("store")),
          h("span", { class: "im-access-copy" },
            h("strong", {}, "Mi negocio"),
            h("span", {}, "Tu tienda y tus pedidos")),
          icon("arrow", "sm")),
        h("a", { class: "im-access is-create", href: "/descubre" },
          h("span", { class: "im-access-icon", "aria-hidden": "true" }, icon("bot")),
          h("span", { class: "im-access-copy" },
            h("strong", {}, "Crea tu tienda en línea"),
            h("span", {}, "Cuéntale a CoDIA qué vendes")),
          icon("arrow", "sm")),
      ),
      h("div", { class: "im-cover-foot" },
        h("details", { class: "im-cover-chip" },
          h("summary", {}, "¿Qué es CoDIA?", h("span", { class: "chip-plus", "aria-hidden": "true" }, "¿?")),
          h("p", {}, "CoDIA es el asistente que arma tu tienda a partir de lo que vendes: le cuentas y la construye contigo.")),
        CONFIG.video_url && h("button", { type: "button", class: "im-video-slot", onclick: () => {
          if (videoNeedsConsent() && !readCookies().media) {
            toast("Activa «Opcionales: video» en Preferencias de privacidad");
            openLegal("cookies");
            return;
          }
          openVideo(null);
        } }, icon("eye"), h("span", {}, "Ver cómo funciona"))),
    ),
  );

  const gallery = h("div", { class: "im-gallery", "aria-label": "Ejemplos de tiendas" });
  cover.querySelector(".im-cover-inner").append(gallery);
  cleanup.push(renderGallery(gallery, h, (products, accent) => vitrina(products, accent, false)));

  // The cover and consent controls do not depend on the marketplace feeds.
  const liveMarket = h("section", { class: "im-section", id: "mercado-vivo" },
    h("p", { role: "status" }, "Cargando encargos y servicios…"));
  if (!demoStore) {
    Promise.all([api("GET", "/v1/tasks"), api("GET", "/v1/services")]).then(([tasks, services]) => {
      if (liveMarket.isConnected) liveMarket.replaceChildren(...marketListings(tasks, services));
    }).catch(() => {
      liveMarket.replaceChildren(h("p", { role: "status" }, "No se pudieron cargar los encargos y servicios."),
        h("button", { onclick: () => route("market") }, "Reintentar"));
    });
  }
  function marketListings(tasks, services) {
    return [
      h("div", { class: "im-market-head" },
        h("div", {},
          h("h2", {}, "Encargos abiertos y servicios disponibles"),
          h("p", { class: "im-scope-note" }, "Catálogo de la demo: encargos y servicios reales de esta base de prueba."),
        ),
        h("div", { class: "row" },
          h("button", { class: "primary", onclick: () => route("publish") }, icon("plus"), "Publicar encargo"),
          h("button", { onclick: () => route("provider") }, "Ser proveedor"),
        ),
      ),
      h("div", { class: "kinds im-kinds" },
        h("div", {}, h("b", {}, "Personas"), "Diseño, redacción, fotografía y oficios con nombre propio."),
        h("div", {}, h("b", {}, "Cómputo"), "Procesos ejecutados en máquinas aisladas con límites verificables."),
        h("div", {}, h("b", {}, "Agentes"), "Agentes de IA respaldados siempre por una persona responsable."),
      ),
      h("h3", { class: "im-sub-h" }, "Encargos abiertos"),
      tasks.length ? h("div", { class: "grid" }, tasks.map((t) => h("div", { class: "card click tcard", role: "link", tabindex: "0", onclick: () => route("task", t.id), onkeydown: goKey(() => route("task", t.id)) },
        h("div", { class: "row" }, kind(t.provider_kind), state(t.acceptance.mode)), h("h3", {}, t.title),
        h("div", { class: "foot" }, h("span", { class: "price" }, fmtMoney(t.budget_cents)), h("span", { class: "meta" }, "vence ", new Date(t.deadline).toLocaleDateString("es-MX", { day: "numeric", month: "short" }), " · @", t.buyer_handle)))))
        : h("div", { class: "empty" }, h("b", {}, "Aún no hay encargos abiertos"), h("span", {}, "Publica el primero para recibir ofertas de personas, cómputo o agentes."), h("button", { class: "primary", onclick: () => route("publish") }, "Publicar encargo")),
      h("h3", { class: "im-sub-h" }, "Servicios"),
      services.length ? h("div", { class: "grid" }, services.map((s) => h("div", { class: "card tcard" },
        h("div", { class: "row" }, kind(s.provider_kind), h("span", { class: "meta" }, s.provider_name)), h("h3", {}, s.title),
        h("p", {}, s.description),
        h("div", { class: "foot" }, h("span", { class: "price" }, fmtMoney(s.price_cents)), h("span", { class: "meta" }, `${s.delivery_days} días · ${STATE[s.validation_mode] || s.validation_mode}`)))))
        : h("div", { class: "empty" }, h("b", {}, "Aún no hay servicios publicados"), h("span", {}, "Crea tu perfil en «Ser proveedor» para ofrecer tus servicios aquí.")),
    ];
  }

  page(
    cover,
    h("div", { class: "im-afterground" },
      !demoStore && liveMarket,
      downloadsSection(),
      h("footer", { class: "im-footer" },
        h("div", {}, h("strong", {}, "ISyMarket"), " · Plataforma abierta de comercio y mercado con cobro CoDi vía Pey."),
        h("div", { class: "im-footer-note" }, "ISyMarket es un proyecto independiente; no tiene afiliación oficial con Pey ni con Banxico y no custodia fondos."),
        h("div", { class: "im-footer-links" },
          h("button", { type: "button", onclick: () => openLegal("terms") }, "Términos"),
          h("a", { class: "im-footer-link", href: "/privacidad" }, "Aviso de privacidad"),
          h("button", { type: "button", onclick: () => openLegal("cookies") }, "Preferencias de privacidad")),
      ),
    ),
  );
  cleanup.push(() => { activeFieldCleanup?.(); activeFieldCleanup = null; document.getElementById("im-bg-field")?.remove(); });
}
function publish() {
  const f = h("form", { class: "stack", onsubmit: run(async (e) => {
    const d = formData(e.target);
    const mode = d.mode;
    const acceptance = { mode, criteria: d.criteria.split("\n").map((s) => s.trim()).filter(Boolean),
      validators: mode === "HUMAN" ? [] : d.contains ? [{ type: "contains", value: d.contains }] : [{ type: "min_bytes", value: 1 }] };
    const t = await api("POST", "/v1/tasks", { title: d.title, description: d.description, budget_cents: Math.round(Number(d.budget) * 100),
      deadline: d.deadline, provider_kind: d.kind || null, deliverables: d.deliverables.split("\n").map((s) => s.trim()).filter(Boolean),
      acceptance, constraints: d.constraints });
    toast("Encargo publicado"); route("task", t.id);
  }) },
    h("label", {}, "Título", h("input", { name: "title", required: true, maxlength: 120, placeholder: "Ej.: Logo para mi cafetería" })),
    h("label", {}, "Descripción", h("textarea", { name: "description", required: true })),
    h("div", { class: "fields" },
      h("label", {}, "Presupuesto", h("div", { class: "input-affix" }, h("span", { class: "affix-mxn" }, "MXN"), h("input", { name: "budget", type: "number", min: "0.01", step: "0.01", required: true, inputmode: "decimal" }))),
      h("label", {}, "Fecha límite", h("input", { name: "deadline", type: "date", required: true }))),
    h("label", {}, "¿Quién puede hacerlo?", h("select", { name: "kind" }, h("option", { value: "" }, "Cualquiera"), ["HUMAN", "COMPUTE", "AGENT"].map((k) => h("option", { value: k }, KIND[k])))),
    h("label", {}, h("span", {}, "Entregables ", h("span", { class: "hint" }, "(uno por línea)")), h("textarea", { name: "deliverables", required: true })),
    h("label", {}, "Cómo se acepta", h("select", { name: "mode" }, ["HUMAN", "HYBRID", "DETERMINISTIC"].map((k) => h("option", { value: k }, STATE[k])))),
    h("label", {}, h("span", {}, "Criterios de aceptación ", h("span", { class: "hint" }, "(uno por línea)")), h("textarea", { name: "criteria" })),
    h("label", {}, h("span", {}, "El entregable debe contener ", h("span", { class: "hint" }, "(aceptación híbrida o automática)")), h("input", { name: "contains" })),
    h("label", {}, "Restricciones", h("input", { name: "constraints" })),
    h("div", {}, token() ? h("button", { class: "primary" }, "Publicar") : h("button", { class: "primary", onclick: () => $("#signup").click() }, "Crear cuenta y publicar")));
  page(h("div", { class: "page-head" }, h("h1", {}, "Publicar encargo"), h("p", {}, "Describe qué necesitas y cómo vas a aceptarlo. Las ofertas llegan aquí; tú eliges.")), f);
}

async function task(id) {
  const t = await api("GET", "/v1/tasks/" + id);
  const me = token() ? await api("GET", "/v1/me") : null;
  const isBuyer = me && me.user.id === t.buyer_user_id;
  const bids = me ? await api("GET", `/v1/tasks/${id}/bids`) : [];
  const box = h("div", {});
  box.append(h("button", { class: "back", onclick: () => route("market") }, icon("back"), "Mercado"),
    h("div", { class: "page-head" }, h("div", { class: "row" }, kind(t.provider_kind), state(t.status)), h("h1", {}, t.title),
      h("div", { class: "row" }, h("span", { class: "money", style: "font-size:1.375rem" }, fmtMoney(t.budget_cents)), h("span", { class: "meta" }, "publicado por @" + t.buyer_handle))),
    h("p", { class: "untrusted" }, t.description),
    h("div", { class: "meta" }, "Entregables: ", t.deliverables.join(" · ")),
    h("div", { class: "meta" }, "Aceptación ", STATE[t.acceptance.mode] || t.acceptance.mode, ": ", [...t.acceptance.criteria, ...t.acceptance.validators.map((v) => v.type + "=" + JSON.stringify(v.value))].join(" · ")),
    h("h2", {}, "Ofertas"));
  if (!bids.length) box.append(h("div", { class: "empty" }, isBuyer ? "Sin ofertas todavía." : "No ves ofertas ajenas."));
  for (const b of bids) box.append(h("div", { class: "card row" }, kind(b.provider_kind), h("b", {}, b.provider_name), money(b.amount_cents), h("span", { class: "meta" }, b.eta_days + " días · " + b.message), state(b.status),
    isBuyer && t.status === "OPEN" && h("button", { class: "primary", onclick: run(async () => { const c = await api("POST", `/v1/tasks/${id}/award`, { bid_id: b.id }); toast("Contrato propuesto"); route("contract", c.id); }) }, "Elegir y proponer contrato")));
  if (me && !isBuyer && t.status === "OPEN" && me.providers.length) {
    box.append(h("h2", {}, "Ofertar"), h("form", { class: "stack", onsubmit: run(async (e) => {
      const d = formData(e.target);
      await api("POST", `/v1/tasks/${id}/bids`, { provider_id: d.provider_id, amount_cents: Math.round(Number(d.amount) * 100), eta_days: Number(d.eta), message: d.message });
      toast("Oferta enviada"); route("task", id);
    }) },
      h("label", {}, "Como", h("select", { name: "provider_id" }, me.providers.map((p) => h("option", { value: p.id }, `${p.display_name} (${KIND[p.kind] || p.kind})`)))),
      h("div", { class: "fields" },
        h("label", {}, "Monto", h("div", { class: "input-affix" }, h("span", { class: "affix-mxn" }, "MXN"), h("input", { name: "amount", type: "number", step: "0.01", min: "0.01", required: true, inputmode: "decimal" }))),
        h("label", {}, "Días", h("input", { name: "eta", type: "number", min: "1", required: true }))),
      h("label", {}, "Mensaje", h("input", { name: "message" })),
      h("div", {}, h("button", { class: "primary" }, "Enviar oferta"))));
  } else if (me && !isBuyer && !me.providers.length) box.append(h("p", { class: "notice" }, "Para ofertar, crea un perfil en «Ser proveedor»."));
  page(box);
}

async function contracts() {
  if (!token()) return needAccount("Mis contratos", "Aquí aparecen los contratos que firmas como comprador o proveedor.");
  const list = await api("GET", "/v1/contracts");
  page(h("div", { class: "page-head" }, h("h1", {}, "Mis contratos")),
    list.length ? h("div", { class: "grid" }, list.map((c) => h("div", { class: "card click", role: "link", tabindex: "0", onclick: () => route("contract", c.id), onkeydown: goKey(() => route("contract", c.id)) },
      h("div", { class: "row" }, state(c.status), state(c.work_status)), h("div", { class: "meta" }, c.task_title || c.title || c.scope?.title || "Contrato de trabajo"), h("div", { class: "hash", style: "margin-top:8px" }, c.id), h("div", { class: "meta" }, "versión activa ", c.active_version ?? "ninguna", " · última ", c.latest_version))))
    : h("div", { class: "empty" }, h("b", {}, "Sin contratos"), h("span", {}, "Aparecen cuando eliges una oferta o te eligen a ti.")));
}

async function contract(id) {
  const c = await api("GET", "/v1/contracts/" + id);
  const latest = c.versions[c.versions.length - 1];
  const t = latest.terms;
  const signed = (v, role) => c.signatures.some((s) => s.version === v && s.role === role);
  const sig = (ok) => h("span", { class: "chip " + (ok ? "ok" : "") }, ok ? "firmó" : "pendiente");
  const box = h("div", {},
    h("button", { class: "back", onclick: () => route("contracts") }, icon("back"), "Mis contratos"),
    h("div", { class: "page-head" }, h("div", { class: "row" }, state(c.status), state(c.work_status), h("span", { class: "meta" }, "tu rol: " + ({ BUYER: "comprador", PROVIDER: "proveedor" }[c.your_role] || c.your_role))),
      h("h1", {}, t.scope.title), h("div", {}, h("span", { class: "money", style: "font-size:1.375rem" }, fmtMoney(t.amount.value_cents)))),
    h("p", { class: "meta" }, "Versión ", latest.version, " · hash de términos:"), h("div", { class: "hash" }, latest.terms_hash),
    h("p", { class: "row" }, "Firmas v", latest.version, ": comprador ", sig(signed(latest.version, "BUYER")), " proveedor ", sig(signed(latest.version, "PROVIDER"))),
    !signed(latest.version, c.your_role) && ["PROPOSED", "ACTIVE"].includes(c.status) && h("button", { class: "primary", onclick: run(async () => {
      await api("POST", `/v1/contracts/${id}/sign`, { version: latest.version, terms_hash: latest.terms_hash }); toast("Firmado"); route("contract", id); }) }, `Firmar versión ${latest.version} (acepto estos términos exactos)`),
    h("details", {}, h("summary", {}, "Términos completos (JSON canónico)"), h("pre", {}, JSON.stringify(t, null, 2))));
  if (c.your_role === "PROVIDER" && c.status === "ACTIVE" && ["NOT_STARTED", "REJECTED"].includes(c.work_status)) {
    box.append(h("h2", {}, "Entregar"), h("form", { class: "stack", onsubmit: run(async (e) => {
      const d = formData(e.target); await api("POST", `/v1/contracts/${id}/deliveries`, d); toast("Entregado"); route("contract", id); }) },
      h("label", {}, "Nombre de archivo", h("input", { name: "filename", value: "entregable.txt" })),
      h("label", {}, "Contenido", h("textarea", { name: "content", required: true })),
      h("label", {}, "Nota", h("input", { name: "note" })), h("div", {}, h("button", { class: "primary" }, "Entregar"))));
  }
  box.append(h("h2", {}, "Entregas"));
  if (!c.deliveries.length) box.append(h("div", { class: "empty" }, "Sin entregas."));
  for (const d of c.deliveries) {
    const card = h("div", { class: "card", style: "display:grid;gap:8px;margin-bottom:8px" }, h("div", { class: "row" }, state(d.status), h("b", {}, d.filename), h("span", { class: "meta" }, d.size_bytes + " B · v" + d.contract_version)), h("div", { class: "hash" }, "sha256 " + d.content_sha256));
    if (d.validation_report) card.append(h("div", { class: "meta" }, "Validadores: ", d.validation_report.passed ? "pasan" : "fallan", " — ", d.validation_report.results.map((r) => `${r.validator.type}:${r.passed ? "ok" : "no"}`).join(", ")));
    card.append(h("div", {}, h("button", { class: "ghost", onclick: run(async () => { const x = await api("GET", "/v1/deliveries/" + d.id); card.append(h("pre", { class: "untrusted" }, x.content)); }) }, icon("eye"), "Ver contenido (no confiable)")));
    if (c.your_role === "BUYER" && d.status === "PENDING_REVIEW") {
      card.append(h("div", { class: "row" },
        h("button", { class: "primary", onclick: run(async () => { await api("POST", `/v1/deliveries/${d.id}/decision`, { decision: "ACCEPT", terms_hash: d.terms_hash }); toast("Aceptado"); route("contract", id); }) }, "Aceptar entregable"),
        h("button", { onclick: run(async () => { const reason = prompt("Motivo del rechazo:"); if (!reason) return; await api("POST", `/v1/deliveries/${d.id}/decision`, { decision: "REJECT", reason, terms_hash: d.terms_hash }); route("contract", id); }) }, "Rechazar")));
    }
    box.append(card);
  }
  if (c.work_status === "ACCEPTED") box.append(await paymentPanel(c));
  box.append(h("h2", {}, "Historial auditable"), h("ol", { class: "timeline" }, c.events.map((e) => h("li", {}, `${new Date(e.at).toLocaleString("es-MX")} · ${e.type} · ${e.actor}`))));
  page(box);
}

async function provider() {
  if (!token()) return needAccount("Ser proveedor", "Un perfil es tu negocio o tu servicio; un agente o recurso de cómputo siempre queda a tu nombre.");
  const me = await api("GET", "/v1/me");
  page(
    h("div", { class: "page-head" }, h("h1", {}, "Ser proveedor"), h("p", {}, "Un perfil es tu negocio o tu servicio. Un agente o recurso de cómputo siempre queda a tu nombre: tú eres la persona responsable.")),
    h("h2", {}, "Mis perfiles de proveedor"),
    me.providers.length ? h("div", { class: "grid" }, me.providers.map((p) => h("div", { class: "card" }, kind(p.kind), h("h3", {}, p.display_name), h("div", { class: "hash" }, p.id)))) : h("div", { class: "empty" }, h("b", {}, "Todavía no ofreces nada"), h("span", {}, "Crea tu primer perfil abajo.")),
    h("h2", {}, "Nuevo perfil"),
    h("form", { class: "stack", onsubmit: run(async (e) => { const d = formData(e.target);
      await api("POST", "/v1/providers", { kind: d.kind, display_name: d.display_name, bio: d.bio, capabilities: d.capabilities.split(",").map((s) => s.trim()).filter(Boolean) }); toast("Perfil creado"); route("provider"); }) },
      h("label", {}, "Tipo", h("select", { name: "kind" }, ["HUMAN", "COMPUTE", "AGENT"].map((k) => h("option", { value: k }, KIND[k])))),
      h("label", {}, "Nombre", h("input", { name: "display_name", required: true })),
      h("label", {}, "Descripción", h("textarea", { name: "bio" })),
      h("label", {}, h("span", {}, "Capacidades ", h("span", { class: "hint" }, "(separadas por coma)")), h("input", { name: "capabilities" })),
      h("div", {}, h("button", { class: "primary" }, "Crear perfil"))),
    me.providers.length ? h("div", {}, h("h2", {}, "Publicar servicio"), h("form", { class: "stack", onsubmit: run(async (e) => { const d = formData(e.target);
      await api("POST", "/v1/services", { provider_id: d.provider_id, title: d.title, description: d.description, price_cents: Math.round(Number(d.price) * 100), delivery_days: Number(d.days), validation_mode: d.mode }); toast("Servicio publicado"); route("market"); }) },
      h("label", {}, "Perfil", h("select", { name: "provider_id" }, me.providers.map((p) => h("option", { value: p.id }, p.display_name)))),
      h("label", {}, "Título", h("input", { name: "title", required: true })),
      h("label", {}, "Descripción", h("textarea", { name: "description", required: true })),
      h("div", { class: "fields" },
        h("label", {}, "Precio", h("div", { class: "input-affix" }, h("span", { class: "affix-mxn" }, "MXN"), h("input", { name: "price", type: "number", step: "0.01", min: "0.01", required: true, inputmode: "decimal" }))),
        h("label", {}, "Días de entrega", h("input", { name: "days", type: "number", min: "1", required: true }))),
      h("label", {}, "Validación", h("select", { name: "mode" }, ["HUMAN", "HYBRID", "DETERMINISTIC"].map((k) => h("option", { value: k }, STATE[k])))),
      h("div", {}, h("button", { class: "primary" }, "Publicar servicio")))) : null);
}

// ---------- business: sites + onboarding ----------
const THEMES = { conversion: "Conversión", "clean-commerce": "Comercio limpio", minimal: "Mínimo", dark: "Oscuro", "editorial-luxury": "Editorial", "industrial-retail": "Industrial", "technical-dark": "Técnico" };
const slugify = (s) => (s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40);

// ---------- Mi negocio: panel, retomar una tienda del navegador o crear con CoDIA ----------
/** Estado vacío centrado (caso de las capturas): el mismo mensaje de la portada y el
 *  mismo recorrido de CoDIA. Sin el paso «Ir a Ser proveedor» — el alta del perfil lo
 *  resuelve el recorrido de creación; cambiar de cuenta y el alta de demostración
 *  quedan como acciones separadas. */
function businessEmpty(opts = {}) {
  return page(h("div", { class: "business-empty" },
    icon("store", "lg"),
    h("h1", {}, "Crea tu tienda en línea"),
    h("p", { class: "business-empty-lead" }, opts.otroEntorno
      ? "Esta cuenta no tiene tienda en este entorno de ISyMarket: si la abriste en otro servidor, sigue ahí. Aquí puedes empezar una nueva."
      : "Cuéntale a CoDIA qué vendes y revisa tu tienda antes de publicarla."),
    h("a", { class: "primary business-empty-cta", href: "/descubre" }, "Crear mi tienda con CoDIA"),
    h("p", { class: "business-empty-sep" }, "o, por separado:"),
    h("button", { type: "button", class: "ghost", onclick: () => $("#signup").click() }, "Crear cuenta de demostración"),
    opts.avanzado ? h("details", { class: "business-empty-advanced" }, h("summary", {}, "Prefiero armarla paso a paso"), opts.avanzado) : null));
}

/** Elección entre tiendas ya existentes en este navegador (por nombre, abiertas con la
 *  sesión de SU cuenta; nunca se accede a una tienda por el nombre). */
function businessRetake(others) {
  return page(h("div", { class: "page-head" }, h("h1", {}, "Mi negocio"),
      h("p", {}, "La cuenta activa todavía no tiene tienda.")),
    h("div", { class: "business-retake" },
      h("h2", {}, "Retomar mi negocio"),
      h("p", { class: "business-retake-lead" }, "En este navegador hay tiendas de otras cuentas de demostración:"),
      h("ul", { class: "business-retake-list" }, others.map((o) => h("li", {},
        h("button", { type: "button", class: "business-retake-item", onclick: () => { store.current = o.handle; renderAccounts(); toast("Cuenta @" + o.handle + " seleccionada"); route("business"); } },
          h("span", { class: "business-retake-main" }, h("b", {}, o.siteName), h("span", {}, "Abrir su panel y pedidos"), icon("arrow", "sm")),
          h("span", { class: "meta" }, "@" + o.handle))))),
      h("div", { class: "business-retake-alt" },
        h("a", { class: "primary business-empty-cta", href: "/descubre" }, "Crear mi tienda con CoDIA"),
        h("button", { type: "button", class: "ghost", onclick: () => $("#signup").click() }, "Crear cuenta de demostración"))));
}

/** La llave de la cuenta no es válida aquí: caducada o de otro entorno. Nunca se
 *  intenta abrir una tienda por el nombre. */
function businessSessionInvalid() {
  const meta = accountMeta()[store.current] || {};
  return page(h("div", { class: "page-head" }, h("h1", {}, "Mi negocio")),
    h("div", { class: "business-empty" },
      icon("lock", "lg"),
      h("h1", {}, "No pudimos abrir tu sesión aquí"),
      h("p", { class: "business-empty-lead" }, meta.siteName
        ? `La llave de esta cuenta no es válida en este servidor: puede estar caducada o venir de otro entorno de ISyMarket (la tienda que le conocemos: ${meta.siteName}). Entra de nuevo o cambia de cuenta.`
        : "La llave de esta cuenta no es válida en este servidor: puede estar caducada o venir de otro entorno de ISyMarket. Entra de nuevo o cambia de cuenta."),
      h("button", { type: "button", class: "primary", onclick: () => $("#signup").click() }, "Crear cuenta de demostración")));
}

async function business() {
  if (!token()) {
    await refreshAccountMeta();
    const others = accountsWithStores();
    if (others.length) return businessRetake(others);
    return businessEmpty();
  }
  let me, list;
  try {
    [me, list] = await Promise.all([api("GET", "/v1/me"), api("GET", "/v1/sites")]);
  } catch (err) {
    if (err?.status === 401) return businessSessionInvalid();
    throw err;
  }
  if (list.length) {
    const sites = await Promise.all(list.map((x) => api("GET", `/v1/sites/${x.id}`).catch(() => ({ ...x, spec: { name: x.slug }, products: [] }))));
    return dashboard(sites, me);
  }
  await refreshAccountMeta();
  const others = accountsWithStores().filter((x) => x.handle !== store.current);
  if (others.length) return businessRetake(others);
  const meta = accountMeta()[store.current] || {};
  return businessEmpty({ otroEntorno: Boolean(meta.siteId), avanzado: me.providers.length ? createSite(me) : null });
}

// ---------- dashboard: the landing of Mi negocio once a store exists ----------
// Lead figure is the money that actually arrived; in fixture mode the simulated amount is
// shown instead, always labelled, and the real confirmed figure stays visible beside it.
let dashRange = "30d";
const DASH_RANGES = [["today", "Hoy"], ["7d", "7 días"], ["30d", "30 días"], ["all", "Todo"]];
const dashSiteKey = "ism.dashSite";

function dashBounds(key) {
  if (key === "all") return {};
  const start = new Date();
  start.setHours(0, 0, 0, 0);
  if (key !== "today") start.setDate(start.getDate() - (key === "7d" ? 6 : 29));
  return { from: start.toISOString() };
}

function dashFigure(cents) {
  return h("p", { class: "dash-figure money" }, fmtMoney(cents));
}

/** The numbers block, rebuilt alone when the range changes. */
async function dashNumbers(siteId, host) {
  host.setAttribute("aria-busy", "true");
  try {
    const b = dashBounds(dashRange);
    const qs = new URLSearchParams();
    if (b.from) qs.set("from", b.from);
    const summary = await api("GET", `/v1/sites/${siteId}/accounting/summary${qs.toString() ? "?" + qs : ""}`).catch(() => null);
    fill(host, summary ? buildNumbers(summary) : h("p", { class: "notice" }, "No se pudieron leer los números de este periodo. Vuelve a intentarlo."));
  } catch (err) {
    fill(host, h("p", { class: "notice" }, err?.message || "No se pudieron leer los números de este periodo."));
  } finally {
    host.removeAttribute("aria-busy");
  }
}

function buildNumbers(summary) {
  const m = summary.metrics;
  const live = CONFIG.payments_mode === "live";
  const lead = live ? m.collected_confirmed_cents : m.collected_simulated_cents;
  const idle = !m.ordered_cents && !m.collected_confirmed_cents && !m.collected_simulated_cents;
  const side = idle ? [] : [
    live ? null : [m.collected_confirmed_cents, "Cobrado real confirmado"],
    [m.receivable_cents, "Por cobrar"],
    [m.ordered_cents, "Vendido en total"],
    [Math.max(0, m.refunds_cents + m.discounts_cents), "Devoluciones y descuentos"],
  ].filter(Boolean);
  return h("div", { class: "dash-lead-inner" },
    h("div", { class: "dash-lead-main" },
      h("p", { class: "dash-label" }, live ? "Cobrado" : "Cobrado en modo prueba"),
      dashFigure(lead),
      h("p", { class: "dash-caption" }, live
        ? "Pago confirmado por Pey. ISyMarket no retiene ese dinero."
        : "Cobros sintéticos del fixture de pey: no es dinero real. Lo que confirma Pey se cuenta aparte, aquí abajo.")),
    side.length
      ? h("div", { class: "dash-figures" }, side.map(([cents, label]) => h("div", {}, h("b", { class: "money" }, fmtMoney(cents)), h("span", {}, label))))
      : h("p", { class: "dash-idle" }, "Todavía no hay ventas en este periodo. Cuando entre el primer pedido, sus cifras aparecen aquí."),
    summary.gross_profit_cents == null
      ? h("p", { class: "notice dash-notice" }, icon("alert", "sm"), h("span", {}, "No calculamos tu utilidad todavía: faltan los costos de tus productos. Regístralos en «Libro y derechos» y el número aparece aquí."))
      : h("p", { class: "dash-profit" }, "Utilidad con costos completos: ", h("b", { class: "money" }, fmtMoney(summary.gross_profit_cents))),
  );
}

function dashOrders(siteId, orders) {
  const rows = orders.slice(0, 6);
  return h("section", { class: "dash-card" },
    h("div", { class: "dash-card-head" },
      h("h2", {}, "Últimos pedidos"),
      h("button", { class: "ghost", onclick: () => route("site", siteId, { tab: "till" }) }, "Abrir caja", icon("arrow", "sm"))),
    rows.length
      ? h("ul", { class: "dash-orders" }, rows.map((o) => h("li", {},
          h("span", { class: "dash-order-concept" }, o.concept || "Venta"),
          h("span", { class: "dash-order-meta meta" }, (o.channel === "POS" ? "Mostrador" : "En línea"), " · ", when(o.created_at)),
          h("span", { class: "dash-order-money money" }, fmtMoney(o.total_cents)),
          state(o.status))))
      : h("div", { class: "empty" }, h("b", {}, "Todavía no hay pedidos"), h("span", {}, "Aparecen aquí en cuanto alguien compre en tu tienda o cobres en mostrador.")),
  );
}

function dashSide(siteId, site, customers = []) {
  const products = site.products || [];
  const noPhoto = products.filter((p) => !p.image_url).length;
  const noPrice = products.filter((p) => !p.price_cents).length;
  const isLive = Boolean(site.published_version || site.live_version) || site.status === "PUBLISHED";
  const next = !isLive
    ? { title: "Tu tienda aún no está en línea", body: "Genera una vista previa, revísala y publica tú.", action: "Preparar mi tienda", go: () => route("site", siteId) }
    : { title: "Tu tienda está en línea", body: "Comparte el enlace con tus clientes o imprime tu QR.", action: "Ver mi tienda", go: () => openAppPath(site.url, "Publica tu tienda para abrir el enlace") };
  return h("div", { class: "dash-side" },
    h("section", { class: "dash-card dash-next" },
      h("h2", {}, next.title),
      h("p", {}, next.body),
      h("button", { class: "primary", onclick: next.go }, next.action)),
    (() => {
      const owing = customers.filter((c) => c.outstanding_cents > 0);
      const total = owing.reduce((t, c) => t + c.outstanding_cents, 0);
      return h("section", { class: "dash-card" },
        h("div", { class: "dash-card-head" },
          h("h2", {}, "Mi clientela"),
          h("button", { class: "ghost", onclick: () => route("site", siteId, { tab: "clientela" }) }, "Abrir", icon("arrow", "sm"))),
        h("p", { class: "dash-count" }, h("b", {}, String(owing.length)), owing.length === 1 ? " clienta te debe " : " clientas te deben ",
          h("b", { class: "money" }, fmtMoney(total))),
        customers.length === 0 && h("p", { class: "dash-hint" }, "La libreta del fiado: anota a quién le fiaste y cobra por CoDi cuando pague."));
    })(),
    h("section", { class: "dash-card" },
      h("div", { class: "dash-card-head" },
        h("h2", {}, "Catálogo"),
        h("button", { class: "ghost", onclick: () => route("site", siteId, { tab: "catalog" }) }, "Editar", icon("arrow", "sm"))),
      h("p", { class: "dash-count" }, h("b", {}, String(products.length)), products.length === 1 ? " producto" : " productos"),
      (noPhoto || noPrice) && h("p", { class: "dash-hint" },
        [noPhoto ? `${noPhoto} sin foto` : null, noPrice ? `${noPrice} sin precio` : null].filter(Boolean).join(" · "))),
  );
}

function dashboard(sites) {
  const wanted = localStorage.getItem(dashSiteKey);
  const site = sites.find((s) => s.id === wanted) || sites[0];
  localStorage.setItem(dashSiteKey, site.id);
  const numbersHost = h("div", { class: "dash-lead" });
  const pending = { orders: api("GET", `/v1/sites/${site.id}/orders`).catch(() => []), customers: api("GET", `/v1/sites/${site.id}/customers`).then((r) => r.customers || []).catch(() => []) };
  dashNumbers(site.id, numbersHost);
  const rangeBar = h("div", { class: "dash-range", role: "group", "aria-label": "Periodo de los números" },
    DASH_RANGES.map(([key, label]) => h("button", {
      type: "button", "aria-pressed": String(dashRange === key), "data-range": key,
      onclick: (e) => {
        dashRange = key;
        for (const b of rangeBar.children) b.setAttribute("aria-pressed", String(b.dataset.range === key));
        dashNumbers(site.id, numbersHost);
      },
    }, label)));
  const switcher = sites.length > 1
    ? h("label", { class: "dash-switch" }, "Negocio",
        h("select", { onchange: (e) => { localStorage.setItem(dashSiteKey, e.target.value); route("business"); } },
          sites.map((s) => h("option", { value: s.id, selected: s.id === site.id }, s.spec.name))))
    : null;
  const head = h("div", { class: "page-head dash-head" },
    h("div", {}, h("h1", {}, site.spec.name),
      h("p", {}, state(site.status), " ", h("span", { class: "dash-slug meta" }, "/" + site.slug))),
    h("div", { class: "dash-actions" },
      switcher,
      h("div", { class: "notify-bell", "aria-live": "polite" }),
      h("button", { class: "primary", onclick: () => route("site", site.id) }, icon("pen", "sm"), "Abrir editor")));
  const bellHost = head.querySelector(".notify-bell");
  startSiteNotifier(site.id, bellHost);
  cleanup.push(stopSiteNotifier);
  page(head, h("div", { class: "dash-range-row" }, h("span", { class: "eyebrow" }, "Periodo"), rangeBar),
    numbersHost,
    h("div", { class: "dash-body" }, h("div", { class: "dash-col" }), h("div", { class: "dash-col" })));
  Promise.all([pending.orders, pending.customers]).then(([orders, customers]) => {
    const [left, right] = document.querySelectorAll(".dash-body .dash-col");
    if (!left || !right) return;
    left.append(dashOrders(site.id, orders));
    right.append(dashSide(site.id, site, customers));
  });
}

function createSite(me) {
  let proposedProducts = [];
  const form = h("form", { class: "stack", id: "site-form", onsubmit: run(async (e) => { const d = formData(e.target);
      if (d.accent && !/^#[0-9a-fA-F]{6}$/.test(d.accent)) throw new Error("El color debe tener la forma #rrggbb");
      const r = await api("POST", "/v1/sites", { provider_id: d.provider_id, slug: d.slug, name: d.name, tagline: d.tagline, about: d.about, theme: d.theme, accent: d.accent || null, contact: { whatsapp: d.whatsapp, email: d.email, address: d.address } });
      if (proposedProducts.length) await api("POST", `/v1/sites/${r.id}/products`, { products: proposedProducts });
      toast("Sitio creado como borrador. Siguiente: genera la vista previa."); route("site", r.id); }) },
    h("label", {}, "Negocio", h("select", { name: "provider_id" }, me.providers.map((p) => h("option", { value: p.id }, p.display_name)))),
    h("div", { class: "fields" },
      h("label", {}, "Nombre", h("input", { name: "name", required: true, minlength: 2, maxlength: 60 })),
      h("label", {}, h("span", {}, "Dirección web ", h("span", { class: "hint" }, "(/s/…)")), h("input", { name: "slug", required: true, pattern: "[a-z0-9][a-z0-9\\-]{1,38}[a-z0-9]", placeholder: "mi-negocio" }))),
    h("label", {}, "Frase", h("input", { name: "tagline", maxlength: 160 })),
    h("label", {}, "Sobre nosotros", h("textarea", { name: "about", maxlength: 800 })),
    h("div", { class: "fields" },
      h("label", {}, "Estilo", h("select", { name: "theme" }, Object.entries(THEMES).map(([v, l]) => h("option", { value: v }, l)))),
      h("label", {}, h("span", {}, "Color ", h("span", { class: "hint" }, "(#rrggbb, opcional)")), h("input", { name: "accent", pattern: "#[0-9a-fA-F]{6}", placeholder: "#0e5e55" }))),
    h("div", { class: "fields" }, h("label", {}, "WhatsApp", h("input", { name: "whatsapp", inputmode: "tel" })), h("label", {}, "Correo", h("input", { name: "email", type: "email" }))),
    h("label", {}, "Dirección", h("input", { name: "address" })),
    h("div", { id: "proposed-products" }),
    h("div", {}, h("button", { class: "primary" }, "Crear sitio (borrador)")));
  const applyProposal = (p) => {
    const set = (n, v) => { const el = form.elements.namedItem(n); if (el) el.value = v ?? ""; };
    set("name", p.name); set("tagline", p.tagline); set("about", p.about); set("theme", p.theme); set("accent", p.accent);
    set("whatsapp", p.contact?.whatsapp); set("email", p.contact?.email); set("address", p.contact?.address);
    if (!form.elements.namedItem("slug").value) set("slug", slugify(p.name));
    proposedProducts = p.products || [];
    fill(form.querySelector("#proposed-products"), proposedProducts.length ? h("div", { class: "card" }, h("b", {}, "Productos propuestos (se guardan al crear)"),
      h("ul", { class: "meta" }, proposedProducts.map((x) => h("li", {}, x.name, " · ", money(x.price_cents))))) : null);
  };
  form.elements.namedItem("name").addEventListener("input", (e) => { const s = form.elements.namedItem("slug"); if (!s.dataset.touched) s.value = slugify(e.target.value); });
  form.elements.namedItem("slug").addEventListener("input", (e) => (e.target.dataset.touched = "1"));
  const desc = h("textarea", { rows: "7", maxlength: "2000", "aria-label": "Describe tu negocio", placeholder: "Ej.: Tacos Doña Lupe. Pastor y suadero desde 1990.\nTaco al pastor - $25\nAgua de horchata - $35" });
  const notice = h("div");
  const assist = CONFIG.assistant
    ? h("div", { class: "assist card" }, h("div", { class: "eyebrow" }, "Paso 1 · opcional"), h("h3", { style: "margin:0" }, "Cuéntanos de tu negocio"),
        h("p", { class: "meta", style: "margin:0" }, "Un asistente propone nombre, textos, estilo y productos. Tú revisas; nada se guarda ni se publica sin tu clic."),
        desc, h("div", {}, h("button", { onclick: run(async () => {
          const r = await api("POST", "/v1/sites/propose", { description: desc.value });
          applyProposal(r.proposal);
          fill(notice, h("p", { class: r.fixture ? "fixture" : "notice" }, r.fixture ? "Propuesta del asistente de prueba (determinista, sin IA)." : `Propuesta generada por ${r.model}. Revísala: puede equivocarse.`));
          toast("Propuesta lista: revisa el formulario"); }) }, "Proponer mi sitio")), notice)
    : h("div", { class: "assist notice" }, icon("alert"), "El asistente de sitios no está configurado en este servidor: llena el formulario.");
  return h("div", { class: "create" }, assist, h("div", {}, h("div", { class: "eyebrow", style: "margin-bottom:12px" }, "Paso 2 · revisa y crea tu borrador"), form));
}

// ---------- site ----------
let siteTab = "catalog";
async function site(id, opts = {}) {
  const [s, versionResponse, orderResponse] = await Promise.all([api("GET", `/v1/sites/${id}`), api("GET", `/v1/sites/${id}/versions`), api("GET", `/v1/sites/${id}/orders`)]);
  const versions = Array.isArray(versionResponse) ? versionResponse : Array.isArray(versionResponse?.versions) ? versionResponse.versions : [];
  const orders = Array.isArray(orderResponse) ? orderResponse : Array.isArray(orderResponse?.orders) ? orderResponse.orders : [];
  if (opts.tab) siteTab = opts.tab;
  const newest = versions[0]; // listVersions orders by n DESC
  const newestN = Number(versionNumber(newest));
  const pending = newest && !newest.live && !newest.deploys && Number.isFinite(newestN) && newestN > (s.published_version ?? 0) ? newest : null;
  const ctx = { id, s, versions, orders, pending, highlight: opts.highlight };
  const accent = s.spec.accent || getComputedStyle(document.documentElement).getPropertyValue("--acc").trim() || "#0e5e55";

  const generate = run(async () => {
    const v = await api("POST", `/v1/sites/${id}/versions`);
    openPreview(v.preview_url);
    previewToast(v);
    route("site", id, { tab: "versions", highlight: versionNumber(v) });
  });
  const stage = pending ? 1 : s.published_version ? 2 : 0;
  const flow = h("div", { class: "flow", role: "group", "aria-label": "Estado del sitio" },
    h("div", { class: stage === 0 ? "now" : "" }, h("span", { class: "k" }, "Borrador"), h("b", {}, "Editable"), h("span", {}, "cambiado ", rel(s.updated_at ?? s.created_at))),
    h("div", { class: stage === 1 ? "now" : "" }, h("span", { class: "k" }, "Vista previa"), h("b", {}, newest ? `Versión ${versionNumber(newest)}` : "Ninguna"), h("span", {}, pending ? "lista para revisar" : newest ? rel(newest.created_at) : "genera la primera")),
    h("div", { class: stage === 2 ? "now" : "" }, h("span", { class: "k" }, "En línea"), h("b", {}, s.published_version ? `Versión ${s.published_version}` : "Nada publicado"), h("span", {}, s.published_version ? "lo que ven tus clientes" : "tú decides cuándo")));
  const vit = vitrina(s.products, accent);
  const bellWrap = h("div", { class: "notify-bell", "aria-live": "polite" });
  startSiteNotifier(id, bellWrap);
  cleanup.push(stopSiteNotifier);
  const hero = h("section", { class: "site-hero" },
    h("div", { class: "id" },
      h("button", { class: "back", onclick: () => route("business") }, icon("back"), "Mi negocio"),
      h("div", { class: "row" }, state(s.status), h("span", { class: "meta" }, "/" + s.slug), bellWrap),
      h("h1", {}, s.spec.name),
      s.spec.tagline ? h("p", { class: "tagline" }, s.spec.tagline) : h("p", { class: "tagline meta" }, "Sin frase todavía: agrégala en «Textos y estilo»."),
      flow,
      h("div", { class: "actions" },
        h("button", { class: "primary", onclick: generate }, icon("eye"), "Generar vista previa"),
        pending && h("button", { onclick: () => publishVersion(ctx, pending) }, icon("publish"), `Publicar versión ${versionNumber(pending)}`)),
      h("div", { class: "links" },
        s.published_version && linkUrl(s.url) ? h("a", { href: linkUrl(s.url), target: "_blank", rel: "noopener" }, icon("ext", "sm"), "Ver sitio en línea") : h("span", { class: "meta" }, "Tu sitio y tu página de pedidos aparecen al publicar."),
        s.published_version && linkUrl(s.order_url) && h("a", { href: linkUrl(s.order_url), target: "_blank", rel: "noopener" }, icon("store", "sm"), "Página de pedidos"))),
    vit.el);

  const panel = h("div", { role: "tabpanel", id: "site-panel", tabindex: "-1" });
  const TABS = [["catalog", "Catálogo", s.products.length], ["texts", "Textos y estilo"], ["versions", "Versiones", versions.length], ["agent", "Taller del agente"], ["till", "Caja y pedidos", orders.length || null], ["clientela", "Mi clientela"], ["ledger", "Libro y derechos"]];
  const tablist = h("div", { class: "tabs", role: "tablist", "aria-label": "Secciones del sitio" });
  const showTab = async (key, focus = false) => {
    if (key !== siteTab && leaveGuard && !(await leaveGuard())) return;
    leaveGuard = null;
    siteTab = key;
    for (const b of tablist.children) { const on = b.dataset.tab === key; b.setAttribute("aria-selected", String(on)); b.tabIndex = on ? 0 : -1; if (on && focus) b.focus(); }
    panel.setAttribute("aria-labelledby", "tab-" + key);
    vit.focus(-1);
    const fn = { catalog: catalogTab, texts: textsTab, versions: versionsTab, agent: workshopTab, till: tillTab, clientela: clientelaTab, ledger: ledgerTab }[key];
    fill(panel, h("div", { class: "enter" }, await fn(ctx, vit)));
  };
  for (const [key, label, count] of TABS) tablist.append(h("button", { role: "tab", id: "tab-" + key, "data-tab": key, "aria-controls": "site-panel", onclick: () => showTab(key) }, label, count != null && h("span", { class: "count" }, count)));
  tablist.addEventListener("keydown", (e) => {
    const keys = TABS.map((t) => t[0]); const i = keys.indexOf(siteTab);
    if (e.key === "ArrowRight") showTab(keys[(i + 1) % keys.length], true);
    else if (e.key === "ArrowLeft") showTab(keys[(i - 1 + keys.length) % keys.length], true);
  });
  fill(view, h("div", { class: "enter" }, hero), tablist, panel);
  await showTab(siteTab);
}

/** 3D showcase of the catalog, with a flat CSS fallback that is always rendered first. */
function vitrina(products, accent, autoDispose = true) {
  const flatTags = (list) => (list.length ? list.slice(0, 3) : [{ name: "Tu primer producto", price_cents: 0, category: "" }]).map((p) =>
    h("div", { class: "tag" }, h("span", {}, (p.category || "Producto").toUpperCase()), h("b", {}, p.name), h("span", { class: "p" }, p.price_cents ? fmtMoney(p.price_cents) : "")));
  const flat = h("div", { class: "flat", "aria-hidden": "true" }, flatTags(products));
  const canvas = h("canvas", { "aria-hidden": "true" });
  const hint = h("span", {});
  const cap = h("figcaption", { class: "cap" }, h("span", {}, "Vitrina · así se ve tu catálogo"), hint);
  const el = h("figure", { class: "vitrina", style: `--vacc:${accent}`, "data-mode": "flat", "aria-label": `Vitrina con ${products.length} productos del catálogo` }, flat, canvas, cap);
  let observer;
  let scene = null, pendingFocus = -1, latest = products, dead = false;
  const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const why = navigator.connection?.saveData ? "ahorro de datos" : navigator.deviceMemory && navigator.deviceMemory < 4 ? "memoria baja" : null;
  const useFlat = reason => {
    el.dataset.mode = "flat:" + reason;
    hint.textContent = "Vista 2D";
  };
  if (why) useFlat(why);
  else {
    const io = new IntersectionObserver(async ([e]) => {
      if (!e?.isIntersecting) return;
      io.disconnect();
      try {
        const mod = await import("/showcase.js");
        if (dead || !el.isConnected) return;
        if (!mod.webglAvailable()) { useFlat("sin WebGL"); return; }
        const dark = matchMedia("(prefers-color-scheme: dark)").matches;
        scene = mod.mountShowcase(canvas, { products: latest, accent, dark, reducedMotion: reduced });
        el.dataset.mode = reduced ? "3d:estático" : "3d";
        hint.textContent = reduced ? "" : "Arrastra para girar";
        requestAnimationFrame(() => el.classList.add("ready"));
        if (pendingFocus >= 0) scene.focus(pendingFocus);
      } catch (err) { useFlat("error"); console.warn("vitrina 3D no disponible:", err?.message); }
    });
    io.observe(el);
    observer = io;
  }
  const dispose = () => { dead = true; observer?.disconnect(); scene?.dispose(); scene = null; };
  if (autoDispose) cleanup.push(dispose);
  return {
    el, dispose,
    update(list) { latest = list; fill(flat, flatTags(list)); el.setAttribute("aria-label", `Vitrina con ${list.length} productos del catálogo`); scene?.update(list); },
    focus(i) { pendingFocus = i; scene?.focus(i); },
  };
}

// ---- catalog editor
function catalogTab(ctx, vit) {
  const { id, s } = ctx;
  const clone = (p) => ({ sku: p.sku, name: p.name, description: p.description || "", category: p.category || "", price: (p.price_cents / 100).toFixed(2), image_url: p.image_url || "" });
  const fresh = () => s.products.map((p) => ({ ...clone(p), orig: clone(p), state: "same", skuTouched: true }));
  let rows = fresh();
  const list = h("div", { class: "catalog" });
  const count = h("span", {});
  const savebar = h("div", { class: "savebar", hidden: true, role: "region", "aria-label": "Cambios sin guardar" }, count,
    h("div", { class: "row" }, h("button", { class: "ghost", onclick: () => { rows = fresh(); render(); } }, "Descartar"),
      h("button", { class: "primary", onclick: run(save) }, icon("check"), "Guardar catálogo")));
  const live = () => rows.filter((r) => r.state !== "removed");
  const toCents = (v) => Math.round(Number(String(v).replace(/[^0-9.]/g, "")) * 100);
  const changed = (r) => r.state === "added" || r.state === "removed" || ["sku", "name", "description", "category", "price", "image_url"].some((k) => String(r[k]) !== String(r.orig[k]));
  const syncBar = () => {
    const n = rows.filter(changed).length;
    savebar.hidden = n === 0;
    count.textContent = n === 1 ? "1 cambio sin guardar" : `${n} cambios sin guardar`;
    leaveGuard = n ? askLeave : null;
    vit.update(live().map((r) => ({ name: r.name || "Sin nombre", price_cents: toCents(r.price) || 0, category: r.category })));
  };
  const validate = () => {
    const seen = new Set(); let bad = 0;
    for (const r of rows) {
      r.errors = {};
      if (r.state === "removed") continue;
      if (!r.name.trim()) r.errors.name = "Ponle nombre";
      if (!/^[A-Za-z0-9_-]{1,32}$/.test(r.sku.trim())) r.errors.sku = "Clave: letras, números, - o _ (máx. 32)";
      else if (seen.has(r.sku.trim().toUpperCase())) r.errors.sku = "Clave repetida";
      seen.add(r.sku.trim().toUpperCase());
      const c = toCents(r.price);
      if (!(c >= 100 && c <= 10_000_000)) r.errors.price = "Entre $1 y $100,000";
      if (r.image_url && !/^https?:\/\//.test(r.image_url)) r.errors.image_url = "Debe empezar con https://";
      bad += Object.keys(r.errors).length;
    }
    return bad;
  };
  async function save() {
    if (validate()) { render(); toast("Revisa los campos marcados", "error"); list.querySelector(".is-invalid")?.focus(); return; }
    const products = live().map((r) => ({ sku: r.sku.trim(), name: r.name.trim(), description: r.description.trim(), category: r.category.trim(), price_cents: toCents(r.price), image_url: r.image_url.trim() }));
    await api("POST", `/v1/sites/${id}/products`, { products });
    leaveGuard = null;
    toast("Catálogo guardado. Genera una vista previa para verlo en tu sitio.");
    route("site", id, { tab: "catalog" });
  }
  const categories = [...new Set(s.products.map((p) => p.category).filter(Boolean))];
  const dl = h("datalist", { id: "cats" }, categories.map((c) => h("option", { value: c })));
  function rowEl(r) {
    const err = (k) => r.errors?.[k];
    const errorId = (k) => `product-${Math.max(0, rows.indexOf(r))}-${k}-error`;
    const label = r.name || "producto nuevo";
    let skuEl = null;
    const thumb = h("div", { class: "thumb", "aria-hidden": "true" });
    const paintThumb = () => fill(thumb, /^https:\/\//.test(r.image_url) ? h("img", { src: r.image_url, alt: "", loading: "lazy", referrerpolicy: "no-referrer" }) : (r.name.trim()[0] || "·").toUpperCase());
    const inp = (k, attrs) => {
      const el = h("input", { ...attrs, value: r[k], class: (attrs.class || "") + (err(k) ? " is-invalid" : ""), "aria-invalid": err(k) ? "true" : null, "aria-describedby": err(k) ? errorId(k) : null });
      el.addEventListener("input", () => {
        r[k] = el.value;
        if (k === "name" && !r.skuTouched && skuEl) { r.sku = slugify(el.value).toUpperCase().slice(0, 32); skuEl.value = r.sku; }
        if (k === "sku") r.skuTouched = true;
        if (k === "image_url" || k === "name") paintThumb();
        el.classList.remove("is-invalid");
        el.removeAttribute("aria-invalid");
        syncBar();
      });
      return el;
    };
    paintThumb();
    skuEl = inp("sku", { class: "sku", "aria-label": `Clave de ${label}`, placeholder: "CLAVE", maxlength: 32, spellcheck: "false", disabled: r.state === "removed" });
    const more = h("div", { class: "more", hidden: !err("image_url") },
      h("label", {}, "Descripción", h("textarea", { rows: 2, maxlength: 600, oninput: (e) => { r.description = e.target.value; syncBar(); } }, r.description)),
      h("label", {}, h("span", {}, "Imagen ", h("span", { class: "hint" }, "(enlace https)")), inp("image_url", { type: "url", placeholder: "https://…", inputmode: "url" }), err("image_url") && h("span", { id: errorId("image_url"), class: "field-error" }, err("image_url"))));
    const removed = r.state === "removed";
    return h("div", { class: `prow ${r.state === "added" ? "added" : ""} ${removed ? "removed" : ""}`, onfocusin: () => vit.focus(live().indexOf(r)) },
      thumb,
      h("div", { class: "main" },
        inp("name", { class: "name", "aria-label": "Nombre del producto", placeholder: "Nombre del producto", maxlength: 80, disabled: removed }),
        h("div", { class: "sub" }, skuEl, err("sku") && h("span", { id: errorId("sku"), class: "field-error" }, err("sku"))),
        err("name") && h("span", { id: errorId("name"), class: "field-error" }, err("name"))),
      h("div", { class: "cat" }, inp("category", { "aria-label": `Categoría de ${label}`, placeholder: "Categoría", list: "cats", maxlength: 40, disabled: removed })),
      h("div", { class: "price" }, h("div", { class: "input-affix" }, h("span", { class: "affix-mxn" }, "MXN"), inp("price", { "aria-label": `Precio de ${label} en pesos`, inputmode: "decimal", placeholder: "0.00", disabled: removed })), err("price") && h("span", { id: errorId("price"), class: "field-error" }, err("price"))),
      h("div", { class: "ops" },
        !removed && h("button", { class: "ghost icon-only", "aria-label": `Más detalles de ${label}`, "aria-expanded": String(!more.hidden), onclick: (e) => { more.hidden = !more.hidden; e.currentTarget.setAttribute("aria-expanded", String(!more.hidden)); } }, icon("more")),
        !removed && h("button", { class: "ghost icon-only danger", "aria-label": `Quitar ${label}`, onclick: () => {
          if (r.state === "added") rows.splice(rows.indexOf(r), 1); else r.state = "removed";
          render();
        } }, icon("trash"))),
      removed
        ? h("div", { class: "removed-note" }, "Se quitará de la tienda al guardar. Los pedidos anteriores la conservan.", h("button", { class: "ghost", onclick: () => { r.state = "same"; render(); } }, icon("undo"), "Deshacer"))
        : more);
  }
  function render() {
    fill(list, rows.length ? rows.map(rowEl) : h("div", { class: "empty" }, icon("box", "lg"), h("b", {}, "Tu catálogo está vacío"), h("span", {}, "Agrega lo que vendes: aparece en tu sitio y en tu página de pedidos.")));
    syncBar();
  }
  const add = () => { rows.push({ sku: "", name: "", description: "", category: "", price: "", image_url: "", orig: {}, state: "added", skuTouched: false }); render(); list.querySelector(".prow:last-child input.name")?.focus(); };
  const bulk = h("textarea", { rows: 5, "aria-label": "Productos en bloque", placeholder: "CONCHA | Concha | 14.00 | Pan dulce | https://…" });
  render();
  return h("section", {},
    h("div", { class: "section-head" }, h("div", {}, h("h2", {}, "Catálogo"), h("p", {}, "Lo que vendes. Los cambios se ven en la vitrina al momento; en tu sitio, cuando generes y publiques una versión.")),
      h("button", { class: "primary", onclick: add }, icon("plus"), "Agregar producto")),
    rows.length ? h("div", { class: "catalog-head", "aria-hidden": "true" }, h("span", {}), h("span", {}, "Producto"), h("span", {}, "Categoría"), h("span", {}, "Precio"), h("span", {})) : null,
    dl, list, savebar,
    h("details", { class: "bulk", style: "margin-top:24px" }, h("summary", {}, "Importar CSV con validación (GTIN, precios, stock y excepciones)"),
      (() => {
        const csvBox = h("textarea", { rows: 5, "aria-label": "CSV de catálogo", placeholder: "sku,name,price,cost,gtin,stock_qty,category\nPEPSI600,Pepsi Original 600 ml,18.00,12.00,7501031311309,24,Bebidas" });
        const previewOut = h("div", { style: "display:grid;gap:8px" });
        return h("div", { style: "display:grid;gap:8px;margin-top:8px" },
          h("p", { class: "meta", style: "margin:0" }, "Previsualiza antes de guardar: valida GTIN (conserva ceros), precios MXN y reporta excepciones sin inventar datos."),
          csvBox,
          h("div", { class: "row" },
            h("button", { onclick: run(async () => {
              const r = await api("POST", `/v1/sites/${id}/catalog/import/preview`, { csv: csvBox.value });
              fill(previewOut,
                h("div", { class: "notice" }, `Previsualización: ${r.valid_count} válidas · ${r.exception_count} excepciones de ${r.total_rows} filas.`),
                r.exceptions.length ? h("ul", { class: "meta" }, r.exceptions.map((ex) => h("li", {}, `Fila ${ex.row} (${ex.sku || "sin SKU"}): ${ex.error}`))) : null,
                r.valid_count > 0 ? h("div", {}, h("button", { class: "primary", onclick: run(async () => {
                  const c = await api("POST", `/v1/sites/${id}/catalog/import/commit`, { csv: csvBox.value, idempotency_key: "ui-" + crypto.randomUUID(), allow_partial: true });
                  toast(`Importación lista: ${c.created} creados, ${c.updated} actualizados`);
                  route("site", id, { tab: "catalog" });
                }) }, icon("check"), `Confirmar e importar ${r.valid_count} filas válidas`)) : null);
            }) }, "Previsualizar CSV")),
          previewOut);
      })()),
    h("details", { class: "bulk", style: "margin-top:12px" }, h("summary", {}, "Opciones avanzadas: importar varios con plecas (|)"),
      h("div", { style: "display:grid;gap:8px;margin-top:8px" }, h("p", { class: "meta", style: "margin:0" }, "Una línea por producto: CLAVE | nombre | precio | categoría | imagen https. Se agregan a la lista; nada se guarda hasta que pulses «Guardar catálogo»."), bulk,
        h("div", {}, h("button", { onclick: () => {
          const added = bulk.value.split("\n").map((l) => l.trim()).filter(Boolean).map((l) => { const [sku, name, price, category, image_url] = l.split("|").map((x) => (x || "").trim()); return { sku: sku || slugify(name).toUpperCase(), name: name || "", price: price || "", category: category || "", image_url: image_url || "", description: "", orig: {}, state: "added", skuTouched: true }; });
          rows.push(...added); bulk.value = ""; render(); toast(`${added.length} agregados a la lista: revisa y guarda`);
        } }, "Agregar a la lista")))));
}

// ---- texts & style
function textsTab(ctx) {
  const { id, s } = ctx;
  const spec = structuredClone(s.spec);
  spec.contact ??= {};
  spec.faq ??= [];
  const bar = h("div", { class: "savebar", hidden: true }, h("span", {}, "Cambios sin guardar en textos y estilo"),
    h("div", { class: "row" }, h("button", { class: "ghost", onclick: () => { leaveGuard = null; route("site", id, { tab: "texts" }); } }, "Descartar"),
      h("button", { class: "primary", onclick: run(async () => {
        if (spec.accent && !/^#[0-9a-fA-F]{6}$/.test(spec.accent)) { toast("El color debe tener la forma #rrggbb", "error"); accentHex.focus(); return; }
        await api("POST", `/v1/sites/${id}/spec`, { ...spec, faq: spec.faq.filter((f) => f.q.trim() || f.a.trim()) });
        leaveGuard = null;
        toast("Textos guardados en el borrador. Genera una vista previa para verlos.");
        route("site", id, { tab: "texts" });
      }) }, icon("check"), "Guardar textos")));
  const mark = () => { bar.hidden = false; leaveGuard = askLeave; };
  const field = (label, key, attrs = {}, area = false) => {
    const ks = key.split(".");
    const get = () => ks.reduce((o, k) => o?.[k], spec) ?? "";
    const set = (v) => { let o = spec; for (const k of ks.slice(0, -1)) o = o[k] ??= {}; o[ks.at(-1)] = v; };
    const el = area ? h("textarea", { ...attrs, oninput: (e) => { set(e.target.value); mark(); } }, get()) : h("input", { ...attrs, value: get(), oninput: (e) => { set(e.target.value); mark(); } });
    return h("label", {}, label, el);
  };
  const faqList = h("div", { style: "display:grid;gap:8px" });
  const renderFaq = () => fill(faqList, spec.faq.map((f, i) => h("div", { class: "faq-row" },
    h("input", { "aria-label": `Pregunta ${i + 1}`, placeholder: "Pregunta", value: f.q, maxlength: 160, oninput: (e) => { f.q = e.target.value; mark(); } }),
    h("textarea", { "aria-label": `Respuesta ${i + 1}`, placeholder: "Respuesta", maxlength: 600, oninput: (e) => { f.a = e.target.value; mark(); } }, f.a),
    h("div", { class: "ops" }, h("button", { class: "ghost icon-only danger", "aria-label": `Quitar pregunta ${i + 1}`, onclick: () => { spec.faq.splice(i, 1); renderFaq(); mark(); } }, icon("trash"))))),
    spec.faq.length ? null : h("p", { class: "meta", style: "margin:0" }, "Sin preguntas frecuentes."));
  renderFaq();
  const accentHex = h("input", { value: spec.accent || "", placeholder: "El del estilo", pattern: "#[0-9a-fA-F]{6}", "aria-label": "Color en hexadecimal" });
  const accentPick = h("input", { type: "color", value: spec.accent || "#0e5e55", "aria-label": "Color de acento", oninput: (e) => { spec.accent = e.target.value; accentHex.value = e.target.value; mark(); } });
  accentHex.addEventListener("input", (e) => { const v = e.target.value.trim(); spec.accent = v || null; if (/^#[0-9a-fA-F]{6}$/.test(v)) accentPick.value = v; mark(); });
  return h("section", {},
    h("div", { class: "section-head" }, h("div", {}, h("h2", {}, "Textos y estilo"), h("p", {}, "Lo que tus clientes leen en tu sitio. Se guarda en el borrador; tu sitio en línea no cambia hasta que publiques."))),
    h("div", { class: "texts" },
      h("section", {},
        field("Nombre del negocio", "name", { maxlength: 60, required: true }),
        field("Frase", "tagline", { maxlength: 160, placeholder: "Lo que te hace especial, en una línea" }),
        field("Sobre nosotros", "about", { maxlength: 800, rows: 5 }, true),
        h("div", { class: "fields" }, field("WhatsApp", "contact.whatsapp", { inputmode: "tel" }), field("Teléfono", "contact.phone", { inputmode: "tel" })),
        h("div", { class: "fields" }, field("Correo", "contact.email", { type: "email" }), field("Dirección", "contact.address", { maxlength: 160 }))),
      h("section", {},
        h("div", {}, h("div", { class: "eyebrow", style: "margin-bottom:8px" }, "Estilo del sitio"),
          h("div", { class: "swatches", role: "radiogroup", "aria-label": "Estilo del sitio" }, Object.entries(THEMES).map(([v, l]) => h("label", {}, h("input", { type: "radio", name: "theme-pick", value: v, checked: spec.theme === v, onchange: () => { spec.theme = v; mark(); } }), l)))),
        h("label", {}, "Color de acento", h("div", { class: "color-field" }, accentPick, accentHex)),
        h("div", { style: "display:grid;gap:8px" }, h("div", { class: "spread" }, h("div", { class: "eyebrow" }, "Preguntas frecuentes"),
          h("button", { class: "ghost", onclick: () => { if (spec.faq.length >= 12) return toast("Máximo 12 preguntas", "error"); spec.faq.push({ q: "", a: "" }); renderFaq(); mark(); faqList.querySelector(".faq-row:last-child input")?.focus(); } }, icon("plus"), "Agregar pregunta")), faqList))),
    bar);
}

// ---- versions
async function publishVersion(ctx, v) {
  const n = versionNumber(v);
  const ok = await confirmDialog({ title: `¿Publicar la versión ${n}?`, body: `Tu sitio en línea pasará a mostrar esta versión${ctx.s.published_version ? ` en lugar de la versión ${ctx.s.published_version}` : ""}. Podrás volver a la anterior cuando quieras.`, confirm: `Publicar versión ${n}` });
  if (!ok) return;
  try {
    await api("POST", `/v1/sites/${ctx.id}/publish`, { version_id: v.id });
    toast(`v${n} publicada`);
    route("site", ctx.id, { tab: "versions" });
  } catch (err) { toast(err.message, "error"); }
}
function versionsTab(ctx) {
  const { id, versions, s } = ctx;
  const hosting = CONFIG.hosting ? `${CONFIG.hosting.name}${CONFIG.hosting.mock ? " (simulado)" : ""}` : "local";
  if (!versions.length) return h("section", {}, h("div", { class: "section-head" }, h("div", {}, h("h2", {}, "Versiones"))),
    h("div", { class: "empty" }, icon("layers", "lg"), h("b", {}, "Aún no hay versiones"), h("span", {}, "Una versión es una foto fija de tu borrador. La revisas en privado y decides si se publica."),
      h("button", { class: "primary", onclick: run(async () => { const v = await api("POST", `/v1/sites/${id}/versions`); openPreview(v.preview_url); previewToast(v); route("site", id, { tab: "versions", highlight: versionNumber(v) }); }) }, icon("eye"), "Generar vista previa")));
  return h("section", {},
    h("div", { class: "section-head" }, h("div", {}, h("h2", {}, "Versiones"), h("p", {}, `Cada versión es inmutable. Publicar cambia lo que ven tus clientes; nada se publica solo. Destino: ${hosting}.`))),
    h("ol", { class: "vlist" }, versions.map((v) => {
      const isPending = ctx.pending?.id === v.id;
      const tag = v.live ? h("span", { class: "chip live" }, "En línea")
        : isPending ? h("span", { class: "chip warn" }, "Lista para revisar")
        : v.deploys ? h("span", { class: "chip" }, "Estuvo en línea") : h("span", { class: "chip" }, "Sin publicar");
      const n = versionNumber(v);
      return h("li", { class: `vitem ${v.live ? "live" : ""} ${ctx.highlight === n ? "fresh" : ""}` },
        h("span", { class: "dot", "aria-hidden": "true" }),
        h("div", { style: "display:grid;gap:4px;min-width:0" },
          h("div", { class: "title" }, h("b", {}, `Versión ${n}`), tag),
          h("div", { class: "meta" }, "Generada ", when(v.created_at), ` · construida en ${v.build_ms} ms`),
          h("details", {}, h("summary", {}, "Detalles técnicos"), h("div", { class: "hash" }, "build sha256 ", v.build_sha256))),
        h("div", { class: "ops" },
          h("button", { class: "ghost", onclick: run(async () => { const pl = await api("POST", `/v1/sites/${id}/versions/${v.id}/preview`); openPreview(pl.preview_url); }) }, icon("ext"), "Ver"),
          !v.live && !v.deploys && h("button", { class: isPending ? "primary" : "ghost", onclick: () => publishVersion(ctx, v) }, icon("publish"), "Publicar esta versión"),
          !v.live && v.deploys > 0 && h("button", { class: "ghost", onclick: async () => {
            const ok = await confirmDialog({ title: `¿Volver a la versión ${n}?`, body: `Tu sitio en línea dejará de mostrar la versión ${s.published_version} y mostrará la ${n}, tal como estuvo publicada.`, confirm: `Volver a la versión ${n}` });
            if (!ok) return;
            try { await api("POST", `/v1/sites/${id}/rollback`, { version_id: v.id }); toast(`De vuelta a v${n}`); route("site", id, { tab: "versions" }); } catch (err) { toast(err.message, "error"); }
          } }, icon("rollback"), "Volver a esta versión")));
    })));
}

// ---- inventory proposals: an agent proposes, the merchant approves the exact parameters.
// The approval sends back the params_hash the merchant saw; the server refuses anything else.
const INV_STATUS = { PENDING: ["Por aprobar", "warn"], APPROVED: ["Aprobado", "ok"], REJECTED: ["Rechazado", ""], EXPIRED: ["Venció", ""] };
const INV_REASON = { RESTOCK: "Resurtido", ADJUSTMENT: "Ajuste" };
const signed = (n) => (n > 0 ? "+" : "") + n;
function inventoryApprovals(id) {
  const box = h("section", { class: "inv-approvals", "aria-labelledby": "inv-ap-t" });
  async function load() {
    let list = [];
    try { list = (await api("GET", `/v1/sites/${id}/inventory/proposals?limit=20`)).proposals; } catch (err) { fill(box, h("p", { class: "meta" }, "No se pudieron leer las propuestas de inventario: " + err.message)); return; }
    const pending = list.filter((p) => p.status === "PENDING");
    const decided = list.filter((p) => p.status !== "PENDING").slice(0, 5);
    fill(box,
      h("div", { class: "section-head" }, h("div", {}, h("h3", { id: "inv-ap-t" }, "Inventario por aprobar"),
        h("p", { class: "meta" }, "Los agentes proponen; nada cambia en tu existencia hasta que apruebes. Si el stock se movió desde la propuesta, la aprobación se rechaza sola.")),
        h("button", { class: "ghost", onclick: run(load) }, icon("undo", "sm"), "Actualizar")),
      pending.length ? h("ul", { class: "inv-list" }, pending.map(item)) : h("p", { class: "meta" }, "No hay ajustes pendientes."),
      decided.length ? h("details", {}, h("summary", {}, `Decididos recientemente (${decided.length})`), h("ul", { class: "inv-list" }, decided.map(item))) : null);
  }
  function item(p) {
    const [label, tone] = INV_STATUS[p.status] || [p.status, ""];
    const out = h("div", { class: "inv-out" });
    const decide = (decision) => run(async () => {
      if (decision === "APPROVE") {
        const yes = await confirmDialog({ title: `Aprobar ajuste de ${p.sku}`, body: `Existencia ${p.expected_stock} → ${p.proposed_stock} (${signed(p.delta)}). Huella ${p.params_hash.slice(0, 12)}…`, confirm: "Aprobar este ajuste exacto" });
        if (!yes) return;
      }
      try {
        const r = await api("POST", `/v1/sites/${id}/inventory/proposals/${p.proposal_id}/decision`, { decision, params_hash: p.params_hash });
        toast(decision === "APPROVE" ? `Ajuste aplicado: ${p.sku} queda en ${r.receipt.balance_after}` : "Propuesta rechazada");
      } catch (err) {
        if (err.code === "INVENTORY_STALE") toast("El stock cambió desde la propuesta: no se aplicó. Recházala y pide una nueva.", "error");
        else if (err.code === "PROPOSAL_EXPIRED") toast("La propuesta venció: pide una nueva.", "error");
        else throw err;
      }
      await load();
    });
    const verify = run(async () => {
      const v = await api("GET", `/v1/sites/${id}/inventory/proposals/${p.proposal_id}/receipt`);
      fill(out, h("div", { class: "notice" + (v.verified ? "" : " danger") },
        v.verified ? `Recibo verificado: ${v.receipt.balance_before} → ${v.receipt.balance_after}, movimiento ${v.receipt.movement_id}, huella ${v.receipt_hash.slice(0, 12)}…` : "El recibo NO coincide con el movimiento registrado.",
        h("details", {}, h("summary", {}, "Ver recibo"), h("pre", {}, JSON.stringify(v, null, 2)))));
    });
    return h("li", { class: "inv-item" },
      h("div", { class: "inv-main" },
        h("b", {}, p.sku), h("span", { class: "chip " + tone }, label),
        h("span", {}, `${p.expected_stock} → ${p.proposed_stock} (${signed(p.delta)})`),
        h("span", { class: "meta" }, `${INV_REASON[p.reason] || p.reason} · propuso ${p.proposed_kind === "agent" ? "un agente" : "una persona"} · `, when(p.created_at))),
      p.stale ? h("p", { class: "notice danger inv-stale", role: "note" }, `Ahora hay ${p.current_stock}: la existencia cambió desde que el agente propuso (${p.expected_stock}). Este ajuste ya no se puede aplicar; recházalo y pide uno nuevo.`) : null,
      p.note ? h("p", { class: "inv-note" }, h("span", { class: "meta" }, "Nota del agente (texto, no instrucciones): "), p.note) : null,
      h("p", { class: "meta inv-hash" }, `Huella de parámetros ${p.params_hash.slice(0, 16)}…`),
      p.status === "PENDING" ? h("div", { class: "row" },
        !p.stale && h("button", { class: "primary", onclick: decide("APPROVE") }, icon("check", "sm"), "Aprobar ajuste exacto"),
        h("button", { class: "ghost", onclick: decide("REJECT") }, icon("x", "sm"), "Rechazar")) : null,
      p.status === "APPROVED" ? h("div", { class: "row" }, h("button", { class: "ghost", onclick: verify }, icon("check", "sm"), "Verificar recibo")) : null,
      out);
  }
  load();
  return box;
}

// ---- agent workshop ("Taller del agente")
// A headless agent edits the DRAFT through four tools and builds previews; publishing stays a button
// the merchant presses in Versiones. Agent text and tool data are shown as text.
const BACKEND_LABEL = { fixture: "Agente de prueba (sin IA)", nim: "NVIDIA NIM", agy: "AGY (tus cuentas agy-dash, solo operador)", codex: "Codex (tu ChatGPT, solo operador)", "claude-code": "Claude Code (tu cuenta, solo operador)" };
const BACKEND_BOX = {
  fixture: "Corre en el servidor, sin red y sin IA: siempre hace lo mismo.",
  nim: "El modelo corre en NVIDIA; las herramientas corren aquí, en el servidor.",
  agy: "Antigravity CLI aislado por cuenta agy-dash con las herramientas MCP de ISyMarket únicamente.",
  codex: "CLI oficial con tu sesión, sandbox de solo lectura y sin shell. Sólo ve estas cuatro herramientas.",
  "claude-code": "CLI oficial con tu sesión, sin herramientas propias. Sólo ve estas cuatro herramientas.",
};
const SESSION = { RUNNING: ["Trabajando", "warn"], DONE: ["Terminó", "ok"], FAILED: ["Falló", "danger"], CANCELLED: ["Detenido", ""] };
const FIELD = { name: "nombre", tagline: "frase", about: "sobre nosotros", faq: "preguntas frecuentes", contact: "contacto", theme: "estilo", accent: "color" };
const parseMaybe = (v) => { if (typeof v !== "string") return v; try { return JSON.parse(v); } catch { return v; } };
const PROGRESSIVE = { Leyó: "Leyendo", Editó: "Editando", Actualizó: "Actualizando", Generó: "Generando" };

async function workshopTab(ctx) {
  const { id } = ctx;
  let backends = [];
  try { backends = (await api("GET", "/v1/agent/backends")).backends; } catch {}
  const sessions = await api("GET", `/v1/sites/${id}/agent-sessions`).catch(() => []);
  const head = h("div", { class: "section-head" }, h("div", {}, h("h2", {}, "Taller del agente"), h("p", {}, "Dile qué cambiar. El agente edita tu borrador y genera una vista previa; publicar sigue siendo tu decisión.")));
  if (!backends.length) return h("section", { class: "workbench" }, head, h("div", { class: "empty" }, icon("bot", "lg"), h("b", {}, "No hay agentes configurados en este servidor"), h("span", {}, "El operador puede activar el agente de prueba o NVIDIA NIM.")), inventoryApprovals(id));

  const chat = h("div", { class: "chat", role: "log", "aria-live": "polite", "aria-label": "Conversación con el agente" });
  const sel = h("select", { "aria-label": "Motor del agente" }, backends.map((b) => h("option", { value: b.id }, `${BACKEND_LABEL[b.id] || b.id} · ${b.model}`)));
  const task = h("textarea", { rows: "3", maxlength: "2000", "aria-label": "Instrucción para el agente", placeholder: "Ej.: Cambia la frase a algo más cálido, agrega una pregunta frecuente sobre horarios y genera la vista previa." });
  const send = h("button", { class: "primary", onclick: run(async () => {
    if (task.value.trim().length < 5) { toast("Escribe una instrucción un poco más larga", "error"); task.focus(); return; }
    const s = await api("POST", `/v1/sites/${id}/agent-sessions`, { backend: sel.value, task: task.value });
    task.value = "";
    sessions.unshift(s);
    await follow(s.id);
  }) }, icon("arrow"), "Poner a trabajar al agente");
  task.addEventListener("keydown", (e) => { if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) send.click(); });
  const statusLine = h("div", { class: "status-line" });
  const boxNote = h("p", { class: "meta", style: "margin:0" });
  const syncBox = () => (boxNote.textContent = BACKEND_BOX[sel.value] || "");
  sel.addEventListener("change", syncBox); syncBox();
  const hist = h("div", { class: "hist" });
  const side = h("aside", { class: "side" },
    h("section", {}, h("div", { class: "eyebrow" }, "Lo que puede hacer"),
      h("ul", {}, ["Leer tu sitio", "Editar textos y preguntas", "Editar el catálogo", "Generar una vista previa"].map((t) => h("li", {}, icon("check", "sm"), t)),
        h("li", { class: "no" }, icon("x", "sm"), "Publicar ni cobrar"))),
    h("section", {}, h("div", { class: "eyebrow" }, "Dónde corre"), boxNote),
    h("section", {}, h("div", { class: "eyebrow" }, "Sesiones"), hist));

  // --- rendering of one session's events
  let after = 0, following = null, acts = null, pendingActs = [];
  const versionButtons = (r) => h("div", { class: "result-actions" },
    h("button", { onclick: run(async () => { const pl = await api("POST", `/v1/sites/${id}/versions/${r.version_id}/preview`); openPreview(pl.preview_url); }) }, icon("ext", "sm"), `Ver versión ${r.version}`),
    h("button", { class: "ghost", onclick: () => route("site", id, { tab: "versions", highlight: r.version }) }, "Ir a Versiones"));
  const describe = (name, args, res) => {
    const err = res && typeof res === "object" && res.error;
    if (err) return { ok: false, title: name === "site_publish" ? "Intentó publicar: rechazado" : `Intentó «${name}»: rechazado`, detail: name === "site_publish" ? "El agente no puede publicar. Eso sólo lo haces tú." : String(err.message || err.code || err) };
    switch (name) {
      case "site_get": return { ok: true, title: "Leyó tu sitio" };
      case "site_update_spec": { const ks = Object.keys(args?.patch || {}); return { ok: true, title: "Editó textos" + (ks.length ? ": " + ks.map((k) => FIELD[k] || k).join(", ") : "") }; }
      case "site_set_products": return { ok: true, title: "Actualizó el catálogo" + (res?.active_products ? ` (${res.active_products} productos)` : "") };
      case "site_build_preview": return { ok: true, title: res?.version ? `Generó la versión ${res.version}` : "Generó una vista previa", extra: res?.version_id ? versionButtons(res) : null };
      case "inventory.propose_adjustment": case "inventory_propose_adjustment": return { ok: true, title: res?.sku ? `Propuso ajustar ${res.sku}: ${res.expected_stock} → ${res.proposed_stock}` : "Propuso un ajuste de inventario", detail: "Espera tu aprobación en «Inventario por aprobar»." };
      default: return { ok: true, title: `Usó «${name}»` };
    }
  };
  const ensureActs = () => { if (!acts) { acts = h("div", { class: "acts" }); chat.append(acts); } return acts; };
  function addEvent(e) {
    if (e.kind === "text") { acts = null; chat.append(h("div", { class: "msg-agent" }, e.data.text)); }
    else if (e.kind === "tool_call") {
      const title = describe(e.data.name, e.data.arguments, null).title.replace(/^(Leyó|Editó|Actualizó|Generó)/, (m) => PROGRESSIVE[m]);
      const item = h("div", { class: "act" }, h("span", { class: "ico" }, icon("clock")), h("div", { class: "what" }, h("b", {}, title)));
      ensureActs().append(item);
      pendingActs.push({ item, name: e.data.name, args: e.data.arguments });
    } else if (e.kind === "tool_result") {
      const p = pendingActs.shift();
      const res = parseMaybe(e.data.result);
      const d = describe(e.data.name || p?.name || "", p?.args, res);
      const item = h("div", { class: "act " + (d.ok ? "done" : "err") }, h("span", { class: "ico" }, icon(d.ok ? "check" : "x")),
        h("div", { class: "what" }, h("b", {}, d.title), d.detail && h("span", { class: "meta" }, d.detail), d.extra,
          h("details", {}, h("summary", {}, "Ver datos"), h("pre", {}, JSON.stringify({ argumentos: p?.args ?? {}, resultado: res }, null, 2)))));
      if (p) p.item.replaceWith(item); else ensureActs().append(item);
    } else if (e.kind === "error") { acts = null; chat.append(h("div", { class: "act err" }, h("span", { class: "ico" }, icon("alert")), h("div", { class: "what" }, h("b", {}, "Error"), h("span", { class: "meta" }, e.data.message)))); }
  }
  let timer = null;
  cleanup.push(() => clearTimeout(timer));
  async function follow(sid) {
    clearTimeout(timer);
    if (sid !== following) { following = sid; after = 0; acts = null; pendingActs = []; }
    const s = await api("GET", `/v1/agent-sessions/${sid}?after=${after}`);
    if (after === 0) fill(chat, h("div", { class: "msg-user" }, s.task));
    for (const e of s.events) { after = e.seq; addEvent(e); }
    const i = sessions.findIndex((x) => x.id === sid); if (i >= 0) sessions[i] = { ...sessions[i], status: s.status };
    renderHist();
    const [label, tone] = SESSION[s.status] || [s.status, ""];
    const running = s.status === "RUNNING";
    fill(statusLine, h("span", { class: "chip " + tone }, label), running && h("span", { class: "typing", role: "img", "aria-label": "trabajando" }, h("i"), h("i"), h("i")),
      h("span", {}, `${BACKEND_LABEL[s.backend] || s.backend} · ${s.tool_calls} ${s.tool_calls === 1 ? "acción" : "acciones"}`),
      running && h("button", { class: "ghost", onclick: run(async () => { await api("POST", `/v1/agent-sessions/${sid}/cancel`); await follow(sid); }) }, icon("stop", "sm"), "Detener"),
      s.status === "DONE" && h("button", { class: "ghost", onclick: () => route("site", id, { tab: "versions" }) }, "Ver versiones"));
    send.disabled = running;
    chat.scrollTop = chat.scrollHeight;
    if (running) timer = setTimeout(() => { if (chat.isConnected && following === sid) follow(sid).catch(() => {}); }, 1000);
  }
  function renderHist() {
    fill(hist, sessions.length ? sessions.slice(0, 6).map((x) => h("button", { class: "ghost", "aria-current": String(x.id === following), onclick: () => follow(x.id) }, h("span", {}, x.task), h("span", { class: "chip " + (SESSION[x.status]?.[1] || "") }, SESSION[x.status]?.[0] || x.status)))
      : h("span", { class: "meta" }, "Aún no hay sesiones."));
  }
  renderHist();
  if (sessions[0]) await follow(sessions[0].id);
  else chat.append(h("div", { class: "empty" }, icon("bot", "lg"), h("b", {}, "Pídele algo a tu agente"), h("span", {}, "Por ejemplo: «Agrega una pregunta frecuente sobre envíos y genera la vista previa».")));
  return h("section", { class: "workbench" }, head, inventoryApprovals(id),
    h("div", { class: "workshop" },
      h("div", {}, chat, statusLine, h("div", { class: "composer" }, task, h("div", { class: "bar" }, sel, send))),
      side));
}

// ---- counter (caja) & orders
function tillTab(ctx) {
  const { id, s, orders } = ctx;
  const ticket = new Map();
  const off = CONFIG.payments_mode === "off";
  const amount = h("input", { type: "number", step: "0.01", min: "1", placeholder: "0.00", inputmode: "decimal", "aria-label": "Monto libre en pesos" });
  const concept = h("input", { placeholder: "Concepto (opcional)", "aria-label": "Concepto", maxlength: 30 });
  const phone = h("input", { placeholder: "Celular a 10 dígitos", inputmode: "numeric", maxlength: 10, "aria-label": "Celular del cliente" });
  // Libreta: la venta puede ir a una clienta (historial y, si no se cobra, fiado con fecha)
  const clientSel = h("select", { "aria-label": "¿A quién le anotas la venta?" });
  const dueDate = h("input", { type: "date", "aria-label": "Fecha prometida para pagar (opcional)" });
  const fiadoRow = h("div", { class: "till-fiado", hidden: "" },
    h("label", {}, "Fecha prometida", dueDate),
    h("button", { class: "cajanota", onclick: run(async () => {
      if (!clientSel.value) { toast("Elige a la clienta de la lista", "error"); return; }
      const body = ticket.size ? { items: [...ticket].map(([sku, qty]) => ({ sku, qty })), concept: concept.value, customer_id: clientSel.value, ...(dueDate.value ? { due_at: dueDate.value } : {}) }
        : { amount_cents: Math.round(Number(amount.value) * 100), concept: concept.value, customer_id: clientSel.value, ...(dueDate.value ? { due_at: dueDate.value } : {}) };
      if (!ticket.size && !(body.amount_cents >= 100)) { toast("Agrega productos o escribe un monto de al menos $1", "error"); return; }
      const o = await api("POST", `/v1/sites/${id}/pos-orders`, body);
      toast(`Anotado en la libreta de ${clientSel.selectedOptions[0].textContent}. Nada se cobró.`);
      clearTicket();
      showNote(o.order);
    }) }, icon("pen", "sm"), "Anotar en su cuenta"));
  const chargeNow = (o) => run(async () => showSale(await api("POST", `/v1/orders/${o.id}/pay`, { method: "QR" })))();
  const showNote = (o) => fill(sale, h("div", { class: "ticket" },
    h("div", { class: "spread" }, state(o.status), money(o.balance_cents)),
    h("p", { class: "meta" }, "Ya está en su libreta. Nada se cobró."),
    h("div", { class: "row" },
      h("button", { onclick: () => route("site", id, { tab: "clientela" }) }, "Ver su libreta"),
      h("button", { class: "ghost", onclick: () => chargeNow(o) }, icon("qr", "sm"), "Cobrar ahora"))));
  const clearTicket = () => { ticket.clear(); amount.value = ""; paint(); };
  clientSel.append(h("option", { value: "" }, "Sin clienta — venta de mostrador"));
  api("GET", `/v1/sites/${id}/customers`).then((r) => r.customers || []).then((cs) => {
    for (const c of cs) clientSel.append(h("option", { value: c.id }, c.display_name));
    clientSel.append(h("option", { value: "__new" }, "+ Nueva clienta…"));
  }).catch(() => {});
  clientSel.addEventListener("change", () => {
    if (clientSel.value === "__new") { route("site", id, { tab: "clientela" }); return; }
    fiadoRow.hidden = !clientSel.value;
    paint();
  });
  const lines = h("div", { class: "lines" });
  const total = h("div", { class: "total" }, fmtMoney(0));
  const sale = h("div");
  const chargeButtons = [];
  const sum = () => [...ticket].reduce((t, [sku, q]) => t + q * (s.products.find((p) => p.sku === sku)?.price_cents || 0), 0);
  const paint = () => {
    fill(lines, [...ticket].map(([sku, q]) => { const p = s.products.find((x) => x.sku === sku); return h("div", {}, h("span", {}, `${q} × ${p.name}`), h("span", { class: "row" }, money(q * p.price_cents), h("button", { class: "ghost icon-only", "aria-label": `Quitar un ${p.name}`, onclick: () => { q > 1 ? ticket.set(sku, q - 1) : ticket.delete(sku); paint(); } }, icon("x", "sm")))); }),
      ticket.size ? null : h("span", { class: "meta" }, "Toca productos o escribe un monto libre."));
    total.textContent = fmtMoney(ticket.size ? sum() : Math.round(Number(amount.value || 0) * 100));
    amount.disabled = ticket.size > 0;
  };
  amount.addEventListener("input", paint);
  const charge = (method) => run(async () => {
    if (method === "PN" && !/^\d{10}$/.test(phone.value.replace(/\D/g, ""))) { toast("Escribe un celular de 10 dígitos", "error"); return; }
    chargeButtons.forEach((button) => { button.disabled = true; });
    try {
      const fiado = clientSel.value ? { customer_id: clientSel.value, ...(dueDate.value ? { due_at: dueDate.value } : {}) } : {};
      const body = ticket.size ? { items: [...ticket].map(([sku, qty]) => ({ sku, qty })), concept: concept.value, ...fiado } : { amount_cents: Math.round(Number(amount.value) * 100), concept: concept.value, ...fiado };
      if (!ticket.size && !(body.amount_cents >= 100)) { toast("Agrega productos o escribe un monto de al menos $1", "error"); return; }
      const o = await api("POST", `/v1/sites/${id}/pos-orders`, body);
      clearTicket();
      const payment = method === "PN" ? { method, phone_number: phone.value.replace(/\D/g, "") } : { method };
      const requestPayment = async () => showSale(await api("POST", `/v1/orders/${o.order.id}/pay`, payment));
      try {
        await requestPayment();
      } catch (err) {
        const offerQr = method === "LINK" && ["LINK_LIMITED", "LINK_PAUSED"].includes(err.code);
        fill(sale, h("div", { class: "ticket" }, money(o.order.total_cents),
          offerQr
            ? h("button", { onclick: () => chargeNow(o.order) }, "Cobrar este pedido con QR CoDi")
            : h("button", { onclick: run(requestPayment) }, "Reintentar cobro del pedido")));
        throw err;
      }
    } finally { chargeButtons.forEach((button) => { button.disabled = false; }); }
  });
  const showSale = (o) => {
    const p = o.payment || {};
    const qr = normalizeQrImage(p.qr_image);
    fill(sale, h("div", { class: "ticket", style: "margin-top:16px" },
      h("div", { class: "spread" }, state(o.status), money(o.total_cents)),
      qr && o.status === "OPEN" ? h("img", { class: "qr", src: qr, alt: "QR CoDi" }) : null,
      p.method === "PN" && o.status === "OPEN" ? h("p", { class: "meta", style: "margin:0" }, "Se envió la solicitud CoDi al celular del cliente.") : null,
      p.method === "LINK" && o.status === "OPEN" ? h("p", { class: "meta", style: "margin:0" }, "Link de pago con tarjeta: ", p.link_url) : null,
      o.status === "PAID" ? h("p", { class: "row", style: "margin:0;font-weight:600" }, icon("check"), p.live ? "Pago confirmado por pey" : "Pago simulado · modo prueba") : h("div", { class: "row" },
        h("button", { onclick: run(async () => showSale(await api("POST", `/v1/orders/${o.id}/refresh`))) }, "Consultar a pey"),
        !CONFIG.payments_real && h("button", { class: "ghost", onclick: run(async () => showSale((await api("POST", `/v1/dev/fixture/orders/${o.id}/pay`, {})).order)) }, "Simular pago (modo prueba)"))));
  };
  paint();
  const ORDER = { OPEN: "Pendiente", PAID: "Pagado", CANCELLED: "Cancelado" };
  const NEG = { PROPOSED: "Esperando respuesta", ACCEPTED: "Tiempo aceptado", REJECTED: "Rechazado", EXPIRED: "Propuesta vencida" };
  const FUL = { PREPARING: "En preparación", READY: "Listo para recoger", DELIVERED: "Entregado" };
  const act = (fn) => run(async (e) => { await fn(e); route("site", id, { tab: "till" }); });
  const PREP_QUICK = [10, 20, 30, 40, 50, 60];
  const proposeTime = (orderId) => act(async (e) => {
    const quick = Number(e.currentTarget.dataset.minutes ?? "");
    const minutes = quick || Math.round(Number(e.currentTarget.closest(".order-actions")?.querySelector("input.min")?.value || 0));
    if (!(Number.isInteger(minutes) && minutes >= 10 && minutes <= 240)) { toast("Escribe minutos entre 10 y 240 (por ejemplo 120)", "error"); return; }
    const r = await api("POST", `/v1/orders/${orderId}/propose-time`, { prep_minutes: minutes });
    toast(`Propusiste ${r.prep_minutes} minutos. El cliente tiene 15 para responder.`);
  });
  const moveFulfillment = (orderId, status) => act(async () => {
    await api("POST", `/v1/orders/${orderId}/fulfillment`, { status });
    toast(status === "PREPARING" ? "Pedido en preparación" : status === "READY" ? "¡Listo para recoger!" : "Pedido entregado");
  });
  const orderCell = (o) => {
    if (o.status === "PAID") {
      const f = o.fulfillment_status;
      if (!f) return h("div", { class: "order-actions" }, h("button", { class: "quick-min", onclick: moveFulfillment(o.id, "PREPARING") }, "Empezar a preparar"));
      if (f === "PREPARING") return h("div", { class: "order-actions" }, h("span", { class: "chip" }, FUL.PREPARING), h("button", { class: "quick-min", onclick: moveFulfillment(o.id, "READY") }, "Marcar listo"));
      if (f === "READY") return h("div", { class: "order-actions" }, h("span", { class: "chip" }, FUL.READY), h("button", { class: "quick-min", onclick: moveFulfillment(o.id, "DELIVERED") }, "Marcar entregado"));
      return h("span", { class: "chip ok" }, FUL.DELIVERED);
    }
    if (o.status === "OPEN" && o.channel === "ONLINE" && (o.negotiation_status === null || o.negotiation_status === "EXPIRED")) {
      if (!o.stock_approval_required && !o.approval_required && s.negotiation_required !== 1) return h("span", { class: "meta" }, "Esperando tu cobro");
      return h("div", {},
        h("div", { class: "order-actions" }, PREP_QUICK.map((m) => h("button", { class: "quick-min", "data-minutes": String(m), onclick: proposeTime(o.id) }, `${m} min`)),
          h("span", { class: "order-actions", style: "display:inline-flex" }, h("input", { class: "min", type: "number", min: "10", max: "240", step: "1", inputmode: "numeric", placeholder: "120", "aria-label": "Minutos personalizados" }), h("button", { class: "quick-min", onclick: proposeTime(o.id) }, "Enviar"))),
        h("span", { class: "meta" }, o.negotiation_status === "EXPIRED" ? "La propuesta venció. Propón otro tiempo" : o.stock_approval_required ? "Al proponer el tiempo apartas las existencias" : "Nueva solicitud. Propón el tiempo"));
    }
    if (o.status === "OPEN" && o.channel === "ONLINE" && o.negotiation_status) {
      const label = `${NEG[o.negotiation_status] ?? o.negotiation_status}${o.prep_minutes ? ` · ${o.prep_minutes} min` : ""}`;
      return h("span", { class: "chip " + (o.negotiation_status === "ACCEPTED" ? "ok" : o.negotiation_status === "PROPOSED" ? "" : "warn") }, label);
    }
    return h("span", { class: "meta" }, o.channel === "POS" ? "Mostrador" : "");
  };
  const negToggle = h("input", { type: "checkbox", checked: s.negotiation_required === 1, onchange: run(async (e) => {
    await api("POST", `/v1/sites/${id}/negotiation`, { negotiation_required: e.target.checked });
    toast(e.target.checked ? "Acordar tiempo activado: los pedidos en línea se cobran sólo cuando el cliente acepta el tiempo" : "Los pedidos sin control de existencias se pueden cobrar directamente");
    route("site", id, { tab: "till" });
  }) });
  // §9 «De vecinito»: el comerciante declara su disponibilidad de proximidad.
  const vOn = h("input", { type: "checkbox", checked: s.vecinito_enabled === 1 });
  const vRadius = h("input", { type: "number", min: "100", max: "10000", step: "10", value: s.vecinito_radius_m ?? 500, "aria-label": "Radio de cobertura en metros" });
  const vCap = h("input", { type: "number", min: "1", max: "100", step: "1", value: s.vecinito_capacity ?? 3, "aria-label": "Capacidad de pedidos simultáneos" });
  const vPrep = h("input", { type: "number", min: "10", max: "240", step: "5", value: s.vecinito_prep_minutes ?? 30, "aria-label": "Minutos prometidos" });
  const vHours = h("input", { type: "text", maxlength: "120", value: s.vecinito_hours ?? "", placeholder: "Lunes a sábado, 9:00 a 20:00", "aria-label": "Horario de De vecinito" });
  const vecinitoCard = () => {
    const err = h("p", { class: "field-error", hidden: true });
    const save = run(async () => {
      const on = vOn.checked;
      const radius = Math.round(Number(vRadius.value || 0)), cap = Math.round(Number(vCap.value || 0)), prep = Math.round(Number(vPrep.value || 0));
      if (on && (!(radius >= 100 && radius <= 10000) || !(cap >= 1 && cap <= 100) || !(prep >= 10 && prep <= 240))) {
        err.hidden = false; err.textContent = "Para activar: radio 100–10,000 m, capacidad 1–100, minutos 10–240."; return;
      }
      err.hidden = true;
      await api("POST", `/v1/sites/${id}/vecinito`, { vecinito_enabled: on, vecinito_radius_m: on ? radius : null, vecinito_capacity: on ? cap : null, vecinito_prep_minutes: on ? prep : null, vecinito_hours: vHours.value.trim() || null });
      toast(on ? "De vecinito activado: tus vecinos ya ven tu cobertura" : "De vecinito apagado");
      route("site", id, { tab: "till" });
    });
    return h("details", { class: "vecinito-config" },
      h("summary", {}, "De vecinito ", vOn.checked ? "· activo" : "", " — comercio de proximidad (opcional, sin cargo)"),
      h("div", { class: "fields", style: "grid-template-columns:repeat(auto-fit,minmax(140px,1fr));margin:10px 0" },
        h("label", {}, "Radio (metros)", vRadius),
        h("label", {}, "Capacidad (pedidos a la vez)", vCap),
        h("label", {}, "Tiempo prometido (minutos)", vPrep),
        h("label", {}, "Horario", vHours)),
      h("label", { style: "display:flex;gap:8px;align-items:center;margin:0 0 10px" }, vOn, h("span", {}, "Activar «De vecinito» en mi tienda")),
      err,
      h("button", { class: "primary", onclick: save }, "Guardar De vecinito"));
  };
  // Hackatón §6: pinta el QR en <canvas> desde la matriz cruda (nunca innerHTML, cero markup inyectado).
  const qrCanvas = (url, encodeQR) => {
    const bits = encodeQR(url, "raw", { ecc: "medium", border: 4 });
    const px = 8;
    const c = document.createElement("canvas");
    c.width = c.height = bits.length * px;
    c.className = "qr-canvas";
    c.setAttribute("role", "img");
    c.setAttribute("aria-label", "Código QR del enlace " + url);
    const g = c.getContext("2d");
    g.fillStyle = "#fff";
    g.fillRect(0, 0, c.width, c.height);
    g.fillStyle = "#000";
    bits.forEach((row, y) => row.forEach((on, x) => { if (on) g.fillRect(x * px, y * px, px, px); }));
    return c;
  };
  const codiCard = () => {
    const storeUrl = `${location.origin}/tienda/${s.slug}`;
    const box = h("div", { class: "qr-box" });
    let selectedUrl;
    const show = async (url, label) => {
      selectedUrl = url;
      box.replaceChildren(h("p", { class: "meta" }, label), h("a", { class: "meta", href: url, target: "_blank", rel: "noopener" }, url));
      try {
        const { encodeQR } = await import("./qr.js");
        if (url === selectedUrl) box.prepend(qrCanvas(url, encodeQR));
      } catch {
        if (url === selectedUrl) box.append(h("p", {}, "No se pudo generar el QR. Puedes compartir el enlace."));
      }
    };
    const summary = h("summary", {}, "Cobrar con CoDi — QR presencial para imprimir o mostrar");
    if (s.status !== "PUBLISHED")
      return h("details", { class: "codi-qr" }, summary, h("p", { class: "meta" }, "Publica tu tienda para activar los QR: llevan a tu catálogo en línea."));
    show(storeUrl, "QR del establecimiento (B): abre tu tienda completa; el cliente arma su pedido y paga con CoDi.");
    const chips = [h("button", { class: "ghost", onclick: () => show(storeUrl, "QR del establecimiento (B): abre tu tienda completa; el cliente arma su pedido y paga con CoDi.") }, "Tienda completa")];
    for (const p of s.products) {
      const url = `${storeUrl}?sku=${encodeURIComponent(p.sku)}`;
      chips.push(h("button", { class: "ghost", onclick: () => show(url, `QR de «${p.name}» (A): lo agrega directo al carrito; el cliente paga con CoDi.`) }, p.name));
    }
    return h("details", { class: "codi-qr" }, summary,
      h("p", { class: "meta" }, "Escanea y paga: el QR abre tu tienda real; al pagar, Pey genera el QR CoDi con el importe exacto por operación. Escanear no cobra ni marca nada."),
      h("div", { class: "quick" }, chips),
      box);
  };
  const ordersView = orders.length
    ? h("div", { class: "table-wrap", role: "region", "aria-label": "Pedidos de la tienda", tabindex: "0" }, h("table", { class: "orders" },
        h("thead", {}, h("tr", {}, h("th", {}, "Cuándo"), h("th", {}, "Canal"), h("th", {}, "Concepto"), h("th", {}, "Estado"), h("th", {}, "Tiempo / preparación"), h("th", { style: "text-align:right" }, "Total"))),
        h("tbody", {}, orders.map((o) => h("tr", {}, h("td", {}, when(o.created_at)), h("td", {}, o.channel === "POS" ? "Mostrador" : "En línea"), h("td", {}, o.concept), h("td", {}, h("span", { class: "chip " + (TONE[o.status] || "") }, ORDER[o.status] || o.status)), h("td", {}, orderCell(o)), h("td", { class: "num" }, money(o.total_cents)))))))
    : h("div", { class: "empty" }, h("b", {}, "Sin pedidos todavía"), h("span", {}, "Aquí aparecen los cobros de mostrador y los pedidos de tu página."));
  return h("section", {},
    h("div", { class: "section-head" }, h("div", {}, h("h2", {}, "Caja"), h("p", {}, "Cobra en el mostrador con CoDi. ISyMarket no retiene el dinero; un cobro sólo cuenta como pagado cuando pey lo confirma."))),
    off ? h("p", { class: "notice" }, icon("lock"), "Los cobros están apagados en este servidor: puedes preparar el ticket, pero no cobrar.") : !CONFIG.payments_real ? h("p", { class: "fixture" }, "Modo prueba: los cobros son simulados y no se mueve dinero.") : null,
    h("div", { class: "till" },
      h("div", { style: "display:grid;gap:16px;align-content:start" },
        s.products.length ? h("div", { class: "quick" }, s.products.map((p) => h("button", { "aria-label": `Agregar ${p.name} al ticket`, onclick: () => { ticket.set(p.sku, (ticket.get(p.sku) || 0) + 1); paint(); } }, h("b", {}, p.name), money(p.price_cents)))) : h("p", { class: "meta" }, "Agrega productos en «Catálogo» para cobrarlos con un toque."),
        h("div", { class: "fields" }, h("label", {}, "Monto libre", h("div", { class: "input-affix" }, h("span", { class: "affix-mxn" }, "MXN"), amount)), h("label", {}, "Concepto", concept))),
      h("div", {}, h("div", { class: "ticket" }, h("div", { class: "eyebrow" }, "Ticket"), lines, total,
      h("label", { class: "till-cl" }, "¿A quién le anotas la venta?", clientSel), fiadoRow,
      h("div", { class: "pay-methods" },
          (() => { const qrButton = h("button", { class: "primary", disabled: off, onclick: charge("QR") }, icon("qr"), "Cobrar con QR CoDi"); const pn = h("button", { disabled: off, onclick: charge("PN"), style: "white-space:nowrap" }, icon("phone"), "Enviar al celular"); const link = h("button", { class: "ghost", disabled: off, onclick: charge("LINK") }, icon("card"), "Link de pago con tarjeta"); chargeButtons.push(qrButton, pn, link); return [qrButton, h("div", { class: "row", style: "flex-wrap:nowrap" }, phone, pn), CONFIG.new_links_paused ? h("small", {}, "Pago por enlace en pausa.") : link]; })()), sale))),
    h("h2", {}, "Pedidos"),
    h("label", { class: "neg-toggle", style: "display:flex;gap:8px;align-items:center;margin:0 0 8px" }, negToggle,
      h("span", {}, "Acordar tiempo de preparación antes de cobrar (pedidos en línea)")),
    // Hackatón §9 «De vecinito»: disponibilidad, radio, horario y capacidad. Sin cargo obligatorio.
    vecinitoCard(),
    // Hackatón §6 «Cobrar con CoDi»: QR presencial A (por producto) y B (establecimiento).
    codiCard(),
    ordersView);
}


// ---- Mi clientela: la libreta del fiado (compose mi-clientela-fiado-fidelizacion-v01, P0+FASE 4)
// El saldo siempre llega del servidor (deriva de pedidos OPEN); aquí no se calcula ni se escribe nada.
// Las copys de pantalla son las pactadas en docs/CLIENTELA.md.
async function clientelaTab(ctx) {
  const { id } = ctx;
  const off = CONFIG.payments_mode === "off";
  const customerResponse = await api("GET", `/v1/sites/${id}/customers`).catch(() => null);
  const list = Array.isArray(customerResponse) ? customerResponse : Array.isArray(customerResponse?.customers) ? customerResponse.customers : [];
  const host = h("div");

  // ---------- alta de clienta (details plegado: dar de alta es lo menos frecuente) ----------
  const nameIn = h("input", { placeholder: "Ej. Chonita", maxlength: 80, "aria-label": "Nombre o apodo de la clienta" });
  const contactIn = h("input", { placeholder: "Celular o howl, opcional", maxlength: 60, "aria-label": "Contacto de la clienta" });
  const noteIn = h("input", { placeholder: "Nota, opcional (ej. vecina de la 5)", maxlength: 200, "aria-label": "Nota sobre la clienta" });
  const addForm = h("form", { class: "stack", onsubmit: run(async (e) => {
    if (!nameIn.value.trim()) { toast("Escribe el nombre o apodo", "error"); return; }
    await api("POST", `/v1/sites/${id}/customers`, { display_name: nameIn.value.trim(), contact: contactIn.value.trim(), note: noteIn.value.trim() });
    toast("Clienta anotada en tu libreta");
    route("site", id, { tab: "clientela" });
  }) },
    h("div", { class: "fields" },
      h("label", {}, "Nombre o apodo", nameIn),
      h("label", {}, "Contacto", contactIn),
      h("label", {}, "Nota", noteIn)),
    h("div", {}, h("button", { class: "primary" }, "Guardar clienta")));

  // ---------- el panel de un cobro: pedido → QR → confirmación (mismos estados que la caja) ----------
  const chargePanel = (order, onDone) => {
    const box = h("div", { class: "cl-charge" });
    const paint = (o) => {
      const p = o.payment;
      const qr = p && normalizeQrImage(p.qr_image);
      const done = o.status === "PAID" || p?.status === "CONFIRMED";
      const expired = p && p.status === "EXPIRED";
      fill(box,
        h("div", { class: "spread" }, done ? state(o.status === "PAID" ? "PAID" : "CONFIRMED") : expired ? h("span", { class: "chip warn" }, "Código vencido") : p ? state(p.status === "REQUESTED" ? "PENDING" : p.status) : null,
          h("b", { class: "money" }, fmtMoney(o.balance_cents))),
        h("p", { class: "meta" }, done ? (o.status === "PAID" ? (p?.live ? "Pago confirmado por Pey." : "Pago simulado. Saldo cubierto.") : `Abono de ${fmtMoney(p.amount_cents)} confirmado. Saldo pendiente: ${fmtMoney(o.balance_cents)}.`) : expired
          ? "Venció el código, no la deuda: puedes generar otro por lo que aún debe."
          : CONFIG.payments_mode === "fixture" ? "Simula el abono para descontarlo del saldo de prueba." : "El saldo baja cuando Pey confirma el pago."),
        qr && !done && !expired ? h("img", { class: "qr", src: qr, alt: "QR CoDi para el cobro" }) : null,
        h("div", { class: "row" },
          done ? null : expired
            ? h("button", { class: "primary", onclick: run(async () => paint(await api("POST", `/v1/orders/${o.id}/pay`, { method: "QR", amount_cents: p.amount_cents }))) }, "Generar código nuevo")
            : h("button", { onclick: run(async () => paint(await api("POST", `/v1/orders/${o.id}/refresh`))), disabled: off }, "Consultar a pey"),
          CONFIG.payments_mode === "fixture" && !done && !expired ? h("button", { class: "ghost", onclick: run(async () => paint((await api("POST", `/v1/dev/fixture/orders/${o.id}/pay`, {})).order)) }, "Simular pago (modo prueba)") : null,
          done ? h("button", { class: "ghost", onclick: onDone }, "Volver a la libreta") : null));
    };
    paint(order);
    return box;
  };

  // ---------- pedir un cobro (o abono) sobre UNA anotación abierta ----------
  const askAbono = (order, onPaid, onBack) => {
    const amount = h("input", { type: "number", step: "0.01", min: "0.01", inputmode: "decimal", value: (order.balance_cents / 100).toFixed(2), "aria-label": "Cuánto le vas a cobrar a la clienta" });
    return h("div", { class: "cl-ask" },
      h("label", { class: "cl-amount" }, "Cobrar a esta anotación", h("div", { class: "input-affix" }, h("span", {}, "$"), amount),
        h("span", { class: "hint" }, `Debe ${fmtMoney(order.balance_cents)} de este fiado; cámbialo si te abona menos.`)),
      h("div", { class: "row" },
        h("button", { class: "primary", disabled: off, onclick: run(async () => {
          const cents = Math.round(Number(amount.value || 0) * 100);
          if (!Number.isSafeInteger(cents) || cents < 1 || cents > order.balance_cents) { toast("Escribe un importe entre un centavo y el saldo pendiente", "error"); return; }
          const r = await api("POST", `/v1/orders/${order.id}/pay`, { method: "QR", amount_cents: cents });
          swap(chargePanel(r, onPaid));
        }) }, icon("qr", "sm"), order.balance_cents === order.total_cents ? "Cobrar" : "Pedir abono"),
        h("button", { class: "ghost", onclick: onBack }, "Volver")));
  };

  const swap = (node) => { fill(host, node); };

  // ---------- la libreta: lista con los tercios pactados ----------
  const today = new Date().toISOString().slice(0, 10);
  const dueToday = (c) => typeof c.next_due_at === "string" && /^\d{4}-\d{2}-\d{2}/.test(c.next_due_at) && Number.isFinite(new Date(c.next_due_at).getTime()) && c.next_due_at.slice(0, 10) <= today;
  const renderList = (filter = "all") => {
    const inGroup = (c) => filter === "all" || (filter === "owe" && c.outstanding_cents > 0) || (filter === "today" && dueToday(c)) || (filter === "ok" && c.outstanding_cents === 0);
    const rows = list.filter(inGroup);
    const counts = { all: list.length, owe: list.filter((c) => c.outstanding_cents > 0).length, today: list.filter(dueToday).length, ok: list.filter((c) => c.outstanding_cents === 0).length };
    const seg = h("div", { class: "cl-seg", role: "group", "aria-label": "Filtrar la libreta" },
      [["all", "Todas"], ["owe", "Me deben"], ["today", "Por cobrar hoy"], ["ok", "Al corriente"]].map(([k, label]) =>
        h("button", { type: "button", "aria-pressed": String(filter === k), onclick: () => renderList(k) }, label, h("span", { class: "count" }, counts[k]))));
    fill(host, seg,
      rows.length ? h("div", { class: "cl-list" }, rows.map((c) => h("button", { type: "button", class: "cl-row", onclick: () => renderCustomer(c.id) },
          h("span", { class: "cl-and" }, h("b", {}, c.display_name), h("span", { class: "meta" }, c.open_orders === 0 ? (c.outstanding_cents === 0 ? null : "Al corriente") : `${c.open_orders} ${c.open_orders === 1 ? "anotación" : "anotaciones"}`)),
          dueToday(c) ? h("span", { class: "chip warn" }, "Por cobrar hoy") : c.outstanding_cents === 0 ? h("span", { class: "chip ok" }, "Al corriente") : null,
          h("span", { class: "cl-balance money" + (c.outstanding_cents ? "" : " cl-zero") }, c.outstanding_cents ? fmtMoney(c.outstanding_cents) : "—"),
          icon("chev", "sm"))))
        : h("div", { class: "empty" }, icon("store", "lg"), h("b", {}, filter === "all" ? "Tu libreta está vacía" : "Nadie en este grupo"),
          h("span", {}, filter === "all" ? "Anota la primera venta a fiado desde «Caja y pedidos»: elige a la clienta y usa «Anotar en su cuenta»." : "Cambia el filtro para ver al resto."),
          filter === "all" ? h("button", { onclick: () => route("site", id, { tab: "till" }) }, "Ir a la caja") : null));
  };

  // ---------- ficha de una clienta ----------
  const renderCustomer = (customerId) => {
    api("GET", `/v1/sites/${id}/customers/${customerId}`).then((c) => {
      const summary = list.find((item) => item.id === customerId);
      if (summary) Object.assign(summary, { outstanding_cents: c.outstanding_cents, open_orders: c.open_orders, next_due_at: c.next_due_at });
      const customerOrders = Array.isArray(c.orders) ? c.orders : [];
      const open = customerOrders.filter((o) => o.status === "OPEN");
      const balanceOf = (o) => (o.status === "OPEN" ? o.total_cents - (o.paid_cents || 0) : 0);
      const swapAsk = (o) => { const b = { ...o, balance_cents: balanceOf(o) }; fill(host, askAbono(b, () => renderCustomer(customerId), () => renderCustomer(customerId))); };
      const openRow = (o) => h("div", { class: "cl-fiado" },
        h("div", { class: "cl-fiado-main" },
          h("b", {}, o.concept || "Fiado"),
          h("span", { class: "meta" }, (o.paid_cents ? `Le faltan ${fmtMoney(balanceOf(o))} de ` : "Se lo anotaste ") + `${fmtMoney(o.total_cents)} · `, when(o.created_at))),
        h("span", { class: "cl-balance money" }, fmtMoney(balanceOf(o))),
        h("button", { class: "primary", disabled: off, onclick: () => swapAsk(o) }, balanceOf(o) < o.total_cents ? "Pedir abono" : "Cobrar"));
      fill(host,
        h("button", { class: "back", onclick: () => renderList("all") }, icon("back", "sm"), "Mi clientela"),
        h("div", { class: "cl-customer" },
          h("h2", {}, c.display_name),
          h("p", { class: "meta" }, [c.contact, c.note].filter(Boolean).join(" · ") || "Sin contacto ni nota"),
          h("div", { class: "cl-totals" },
            h("div", {}, h("span", { class: "eyebrow" }, c.outstanding_cents > 0 ? "Le faltan" : "Estado"), h("p", { class: "cl-total money" }, c.outstanding_cents > 0 ? fmtMoney(c.outstanding_cents) : "Al corriente")),
            h("div", {}, h("span", { class: "eyebrow" }, "Anotaciones abiertas"), h("p", { class: "cl-total" }, String(c.open_orders))),
            c.next_due_at && Number.isFinite(new Date(c.next_due_at).getTime()) ? h("div", {}, h("span", { class: "eyebrow" }, "Fecha de pago"), h("p", { class: "cl-total" }, new Date(c.next_due_at).toLocaleDateString("es-MX", { day: "numeric", month: "long" }))) : null),
          h("h3", {}, "Por cobrar"),
          open.length ? h("div", { class: "cl-list" }, open.map(openRow)) : h("p", { class: "meta" }, "Nada pendiente: está al corriente."),
          customerOrders.length > open.length ? h("details", { class: "cl-history" }, h("summary", {}, "Historial completo"), h("div", { class: "cl-list" }, customerOrders.filter((o) => o.status !== "OPEN").map((o) =>
            h("div", { class: "cl-fiado cl-fiado-done" },
              h("div", { class: "cl-fiado-main" }, h("b", {}, o.concept || "Fiado"), h("span", { class: "meta" }, `Pagó ${fmtMoney(o.paid_cents || o.total_cents)} · `, when(o.created_at))),
              state(o.status), h("span", { class: "cl-balance money" }, fmtMoney(o.total_cents)))))) : null));
    }).catch(() => renderList("all"));
  };

  renderList("all");
  return h("section", {},
    h("div", { class: "section-head" }, h("div", {}, h("h2", {}, "Mi clientela"),
      h("p", {}, "La libreta del fiado: lo que te deben, anotado a cada clienta. Fiado no es cobrado — el saldo baja cuando Pey confirma el pago."))),
    h("details", { class: "cl-add" }, h("summary", {}, icon("plus"), "Nueva clienta"), h("div", { class: "cl-add-body" }, addForm)),
    host);
}

// ---- operational ledger & licensed assets (M1-M4)
async function ledgerTab(ctx) {
  const { id } = ctx;
  const [summary, reconcile, entriesRes] = await Promise.all([
    api("GET", `/v1/sites/${id}/accounting/summary`),
    api("GET", `/v1/sites/${id}/accounting/reconcile`),
    api("GET", `/v1/sites/${id}/accounting/entries?limit=25`),
  ]);
  const m = summary.metrics;
  const kpi = (label, value, note, tone = "") =>
    h("div", { class: "card", style: "display:grid;gap:4px" },
      h("span", { class: "eyebrow" }, label),
      h("div", { style: "font-family:var(--font-display);font-size:1.35rem;font-weight:600" }, value),
      note && h("span", { class: "meta" }, note),
      tone && h("span", { class: "chip " + tone, style: "justify-self:start;margin-top:4px" }, tone === "ok" ? "Confirmado" : tone === "warn" ? "Simulado" : "Operativo"));

  const exportCsv = run(async () => {
    const res = await fetch(`/v1/sites/${id}/accounting/export.csv`, { headers: { authorization: "Bearer " + token() } });
    if (!res.ok) throw new Error("No se pudo exportar CSV");
    const blob = await res.blob();
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `libro-${ctx.s.slug}.csv`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
    toast("CSV del libro operativo descargado");
  });

  // Licensed asset resolver panel (ProductMatcher + RightsGate)
  const qName = h("input", { placeholder: "Ej.: Pepsi Original 600 ml o Taco al pastor", "aria-label": "Nombre del producto a buscar" });
  const qGtin = h("input", { placeholder: "GTIN opcional (ej. 7501031311309)", "aria-label": "GTIN opcional" });
  const assetResults = h("div", { style: "display:grid;gap:8px;margin-top:12px" });
  const runSearch = run(async () => {
    const res = await api("POST", `/v1/sites/${id}/assets/search`, { name: qName.value, gtin: qGtin.value || null, region: "MX" });
    fill(assetResults,
      h("p", { class: "meta", style: "margin:0" }, `${res.metrics.total_candidates} candidatos (${res.metrics.exact_allowed} exactos permitidos · ${res.metrics.review_count} en revisión · ${res.metrics.blocked_count} bloqueados · ${res.metrics.latency_ms} ms)`),
      res.candidates.length ? res.candidates.map((c) => h("div", { class: "card", style: "display:grid;gap:6px" },
        h("div", { class: "row" },
          h("span", { class: "chip " + (c.rights.decision === "ALLOWED" ? "ok" : c.rights.decision === "REVIEW" ? "warn" : "danger") }, `Derechos: ${c.rights.decision}`),
          h("span", { class: "chip " + (c.match.status === "EXACT" ? "live" : "") }, `Coincidencia: ${c.match.status}`),
          h("span", { class: "meta" }, `${c.source_kind} · ${c.license_code}`)),
        h("b", {}, c.title),
        c.attribution_text && h("span", { class: "meta" }, "Crédito: ", c.attribution_text),
        h("span", { class: "meta" }, (c.rights.reasons || []).join(" · "))))
        : h("div", { class: "empty" }, "Sin candidatos para esta búsqueda."));
  });

  return h("section", {},
    h("div", { class: "section-head" },
      h("div", {}, h("h2", {}, "Libro operativo"), h("p", {}, summary.disclaimer)),
      h("div", { class: "row" },
        h("span", { class: "chip " + (reconcile.ok ? "ok" : "danger") }, reconcile.ok ? "Conciliación OK" : "Revisar conciliación"),
        h("button", { onclick: exportCsv }, "Exportar CSV"))),
    h("div", { class: "grid" },
      kpi("Vendido (pedidos)", fmtMoney(m.ordered_cents), "Importe de órdenes registradas"),
      kpi("Cobrado confirmado", fmtMoney(m.collected_confirmed_cents), "Liquidado por pey real", "ok"),
      kpi("Cobrado simulado", fmtMoney(m.collected_simulated_cents), "Pagos de prueba", "warn"),
      kpi("Por cobrar", fmtMoney(m.receivable_cents), "Pedidos abiertos pendientes"),
      kpi("Costo de ventas conocido", fmtMoney(m.known_cogs_cents), `Cobertura de costos: ${summary.cost_coverage}`),
      kpi("Utilidad bruta", m.gross_profit_cents === null ? "No estimada" : fmtMoney(m.gross_profit_cents), m.gross_profit_cents === null ? "Faltan costos en uno o más productos" : "Sólo con cobertura completa de costos")),
    h("h2", {}, "Asientos recientes"),
    entriesRes.entries.length
      ? h("div", { class: "table-wrap", role: "region", "aria-label": "Pedidos de la tienda", tabindex: "0" }, h("table", { class: "orders" },
          h("thead", {}, h("tr", {}, h("th", {}, "Fecha"), h("th", {}, "Tipo"), h("th", {}, "Origen"), h("th", {}, "Detalle"), h("th", { style: "text-align:right" }, "Monto"))),
          h("tbody", {}, entriesRes.entries.map((e) => h("tr", {},
            h("td", {}, when(e.occurred_at)),
            h("td", {}, h("span", { class: "chip " + (e.simulated ? "warn" : "ok") }, e.kind)),
            h("td", {}, e.simulated ? "Simulado" : "Operativo"),
            h("td", {}, e.memo || e.ref_id),
            h("td", { class: "num" }, money(e.amount_cents)))))))
      : h("div", { class: "empty" }, h("b", {}, "Sin asientos todavía"), h("span", {}, "Los pedidos y cobros generan asientos balanceados automáticamente.")),
    h("h2", {}, "Imágenes con derechos (ProductMatcher + RightsGate)"),
    h("p", { class: "meta" }, "Identidad del producto, licencia comercial y aprobación humana son tres compuertas separadas. Los candidatos REVIEW o BLOCKED nunca se publican."),
    h("div", { class: "fields" }, qName, qGtin),
    h("div", { style: "margin-top:8px" }, h("button", { class: "primary", onclick: runSearch }, "Buscar candidatos con derechos")),
    assetResults);
}

// ---------- payments (contracts) ----------
let CONFIG = { payments_mode: "off", payments_real: false };
const PAY_LABEL = { CREATING: "creando cobro…", REQUESTED: "esperando que pagues", AWAITING_BANK: "esperando confirmación del banco", UNKNOWN: "resultado incierto: no generes otro cobro, espera", FAILED: "pey rechazó el cobro", EXPIRED: "expiró sin pago", CONFIRMED: "pago confirmado por pey" };

async function paymentPanel(c) {
  const box = h("div", { class: "card", style: "display:grid;gap:12px;margin-top:24px" }, h("h2", { style: "margin:0" }, "Cobro CoDi"));
  if (CONFIG.payments_mode === "off") return box.append(h("p", { class: "notice" }, "Los cobros no están configurados en este servidor. Aceptado no es lo mismo que pagado.")), box;
  const pays = await api("GET", `/v1/contracts/${c.id}/payments`);
  const open = [...pays].reverse().find((p) => !["FAILED", "EXPIRED"].includes(p.status));
  if (!CONFIG.payments_real) box.append(h("p", { class: "fixture" }, "MODO PRUEBA · cobros sintéticos · no se mueve dinero"));
  if (!open) {
    if (c.your_role !== "BUYER") return box.append(h("p", { class: "meta" }, "Esperando a que el comprador genere el cobro.")), box;
    box.append(h("p", { class: "meta", style: "margin:0" }, "El trabajo fue aceptado. Paga directo a la cuenta del proveedor desde tu app bancaria: ISyMarket no recibe ni guarda el dinero."),
      h("div", { class: "row" },
        h("button", { class: "primary", onclick: run(async () => { await api("POST", `/v1/contracts/${c.id}/payments`, { method: "QR" }); route("contract", c.id); }) }, icon("qr"), "Pagar con QR CoDi"),
        h("input", { id: "pn-phone", placeholder: "Celular (10 dígitos)", inputmode: "numeric", maxlength: "10", style: "width:200px" }),
        h("button", { onclick: run(async () => { await api("POST", `/v1/contracts/${c.id}/payments`, { method: "PN", phone_number: $("#pn-phone").value.trim() }); route("contract", c.id); }) }, icon("phone"), "Enviar cobro a mi celular")));
    return box;
  }
  const paymentState = h("div", {});
  box.append(paymentState);
  let lastStatus = "";
  const terminal = (status) => ["CONFIRMED", "FAILED", "EXPIRED"].includes(status);
  const renderPayment = async (p) => {
    fill(paymentState, h("div", { class: "row" }, state(p.status), money(p.amount_cents), h("span", { class: "meta" }, PAY_LABEL[p.status] || p.status)));
    const qr = normalizeQrImage(p.qr_image);
    if (qr && ["REQUESTED", "AWAITING_BANK"].includes(p.status) && c.your_role === "BUYER") paymentState.append(h("img", { class: "qr", src: qr, alt: "QR CoDi para pagar" }), h("p", { class: "meta", style: "margin:0" }, "Escanéalo con la app de tu banco (sección CoDi). Vence ", new Date(p.expires_at).toLocaleTimeString("es-MX")));
    if (p.method === "PN" && p.status === "REQUESTED") paymentState.append(h("p", { class: "meta" }, "Revisa la notificación CoDi en la app de tu banco y apruébala."));
    if (!terminal(p.status)) paymentState.append(h("div", { class: "row" }, h("button", { onclick: run(async () => { await api("POST", `/v1/payments/${p.id}/refresh`); renderPayment(await api("GET", `/v1/payments/${p.id}`)); }) }, "Consultar a pey"), !CONFIG.payments_real && c.your_role === "BUYER" && ["REQUESTED", "AWAITING_BANK"].includes(p.status) && h("button", { class: "ghost", onclick: run(async () => { await api("POST", `/v1/dev/fixture/payments/${p.id}/pay`); toast("Modo prueba: webhook firmado entregado"); renderPayment(await api("GET", `/v1/payments/${p.id}`)); }) }, "Simular pago del banco (modo prueba)")));
    if (p.status === "CONFIRMED") { const r = await api("GET", `/v1/payments/${p.id}/receipt`); paymentState.append(h("p", { class: "row", style: "margin:0;font-weight:600" }, icon("check"), "Pago confirmado por pey (webhook verificado + consulta de la transacción)."), h("div", { class: "hash" }, "transacción pey ", r.receipt.pey.transaction_id), h("div", { class: "hash" }, "recibo sha256 ", r.receipt_sha256), h("details", {}, h("summary", {}, "Recibo (JSON canónico)"), h("pre", {}, JSON.stringify(r.receipt, null, 2)))); }
    if (p.anomalies?.length) paymentState.append(h("div", { class: "untrusted" }, h("b", {}, "Anomalías registradas"), h("ul", {}, p.anomalies.map((a) => h("li", {}, `${a.kind}: ${a.detail}`)))));
  };
  const poll = async (delay = 5000) => {
    if (current !== "contract" || document.hidden) return;
    const next = await api("GET", `/v1/payments/${open.id}`).catch(() => null);
    if (!next) return;
    if (next.status !== lastStatus) { lastStatus = next.status; await renderPayment(next); }
    if (!terminal(next.status)) { const timer = setTimeout(() => poll(Math.min(delay * 1.7, 30000)), delay); cleanup.push(() => clearTimeout(timer)); }
  };
  const p = await api("GET", "/v1/payments/" + open.id);
  lastStatus = p.status;
  await renderPayment(p);
  if (!terminal(p.status)) {
    poll();
    const resume = () => { if (!document.hidden && current === "contract") poll(); };
    document.addEventListener("visibilitychange", resume);
    cleanup.push(() => document.removeEventListener("visibilitychange", resume));
  }
  return box;
}

async function boot() {
  CONFIG = (await initialConfig) ?? CONFIG;
  const b = $("#mode-banner");
  b.className = "banner " + CONFIG.payments_mode;
  b.textContent = { off: "Contratos, entregas y aceptación funcionan; aceptado no es lo mismo que pagado.",
    fixture: "Modo prueba: cobros CoDi sintéticos, no mueven dinero. Solo para ensayar.",
    live: "Cobros reales CoDi vía pey. El dinero va del banco del comprador a la cuenta del proveedor; ISyMarket no lo custodia." }[CONFIG.payments_mode];
  adoptStudioAccounts();
  renderAccounts();
  const hashBrand = { "#pey": "pey", "#codi": "codi", "#pey-codi": "pey-codi" }[location.hash] || null;
  if (hashBrand) current = "brand";
  await route(current, hashBrand, { initial: true });
  if (!hasConsent()) showConsent(resumeAfterConsent, CONFIG.payments_mode);
  else if (canAutoVideo()) openVideo(pendingDestination());
  refreshAccountMeta(); // etiquetas de tienda en segundo plano; no cambia la cuenta activa
}
window.addEventListener("hashchange", () => {
  const k = { "#pey": "pey", "#codi": "codi", "#pey-codi": "pey-codi" }[location.hash] || null;
  if (k) route("brand", k);
  else if (current === "brand") route("market");
});
boot();
