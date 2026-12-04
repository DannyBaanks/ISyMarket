// ISyMarket Studio — conversational desktop-app shell (ChatGPT / Claude / Orca Harness style).
// Everything from the server or agent is inserted as text (no innerHTML).

import { renderMarkdown } from "/studio_md.js";

const $ = (s) => document.querySelector(s);
const $$ = (s) => [...document.querySelectorAll(s)];

function h(tag, attrs = {}, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false) continue;
    if (k.startsWith("on")) el.addEventListener(k.slice(2), v);
    else if (k === "class") el.className = v;
    else el.setAttribute(k, v === true ? "" : String(v));
  }
  for (const k of kids.flat()) {
    if (k != null && k !== false) el.append(k instanceof Node ? k : document.createTextNode(String(k)));
  }
  return el;
}

const mxn = (c) => (Number(c || 0) / 100).toLocaleString("es-MX", { style: "currency", currency: "MXN" });
let toastTimer = null;
function toast(msg) {
  const t = $("#toast");
  t.textContent = msg;
  t.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove("show"), 3600);
}

const TOOL_LABELS = {
  studio_capabilities: "Verificando capacidades reales del servidor",
  site_get: "Leyendo tienda actual",
  site_update_spec: "Actualizando identidad y textos",
  site_set_products: "Actualizando catálogo de productos",
  site_list_media: "Revisando fotos subidas",
  site_recommend_templates: "Buscando las mejores plantillas para tu tienda",
  site_list_templates: "Consultando catálogo de plantillas",
  site_get_template: "Leyendo detalles de plantilla",
  site_preview_template: "Generando vista previa de plantilla",
  site_apply_template: "Aplicando plantilla al borrador",
  isymarket_design: "Diseñando experiencia visual (ISyMarket Design)",
  studio_orchestrate: "Orquestando Arquitecto + Arte + Auditor",
  "document.get": "Leyendo documento visual",
  "document.patch": "Editando documento visual",
  "document.undo": "Deshaciendo cambio visual",
  "document.redo": "Rehaciendo cambio visual",
  "framework.list_profiles": "Consultando perfiles del framework",
  "framework.list_components": "Consultando componentes registrados",
  site_build_preview: "Compilando vista previa",
  site_build_version: "Compilando vista previa",
  "catalog.list": "Revisando catálogo",
  "catalog.get": "Consultando producto",
  "catalog.search": "Buscando en catálogo",
  "catalog.propose_import": "Analizando importación CSV",
  "catalog.propose_change": "Proponiendo cambio de catálogo",
  "assets.search_candidates": "Buscando imágenes licenciadas",
  "assets.generate_image": "Generando imagen con FLUX (NVIDIA NIM)",
  "assets.suggest_external_prompt": "Preparando tarjeta para tu cuenta de Gemini",
  "assets.get_rights": "Verificando derechos de imagen",
  "assets.propose_assign": "Proponiendo imagen para producto",
  "accounting.summary": "Consultando resumen contable",
  "accounting.list_entries": "Revisando libro contable",
  "accounting.reconcile_preview": "Conciliando pagos",
};

const BACKEND_LABELS = {
  agy: "AGY (Antigravity)",
  nim: "NVIDIA NIM",
  "claude-code": "Claude Code",
  codex: "Codex",
  fixture: "Agente Demo",
};

const AGY_MODEL_SHORT = {
  "gemini-4-neon-medium": "Neon Medium",
  "gemini-4-neon-low": "Neon Low",
  "gemini-4-neon-high": "Neon High",
  "gemini-4-hydrogen-medium": "Hydrogen Medium",
  "gemini-4-hydrogen-low": "Hydrogen Low",
};

const STARTERS = [
  {
    title: "Cafetería de especialidad",
    desc: "4 bebidas artesanales, tema cálido editorial y FAQ de envíos",
    prompt: "Créame una tienda para una cafetería de especialidad llamada Café Bruma en CDMX, con 4 productos (espresso, flat white, cold brew y bolsa de grano 250g con precios en MXN), una sección de nosotros y 3 preguntas frecuentes. Compila la vista previa al terminar.",
  },
  {
    title: "Streetwear independiente",
    desc: "Diseño oscuro minimalista con 4 prendas y guía de tallas",
    prompt: "Hazme una tienda de ropa streetwear llamada Taller Nube con tema oscuro técnico, 4 prendas con precios entre $450 y $1,290 MXN, descripción de la marca y preguntas frecuentes sobre tallas y envíos. Compila la vista previa.",
  },
  {
    title: "Panadería artesanal",
    desc: "Pedidos locales con cobro directo y menú de pan de masa madre",
    prompt: "Quiero una tienda para mi panadería artesanal Horno Sur con pan de masa madre, roles de canela, focaccia y caja degustación, con precios en MXN, textos claros y preguntas sobre horarios de entrega. Compila la vista previa.",
  },
];

const STORE_KEY = "ism.studio.v1";

const state = {
  config: { payments_mode: "off", dev_signup: false },
  capabilities: null,
  account: null, // { handle, name, token, providerId }
  backends: [],
  selectedBackend: "",
  sites: [],
  activeSiteId: null,
  activeSite: null,
  activeVersions: [],
  activeOrders: [],
  pendingFiles: [], // [{ file, previewUrl }]
  templatesCatalog: null,
  templatePreviewId: null,
  editorDoc: null, // { revision, can_undo, can_redo, document }
  editorNonce: null,
  editorSequence: 0,
  editorSiteId: null,
  editorSelectedId: null,
  editorSelectedRect: null,
  editorPendingDeleteId: null,
  frameworkProfiles: [],
  frameworkComponents: [],
  activeMedia: [],
  previewUrl: null,
  artifactTab: "preview", // preview | shop | details
  viewport: "desktop",
  threads: {}, // siteId -> [{ role, text, backend, status, steps: [], error }]
  runningSessionId: null,
  pollTimer: null,
  isSubmitting: false,
};

function loadSaved() {
  try {
    const raw = JSON.parse(localStorage.getItem(STORE_KEY) || "null");
    if (raw && typeof raw === "object") {
      state.account = raw.account || null;
      state.activeSiteId = raw.activeSiteId || null;
      state.threads = raw.threads || {};
      state.selectedBackend = raw.selectedBackend || "";
    }
  } catch {}
}

function save() {
  try {
    localStorage.setItem(STORE_KEY, JSON.stringify({
      account: state.account,
      activeSiteId: state.activeSiteId,
      threads: state.threads,
      selectedBackend: state.selectedBackend,
    }));
  } catch {}
}

async function api(method, path, body, tokenOverride) {
  const headers = { "content-type": "application/json" };
  const tok = tokenOverride !== undefined ? tokenOverride : state.account?.token;
  if (tok) headers.authorization = `Bearer ${tok}`;
  const r = await fetch(path, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) {
    const err = new Error(j?.error?.message || r.statusText || `HTTP ${r.status}`);
    err.code = j?.error?.code;
    err.status = r.status;
    throw err;
  }
  return j;
}

function slugFromPrompt(text) {
  const cleaned = text
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9\s-]/g, " ")
    .trim()
    .split(/\s+/)
    .filter((w) => w.length > 2 && !["una", "para", "con", "los", "las", "del", "que", "por", "como", "tienda", "creame", "hazme", "quiero", "mi"].includes(w))
    .slice(0, 2)
    .join("-");
  const suffix = Math.random().toString(36).slice(2, 6);
  const base = (cleaned || "mi-tienda").slice(0, 28).replace(/^-+|-+$/g, "");
  return `${base || "tienda"}-${suffix}`;
}

function nameFromPrompt(text) {
  const m = /llamad[ao]\s+["“]?([A-Za-zÁÉÍÓÚÑáéíóúñ0-9\s]{2,36})["”]?/i.exec(text);
  if (m) return m[1].trim().split(/[,.]/)[0].slice(0, 48);
  return "Mi nueva tienda";
}

async function ensureClientAccount() {
  if (state.account?.token && state.account?.providerId) return state.account;
  let u;
  const suffix = Math.random().toString(36).slice(2, 7);
  try {
    u = await api("POST", "/v1/users", { handle: `comerciante_${suffix}`, name: "Comerciante Nuevo" }, null);
  } catch (err) {
    if (err.code === "SIGNUP_DISABLED") {
      throw new Error("El registro automático está desactivado en este servidor (ISYMARKET_DEV_SIGNUP=1).");
    }
    throw err;
  }
  const prov = await api("POST", "/v1/providers", { display_name: "Mi Negocio", kind: "HUMAN" }, u.token);
  state.account = { handle: u.user.handle, name: u.user.name, token: u.token, providerId: prov.id };
  save();
  await refreshBackends();
  renderRail();
  return state.account;
}

function backendOptions() {
  const opts = [];
  for (const b of state.backends) {
    if (b.id === "agy" && Array.isArray(b.models) && b.models.length) {
      for (const spec of b.models) {
        const [slot, model] = spec.includes(":") ? spec.split(":", 2) : ["primary", spec];
        const pretty = AGY_MODEL_SHORT[model] || model;
        opts.push({ value: `agy::${spec}`, label: `AGY · ${slot} (${pretty})` });
      }
    } else if (b.id === "nim" && Array.isArray(b.models) && b.models.length) {
      for (const m of b.models) {
        opts.push({ value: `nim::${m}`, label: m });
      }
    } else {
      opts.push({ value: b.id, label: BACKEND_LABELS[b.id] || b.id });
    }
  }
  return opts;
}

async function refreshBackends() {
  if (!state.account?.token) {
    state.backends = [];
    renderBackends();
    return;
  }
  try {
    const r = await api("GET", "/v1/agent/backends");
    state.backends = r.backends || [];
    const opts = backendOptions();
    if (!opts.some((o) => o.value === state.selectedBackend)) {
      const agyDef = state.backends.find((b) => b.id === "agy");
      const nimDef = state.backends.find((b) => b.id === "nim");
      const pref = (agyDef?.models?.length ? `agy::${agyDef.model || agyDef.models[0]}` : null)
        || (nimDef?.models?.length ? `nim::${nimDef.model || nimDef.models[0]}` : null)
        || opts.find((o) => o.value === "claude-code")?.value
        || opts.find((o) => o.value === "codex")?.value
        || opts[0]?.value
        || "";
      state.selectedBackend = pref;
      save();
    }
  } catch {
    state.backends = [];
  }
  renderBackends();
}

function renderBackends() {
  const sel = $("#backend-select");
  const dot = $("#backend-dot");
  sel.replaceChildren();
  if (!state.account) {
    sel.append(h("option", { value: "" }, "Agente automático"));
    dot.style.background = "var(--ok)";
    return;
  }
  const opts = backendOptions();
  if (!opts.length) {
    sel.append(h("option", { value: "" }, "Sin agente configurado"));
    dot.style.background = "var(--warn)";
    return;
  }
  for (const o of opts) {
    sel.append(h("option", { value: o.value, selected: o.value === state.selectedBackend }, o.label));
  }
  sel.value = state.selectedBackend;
  dot.style.background = "var(--ok)";
}

async function refreshSites() {
  if (!state.account?.token) {
    state.sites = [];
    renderRail();
    return;
  }
  try {
    state.sites = await api("GET", "/v1/sites");
  } catch {
    state.sites = [];
  }
  renderRail();
}

let activeSiteEpoch = 0;
async function loadActiveSite(siteId, openArtifact = false) {
  const epoch = ++activeSiteEpoch;
  if (state.activeSiteId !== siteId || state.editorSiteId !== siteId) {
    state.editorDoc = null; state.editorNonce = null; state.editorSelectedId = null; state.editorSelectedRect = null;
    editorLoadEpoch++;
    const frame = $("#editor-frame"); if (frame) frame.srcdoc = "";
    const bar = $("#editor-floating-bar"); if (bar) bar.hidden = true;
  }
  state.activeSiteId = siteId;
  save();
  if (!siteId || !state.account?.token) {
    state.activeSite = null;
    state.activeVersions = [];
    state.activeOrders = [];
    state.previewUrl = null;
    setArtifactOpen(false);
    renderAll();
    return;
  }
  try {
    const [site, versions, orders, mediaRes, sessions] = await Promise.all([
      api("GET", `/v1/sites/${siteId}`),
      api("GET", `/v1/sites/${siteId}/versions`).catch(() => []),
      api("GET", `/v1/sites/${siteId}/orders`).catch(() => []),
      api("GET", `/v1/sites/${siteId}/media`).catch(() => ({ media: [] })),
      api("GET", `/v1/sites/${siteId}/agent-sessions`).catch(() => []),
    ]);
    let previewUrl = null;
    const activeVersions = Array.isArray(versions) ? versions : [];
    if (site.status === "PUBLISHED") {
      previewUrl = `/s/${site.slug}/?v=${encodeURIComponent(site.published_version_id || Date.now())}`;
    } else if (activeVersions.length) {
      const link = await api("POST", `/v1/sites/${siteId}/versions/${activeVersions[0].id}/preview`, {}).catch(() => null);
      previewUrl = link?.preview_url || null;
    }
    if (epoch !== activeSiteEpoch || state.activeSiteId !== siteId) return;
    state.activeSite = site;
    state.activeVersions = activeVersions;
    state.activeOrders = Array.isArray(orders) ? orders : [];
    state.activeMedia = Array.isArray(mediaRes?.media) ? mediaRes.media : [];
    state.previewUrl = previewUrl;
    if ((!state.threads[siteId] || !state.threads[siteId].length) && Array.isArray(sessions) && sessions.length) {
      const restored = [];
      for (const s of [...sessions].reverse()) {
        restored.push({ role: "user", text: s.task || "" });
        restored.push({
          role: "assistant",
          text: s.result || (s.status === "DONE" ? "Cambios aplicados en el borrador." : `Sesión ${s.status}`),
          backend: s.backend,
          status: String(s.status || "UNKNOWN").toUpperCase(),
          steps: [],
        });
      }
      state.threads[siteId] = restored;
      save();
    } else if (Array.isArray(state.threads[siteId]) && !state.runningSessionId) {
      const hasBackendRunning = Array.isArray(sessions) && sessions.some((s) => s.status === "RUNNING");
      if (!hasBackendRunning) {
        let repaired = false;
        for (const turn of state.threads[siteId]) {
          if (turn.role !== "user" && turn.status === "RUNNING") {
            turn.status = "FAILED";
            turn.error = true;
            if (!turn.text) turn.text = "La sesión no se pudo iniciar o se interrumpió.";
            repaired = true;
          }
        }
        if (repaired) save();
      }
    }
    if (openArtifact && (state.previewUrl || site.status === "PUBLISHED")) {
      setArtifactOpen(true);
    }
  } catch (err) {
    if (epoch !== activeSiteEpoch) return;
    toast("No se pudo cargar la tienda: " + err.message);
  }
  renderAll();
}

function isMobileOverlay() { return window.matchMedia?.("(max-width: 1080px)")?.matches ?? false; }
let railRestoreFocus = null;
let artifactRestoreFocus = null;
function syncInert() {
  const sh = $("#shell");
  const railClosed = sh.dataset.rail === "closed";
  const artifactClosed = sh.dataset.artifact !== "open";
  const rail = $("#rail");
  const artifact = $("#artifact-pane");
  rail.inert = railClosed;
  if (railClosed) rail.setAttribute("aria-hidden", "true");
  else rail.removeAttribute("aria-hidden");
  artifact.inert = artifactClosed;
  if (artifactClosed) artifact.setAttribute("aria-hidden", "true");
  else artifact.removeAttribute("aria-hidden");
  $(".chat-pane").inert = isMobileOverlay() && !artifactClosed;
  $("#rail-backdrop").hidden = !(isMobileOverlay() && !railClosed);
}
function setRail(open, restore = true) {
  const sh = $("#shell");
  if (open) railRestoreFocus = document.activeElement;
  sh.dataset.rail = open ? "open" : "closed";
  syncInert();
  if (!open && restore && railRestoreFocus?.focus) railRestoreFocus.focus();
}
function confirmAction(message) {
  const dialog = $("#confirm-dialog");
  $("#confirm-message").textContent = message;
  if (!dialog?.showModal) return Promise.resolve(window.confirm(message));
  return new Promise((resolve) => {
    const accept = $("#confirm-accept");
    const done = (ok) => { dialog.removeEventListener("close", onClose); resolve(ok); };
    const onClose = () => done(dialog.returnValue === "confirm");
    dialog.addEventListener("close", onClose, { once: true });
    dialog.showModal();
    accept.focus();
  });
}
function setArtifactOpen(open) {
  const shell = $("#shell");
  shell.dataset.artifact = open ? "open" : "closed";
  const btn = $("#toggle-artifact");
  const lbl = $("#toggle-artifact-label");
  btn.hidden = !state.activeSite;
  lbl.textContent = open ? "Ocultar vista previa" : "Ver vista previa";
  if (open) artifactRestoreFocus = document.activeElement;
  syncInert();
  if (!open && artifactRestoreFocus?.focus) artifactRestoreFocus.focus();
}

function renderRail() {
  const list = $("#store-list");
  list.replaceChildren();
  if (!state.sites.length) {
    list.append(h("div", { class: "store-empty" }, "Aún no tienes tiendas. Escribe en el chat para crear la primera."));
  } else {
    for (const s of state.sites) {
      const active = s.id === state.activeSiteId;
      const specName = s.name || (typeof s.spec === "string" ? JSON.parse(s.spec)?.name : s.spec?.name) || s.slug;
      list.append(h("button", {
        class: "store-item" + (active ? " on" : ""),
        title: `/${s.slug}`,
        onclick: () => loadActiveSite(s.id, true),
      },
        h("span", { class: "store-item-name" }, specName),
        h("span", { class: "dot " + (s.status === "PUBLISHED" ? "ok" : "warn"), title: s.status === "PUBLISHED" ? "Publicada" : "Borrador" }),
      ));
    }
  }

  const mode = state.config.payments_mode || "off";
  const dot = $("#pey-dot");
  const lbl = $("#pey-label");
  dot.className = "dot " + (mode === "live" ? "ok" : mode === "fixture" ? "warn" : "");
  lbl.textContent = mode === "live" ? "Pey en vivo (producción)" : mode === "fixture" ? "Pey en modo prueba" : "Cobros desactivados";

  if (state.account) {
    $("#account-handle").textContent = "@" + state.account.handle;
    $("#account-sub").textContent = "Sesión de cliente activa";
  } else {
    $("#account-handle").textContent = "Cliente nuevo";
    $("#account-sub").textContent = "Se crea al primer mensaje";
  }
}

function renderTopbar() {
  const title = $("#thread-title");
  const badge = $("#thread-badge");
  const toggleBtn = $("#toggle-artifact");
  if (!state.activeSite) {
    title.textContent = "Nueva tienda";
    badge.hidden = true;
    toggleBtn.hidden = true;
    return;
  }
  title.textContent = state.activeSite.spec?.name || state.activeSite.slug;
  badge.hidden = false;
  if (state.activeSite.status === "PUBLISHED") {
    badge.textContent = "Publicada";
    badge.className = "pill live";
  } else {
    badge.textContent = "Borrador";
    badge.className = "pill";
  }
  toggleBtn.hidden = false;
}

let pendingMessagesRender = false;
function renderMessages(forceScroll = false) {
  const box = $("#messages");
  const active = document.activeElement;
  if (!forceScroll && active && box.contains(active) && ["SELECT", "INPUT", "TEXTAREA"].includes(active.tagName)) {
    pendingMessagesRender = true;
    active.addEventListener("blur", () => {
      if (pendingMessagesRender) {
        pendingMessagesRender = false;
        renderMessages();
      }
    }, { once: true });
    return;
  }
  pendingMessagesRender = false;
  const nearBottom = box.scrollHeight - box.scrollTop - box.clientHeight < 120;
  const thread = state.activeSiteId ? (state.threads[state.activeSiteId] || []) : [];
  box.replaceChildren();

  if (!thread.length) {
    const facilHref = state.activeSiteId ? `/facil?site=${encodeURIComponent(state.activeSiteId)}` : "/facil";
    box.append(h("div", { class: "welcome" },
      h("h1", {}, "¿Qué tienda vamos a construir hoy?"),
      h("p", {}, "Cuéntame qué vendes en lenguaje normal o usa el asistente guiado paso a paso sin código ni IA."),
      h("div", { class: "inline-card", style: "margin:0 auto 18px;text-align:left;" },
        h("div", {},
          h("strong", {}, "¿Primera vez creando una página?"),
          h("span", {}, "Arma tu tienda en 4 pasos sencillos con fotos, productos, WhatsApp y código QR para imprimir."),
        ),
        h("a", { class: "primary-btn", href: facilHref, style: "text-decoration:none;white-space:nowrap;" }, "Abrir Modo Fácil"),
      ),
      h("div", { class: "starters" }, ...STARTERS.map((st) =>
        h("button", {
          type: "button",
          class: "starter",
          onclick: () => {
            $("#prompt").value = st.prompt;
            autoSizePrompt();
            sendPrompt(st.prompt);
          },
        }, h("strong", {}, st.title), h("span", {}, st.desc)),
      )),
    ));
    return;
  }

  for (const turn of thread) {
    if (turn.role === "user") {
      const kids = [];
      if (turn.photos?.length) {
        kids.push(h("div", { class: "msg-photos" }, ...turn.photos.map((ph) =>
          h("img", { src: ph.url, alt: ph.filename || "Foto subida", loading: "lazy" }),
        )));
      }
      kids.push(h("div", { class: "bubble-user" }, turn.text));
      box.append(h("div", { class: "turn user" }, ...kids));
      continue;
    }

    const parts = [
      h("div", { class: "agent-head" },
        h("span", { class: "agent-avatar" }, "IA"),
        h("span", {}, turn.backend?.startsWith("nim::") ? turn.backend.slice(5) : (BACKEND_LABELS[turn.backend] || turn.backend || "Agente ISyMarket")),
      ),
    ];

    if (turn.steps?.length || turn.status === "RUNNING") {
      const running = turn.status === "RUNNING";
      const label = running
        ? (turn.steps?.length ? `Ejecutando (${turn.steps.length} pasos)…` : "Pensando y preparando herramientas…")
        : `Completado en ${turn.steps.length} ${turn.steps.length === 1 ? "paso" : "pasos"}`;
      const det = h("details", { class: "trace", open: running },
        h("summary", {},
          h("span", { class: "trace-left" },
            running ? h("span", { class: "spinner" }) : h("span", { class: "dot ok" }),
            h("span", {}, label),
          ),
          h("span", {}, running ? "en curso" : "ver pasos"),
        ),
        h("div", { class: "trace-steps" }, ...(turn.steps || []).map((st) =>
          h("div", { class: "trace-step" },
            h("span", {}, TOOL_LABELS[st.tool] || st.tool, " ", h("code", {}, st.tool)),
            h("span", { class: st.ok === false ? "bad" : "ok" }, st.ok === false ? "error" : st.done ? "listo" : "…"),
          ),
        )),
      );
      parts.push(det);
    }

    if (turn.text) {
      parts.push(h("div", { class: "agent-body" + (turn.error ? " err" : "") }, renderMarkdown(turn.text, document)));
    }

    if (turn.templateCards?.length) {
      parts.push(renderChatTemplatePicker(turn));
    }

    if (turn.photoPickers?.length) {
      for (const picker of turn.photoPickers) {
        if (picker?.candidates?.length) parts.push(renderChatPhotoPicker(turn, picker));
      }
    } else if (turn.photoPicker?.candidates?.length) {
      parts.push(renderChatPhotoPicker(turn, turn.photoPicker));
    }

    if (turn.geminiCards?.length || turn.geminiCard?.prompt) {
      parts.push(renderChatGeminiGrid(turn));
    }

    if (turn.builtVersion) {
      parts.push(h("div", { class: "inline-card" },
        h("div", {},
          h("strong", {}, `Vista previa lista (versión ${turn.builtVersion})`),
          h("span", {}, "Ábrela en el panel derecho o publícala cuando estés listo."),
        ),
        h("button", { class: "pill-btn", type: "button", onclick: () => { state.artifactTab = "preview"; setArtifactOpen(true); renderArtifact(); } }, "Abrir vista previa"),
      ));
    }

    box.append(h("div", { class: "turn agent" }, ...parts));
  }

  if (forceScroll || nearBottom) {
    box.scrollTop = box.scrollHeight;
  }
}

function renderArtifact() {
  const site = state.activeSite;
  const stage = $("#frame-stage");
  const frame = $("#preview-frame");
  const empty = $("#frame-empty");
  const shop = $("#shop-view");
  const details = $("#details-view");
  const tplView = $("#templates-view");
  const edView = $("#editor-view");
  const status = $("#artifact-status");
  const pubBtn = $("#publish-btn");
  const rebBtn = $("#rebuild-btn");
  const ext = $("#open-external");
  const vpToggle = $("#viewport-toggle");

  for (const b of $$("[data-art-tab]")) {
    const selected = b.dataset.artTab === state.artifactTab;
    b.classList.toggle("on", selected);
    b.setAttribute("aria-selected", selected ? "true" : "false");
    b.setAttribute("tabindex", selected ? "0" : "-1");
  }
  for (const b of $$("[data-vp]")) b.classList.toggle("on", b.dataset.vp === state.viewport);
  stage.dataset.vp = state.viewport;
  const edStage = $("#editor-stage");
  if (edStage) edStage.dataset.vp = state.viewport;

  if (tplView) tplView.hidden = true;
  if (edView) edView.hidden = true;
  if (shop) shop.hidden = true;

  if (!site) {
    stage.hidden = false;
    details.hidden = true;
    frame.hidden = true;
    empty.hidden = false;
    empty.textContent = "Aquí aparecerá tu tienda en vivo en cuanto el agente genere la primera versión.";
    status.textContent = "Sin tienda activa";
    pubBtn.disabled = true;
    rebBtn.hidden = true;
    ext.hidden = true;
    return;
  }

  const latest = state.activeVersions[0] || null;
  const isPublished = site.status === "PUBLISHED";
  const liveLatest = latest && latest.id === site.published_version_id;

  rebBtn.hidden = false;
  pubBtn.disabled = false;
  pubBtn.textContent = isPublished && liveLatest ? "Publicada" : isPublished ? "Publicar cambios" : "Publicar tienda";
  pubBtn.disabled = Boolean(isPublished && liveLatest);

  status.textContent = isPublished
    ? `Publicada · versión ${site.published_version || latest?.n || 1}`
    : latest
      ? `Borrador v${latest.n} · sin publicar`
      : "Borrador sin compilar";

  if (state.artifactTab === "templates") {
    details.hidden = true;
    if (state.templatePreviewId) {
      stage.hidden = false;
      vpToggle.hidden = false;
      const previewUrl = `/v1/templates/${encodeURIComponent(state.templatePreviewId)}/preview`;
      empty.hidden = true;
      frame.hidden = false;
      ext.hidden = false;
      ext.href = previewUrl;
      if (frame.dataset.src !== previewUrl) {
        frame.dataset.src = previewUrl;
        frame.src = previewUrl;
      }
      tplView.hidden = false;
      tplView.style.flex = "0 0 auto";
      tplView.replaceChildren(
        h("div", { class: "ed-row" },
          h("button", { class: "subtle-btn", onclick: () => { state.templatePreviewId = null; renderArtifact(); } }, "← Volver a plantillas"),
          h("button", { class: "primary-btn", onclick: () => applyTemplateFromUI(state.templatePreviewId) }, "Aplicar esta plantilla al borrador"),
        ),
      );
      return;
    }
    stage.hidden = true;
    vpToggle.hidden = true;
    ext.hidden = true;
    tplView.style.flex = "1 1 0";
    tplView.hidden = false;
    renderTemplatesBrowser();
    return;
  }

  if (state.artifactTab === "editor") {
    stage.hidden = true;
    details.hidden = true;
    vpToggle.hidden = false;
    ext.hidden = true;
    edView.hidden = false;
    loadAndRenderEditor(site.id);
    return;
  }

  if (state.artifactTab === "shop") {
    stage.hidden = true;
    details.hidden = true;
    vpToggle.hidden = true;
    ext.hidden = true;
    shop.hidden = false;
    renderShop(site, isPublished);
    return;
  }

  if (state.artifactTab === "details") {
    stage.hidden = true;
    vpToggle.hidden = true;
    details.hidden = false;
    ext.hidden = !isPublished;
    if (isPublished) ext.href = `/s/${site.slug}/`;
    renderDetails(site);
    return;
  }

  details.hidden = true;
  stage.hidden = false;
  vpToggle.hidden = false;

  const targetUrl = state.previewUrl;

  if (!targetUrl) {
    frame.hidden = true;
    empty.hidden = false;
    empty.textContent = "Aún no hay una vista previa compilada. Pídele al agente que la compile o haz clic en Recompilar.";
    ext.hidden = true;
    return;
  }

  empty.hidden = true;
  frame.hidden = false;
  ext.hidden = false;
  ext.href = targetUrl;
  if (frame.dataset.src !== targetUrl) {
    frame.dataset.src = targetUrl;
    frame.src = targetUrl;
  }
}

function renderShop(site, isPublished) {
  const box = $("#shop-view");
  if (!box) return;
  const storeUrl = `/tienda/${encodeURIComponent(String(site.slug || ""))}`;
  const paymentMode = state.config?.payments_mode === "live" ? "Pagos en vivo" : "Modo demo de cobro";
  const action = isPublished
    ? h("a", {
        class: "shop-open-link",
        href: storeUrl,
        target: "_blank",
        rel: "noopener noreferrer",
      }, "Abrir tienda y cobro en nueva pestaña ↗")
    : h("span", { class: "shop-disabled-link" }, "Publica la tienda para habilitar el cobro público.");
  const copy = isPublished
    ? h("button", {
        type: "button",
        class: "ghost-btn",
        onclick: async (e) => {
          try {
            await navigator.clipboard.writeText(new URL(storeUrl, location.origin).href);
            e.currentTarget.textContent = "URL copiada";
            setTimeout(() => { e.currentTarget.textContent = "Copiar URL"; }, 1600);
          } catch {
            toast("No se pudo copiar la URL automáticamente.");
          }
        },
      }, "Copiar URL")
    : null;
  box.replaceChildren(
    h("div", { class: "shop-card" },
      h("div", { class: "shop-card-icon", "aria-hidden": "true" }, "$"),
      h("div", { class: "shop-card-content" },
        h("span", { class: "shop-eyebrow" }, "TIENDA PÚBLICA"),
        h("h2", {}, "Tienda y cobro"),
        h("p", {}, isPublished
          ? "La tienda publicada abre fuera de la vista previa aislada para que el carrito y Pey funcionen con normalidad."
          : "La tienda y el checkout se habilitan al publicar una versión del borrador."),
        h("div", { class: "shop-meta" },
          h("span", { class: "pill" }, paymentMode),
          h("code", {}, storeUrl),
        ),
        h("div", { class: "shop-actions" }, action, copy),
      ),
    ),
  );
}

function renderDetails(site) {
  const box = $("#details-view");
  const prods = site.products || [];
  const apiBase = location.origin;

  const prodRows = prods.length
    ? prods.map((p) => h("div", { class: "detail-row" },
      h("div", {}, h("strong", {}, p.name), h("div", { class: "detail-muted" }, `${p.sku} · ${p.category || "General"}`)),
      h("strong", {}, mxn(p.price_cents)),
    ))
    : [h("div", { class: "detail-muted" }, "Sin productos todavía.")];

  const verRows = state.activeVersions.length
    ? state.activeVersions.slice(0, 6).map((v) => h("div", { class: "detail-row" },
      h("div", {},
        h("strong", {}, `Versión ${v.n}`),
        h("div", { class: "detail-muted" }, v.live ? "Activa ahora" : new Date(v.created_at).toLocaleString("es-MX")),
      ),
      v.live
        ? h("span", { class: "pill live" }, "En vivo")
        : h("button", { class: "subtle-btn", onclick: () => publishVersion(v.id) }, "Activar"),
    ))
    : [h("div", { class: "detail-muted" }, "Aún no se ha compilado ninguna versión.")];

  const ordRows = state.activeOrders.length
    ? state.activeOrders.slice(0, 8).map((o) => h("div", { class: "detail-row" },
      h("div", {},
        h("strong", {}, `Pedido ${o.id.slice(-8)}`),
        h("div", { class: "detail-muted" }, `${o.status} · ${new Date(o.created_at).toLocaleTimeString("es-MX")}`),
      ),
      h("strong", {}, mxn(o.total_cents)),
    ))
    : [h("div", { class: "detail-muted" }, "Sin pedidos todavía.")];

  const snippet = `<script src="${apiBase}/peyhost.js"></script>\n<script>\n  PeyHost.checkout({\n    api: "${apiBase}",\n    slug: "${site.slug}",\n    items: [{ sku: "${prods[0]?.sku || "SKU-1"}", qty: 1 }],\n    method: "LINK",\n    redirect: true\n  });\n</script>`;

  const caps = state.capabilities;
  const avail = (v) => (v === "available" ? "Disponible" : v === "demo" ? "Modo demo" : v === "live" ? "En vivo" : "No disponible aún");
  const capRows = caps
    ? [
        ["Pagos", `${caps.payments.provider} (${caps.payments.status})`],
        ["Carrito y cotizador MXN", caps.framework?.public_quote_endpoint ? "Disponible (/quote + /orders)" : "Disponible al publicar"],
        ["Selector de tallas/variantes", avail(caps.storefront?.product_variants_selector)],
        ["Envíos y recolección", avail(caps.storefront?.shipping_and_delivery)],
        ["Adjuntar fotos en chat", avail(caps.catalog_and_assets?.chat_file_attachments)],
        ["Perfiles de framework", (caps.framework?.profiles || ["editorial", "storefront", "spa", "showcase_3d"]).join(", ")],
        ["Componentes SDK", `${caps.framework?.registered_components ?? state.frameworkComponents.length} registrados`],
        ["MCP Commerce HTTP", caps.framework?.commerce_mcp_endpoint || "/mcp/commerce"],
        ["Dominios propios", avail(caps.hosting?.custom_domains)],
      ].map(([k, v]) => h("div", { class: "detail-row" }, h("span", { class: "detail-muted" }, k), h("strong", {}, v)))
    : [];

  box.replaceChildren(
    h("div", { class: "detail-box" }, h("h3", {}, `Catálogo (${prods.length})`), h("div", { class: "detail-list" }, ...prodRows)),
    h("div", { class: "detail-box" }, h("h3", {}, "Versiones"), h("div", { class: "detail-list" }, ...verRows)),
    h("div", { class: "detail-box" }, h("h3", {}, `Pedidos recientes (${state.activeOrders.length})`), h("div", { class: "detail-list" }, ...ordRows)),
    ...(capRows.length ? [h("div", { class: "detail-box" }, h("h3", {}, "Capacidades reales de este servidor"), h("div", { class: "detail-list" }, ...capRows))] : []),
    h("div", { class: "detail-box" },
      h("h3", {}, "Conectar desde Netlify (PeyHost)"),
      h("div", { class: "detail-muted", style: "margin-bottom:8px" }, "Pega esto en cualquier página estática alojada en Netlify para cobrar directo contra tu PeyHost sin exponer llaves."),
      h("div", { class: "code-block" }, snippet),
    ),
  );
}

function renderAll() {
  renderRail();
  renderTopbar();
  renderMessages();
  renderArtifact();
}

function setRunningUI(running) {
  $("#send-btn").disabled = running || state.isSubmitting;
  $("#stop-btn").hidden = !running;
  $("#stop-btn").textContent = running ? "Deteniendo…" : "Detener";
}

function renderAttachStrip() {
  const strip = $("#attach-strip");
  if (!strip) return;
  if (!state.pendingFiles.length) {
    strip.hidden = true;
    strip.replaceChildren();
    return;
  }
  strip.hidden = false;
  strip.replaceChildren(
    ...state.pendingFiles.map((item, idx) =>
      h("div", { class: "attach-chip" },
        h("img", { src: item.previewUrl, alt: item.file.name }),
        h("span", {}, item.file.name),
        h("button", {
          type: "button",
          "aria-label": "Quitar " + item.file.name,
          onclick: () => {
            URL.revokeObjectURL(item.previewUrl);
            state.pendingFiles.splice(idx, 1);
            renderAttachStrip();
          },
        }, "×"),
      ),
    ),
  );
}

function addPendingFiles(fileList) {
  const allowed = new Set(["image/png", "image/jpeg", "image/webp"]);
  for (const file of [...fileList]) {
    if (state.pendingFiles.length >= 6) {
      toast("Máximo 6 fotos por mensaje.");
      break;
    }
    if (!allowed.has(file.type)) {
      toast("Solo se permiten fotos PNG, JPG o WebP.");
      continue;
    }
    if (file.size > 5 * 1024 * 1024) {
      toast(`${file.name} supera el límite de 5 MB.`);
      continue;
    }
    state.pendingFiles.push({ file, previewUrl: URL.createObjectURL(file) });
  }
  renderAttachStrip();
}

async function uploadPendingFiles(siteId) {
  const uploaded = [];
  const files = state.pendingFiles.splice(0);
  renderAttachStrip();
  for (const item of files) {
    URL.revokeObjectURL(item.previewUrl);
    const fd = new FormData();
    fd.append("file", item.file, item.file.name);
    const headers = {};
    if (state.account?.token) headers.authorization = `Bearer ${state.account.token}`;
    const res = await fetch(`/v1/sites/${siteId}/media`, { method: "POST", headers, body: fd });
    const j = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(j.error?.message || `Error al subir ${item.file.name}`);
    uploaded.push({ id: j.id, url: j.url, filename: j.filename });
  }
  return uploaded;
}

async function sendPrompt(rawText) {
  const hasPhotos = state.pendingFiles.length > 0;
  const text = rawText.trim() || (hasPhotos ? "Subí estas fotos para usarlas en mi tienda." : "");
  if (!text || state.runningSessionId || state.isSubmitting) return;
  state.isSubmitting = true;

  $("#prompt").value = "";
  autoSizePrompt();
  setRunningUI(true);
  let agentTurn = null;

  try {
    const acct = await ensureClientAccount();
    if (!state.backends.length) await refreshBackends();
    if (!state.selectedBackend) {
      throw new Error("No hay ningún motor de agente activo en este servidor.");
    }

    // First message with no active store: create a fresh draft store automatically
    let siteId = state.activeSiteId;
    if (!siteId) {
      const slug = slugFromPrompt(text);
      const name = nameFromPrompt(text);
      const created = await api("POST", "/v1/sites", {
        provider_id: acct.providerId,
        slug,
        name,
        tagline: "Creada con ISyMarket Studio",
      });
      siteId = created.id;
      state.activeSiteId = siteId;
      state.activeSite = created;
      await refreshSites();
    }

    const uploadedPhotos = hasPhotos ? await uploadPendingFiles(siteId) : [];
    const agentTask = uploadedPhotos.length
      ? `${text}\n\n[Fotos subidas por el comerciante (puedes usarlas en productos o logo):\n${uploadedPhotos.map((p) => `- ${p.filename}: ${p.url}`).join("\n")}\n]`
      : text;

    const thread = (state.threads[siteId] ||= []);
    thread.push({ role: "user", text, ...(uploadedPhotos.length ? { photos: uploadedPhotos } : {}) });
    agentTurn = {
      role: "agent",
      backend: state.selectedBackend,
      status: "RUNNING",
      steps: [],
      text: "",
      error: false,
      builtVersion: null,
    };
    thread.push(agentTurn);
    save();
    renderAll();
    renderMessages(true);

    const isNimModel = state.selectedBackend.startsWith("nim::");
    const isAgyModel = state.selectedBackend.startsWith("agy::");
    const sess = await api("POST", `/v1/sites/${siteId}/agent-sessions`, {
      backend: isNimModel ? "nim" : isAgyModel ? "agy" : state.selectedBackend,
      ...(isNimModel ? { model: state.selectedBackend.slice(5) } : {}),
      ...(isAgyModel ? { model: state.selectedBackend.slice(5) } : {}),
      task: agentTask.slice(0, 1950),
    });
    state.runningSessionId = sess.id;
    let after = 0;

    const poll = async () => {
      try {
        const s = await api("GET", `/v1/agent-sessions/${sess.id}?after=${after}`);
        const hadEvents = (s.events?.length || 0) > 0;
        for (const ev of s.events || []) {
          after = Math.max(after, ev.seq);
          if (ev.kind === "tool_call") {
            agentTurn.steps.push({ tool: ev.data?.name || "herramienta", done: false, ok: true });
          } else if (ev.kind === "tool_result") {
            const last = [...agentTurn.steps].reverse().find((x) => !x.done);
            if (last) {
              last.done = true;
              last.ok = ev.data?.ok !== false;
            }
            const rawName = String(ev.data?.name || last?.tool || "").replace(/^mcp__[^_]+__/, "");
            let parsedResult = ev.data?.result;
            if (Array.isArray(parsedResult) && parsedResult[0]?.text) {
              try { parsedResult = JSON.parse(parsedResult.map((x) => x.text || "").join("")); } catch {}
            } else if (typeof parsedResult === "string" && parsedResult.trim().startsWith("{")) {
              try { parsedResult = JSON.parse(parsedResult); } catch {}
            }
            if ((rawName === "site_build_preview" || rawName === "site_build_version" || rawName === "isymarket_design" || rawName === "studio_orchestrate") && ev.data?.ok !== false) {
              agentTurn.builtVersion = parsedResult?.n || "nueva";
              const f = $("#preview-frame");
              if (f) f.dataset.src = "";
            }
            if ((rawName === "site_recommend_templates" || rawName === "site_list_templates") && ev.data?.ok !== false) {
              const list = (parsedResult?.templates || []).filter((t) => t.status === "PUBLISHED").slice(0, 6);
              if (list.length) agentTurn.templateCards = list;
            }
            if ((rawName === "assets.suggest_external_prompt" || rawName === "assets_suggest_external_prompt" || rawName === "studio_orchestrate") && ev.data?.ok !== false && (parsedResult?.items?.length || parsedResult?.prompt)) {
              const incoming = Array.isArray(parsedResult.items) && parsedResult.items.length
                ? parsedResult.items
                : [parsedResult];
              agentTurn.geminiCards ||= [];
              for (const item of incoming) {
                if (!item?.prompt) continue;
                const key = `${item.target_sku || item.target_role || ""}::${item.title || ""}`;
                const existing = agentTurn.geminiCards.find((c) => `${c.targetSku || c.targetRole || ""}::${c.title || ""}` === key);
                if (existing) {
                  existing.prompt = item.prompt;
                } else {
                  agentTurn.geminiCards.push({
                    id: `gem_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
                    prompt: item.prompt,
                    title: item.title || "Imagen con tu cuenta de Gemini",
                    url: item.url || parsedResult.url || "https://gemini.google.com/app",
                    targetSku: item.target_sku || null,
                    targetRole: item.target_role || "product",
                    selectedTarget: null,
                    pendingDataUrl: null,
                    pendingFilename: null,
                    appliedUrl: null,
                    appliedTarget: null,
                  });
                }
              }
            }
            if ((rawName === "assets.search_candidates" || rawName === "assets_search_candidates" || rawName === "assets.generate_image" || rawName === "assets_generate_image") && ev.data?.ok !== false) {
              const cands = (parsedResult?.candidates || []).slice(0, 8);
              if (cands.length) {
                const query = parsedResult?.query || parsedResult?.target?.name || "";
                const targetSku = parsedResult?.target_sku || null;
                const targetRole = parsedResult?.target_role || null;
                agentTurn.photoPickers ||= [];
                const groupKey = targetSku || targetRole || query || "general";
                const existing = agentTurn.photoPickers.find((p) => (p.targetSku || p.targetRole || p.query || "general") === groupKey);
                if (existing) {
                  existing.candidates = rawName.includes("generate_image") ? [...cands, ...existing.candidates].slice(0, 8) : cands;
                  existing.query = query || existing.query;
                } else {
                  agentTurn.photoPickers.push({
                    query,
                    targetSku,
                    targetRole,
                    candidates: cands,
                    assigned: {},
                  });
                }
                agentTurn.photoPicker = agentTurn.photoPickers[agentTurn.photoPickers.length - 1];
              }
            }
          } else if (ev.kind === "assistant" && ev.data?.text) {
            agentTurn.text = ev.data.text;
          }
        }

        if (s.status !== "RUNNING") {
          clearInterval(state.pollTimer);
          state.pollTimer = null;
          state.runningSessionId = null;
          state.isSubmitting = false;
          agentTurn.status = String(s.status || "UNKNOWN").toUpperCase();
          if (s.status === "DONE" || s.status === "SUCCEEDED") {
            if (!agentTurn.text) agentTurn.text = s.result || "Listo, actualicé tu tienda.";
          } else if (s.status === "CANCELLED") {
            agentTurn.text = agentTurn.text || "Sesión detenida.";
          } else {
            agentTurn.error = true;
            agentTurn.text = s.result || s.error || "El agente terminó con un error.";
          }
          setRunningUI(false);
          save();
          await refreshSites();
          await loadActiveSite(siteId, true);
          return;
        }
        if (hadEvents) renderMessages();
      } catch (err) {
        clearInterval(state.pollTimer);
        state.pollTimer = null;
        state.runningSessionId = null;
        state.isSubmitting = false;
        agentTurn.status = "FAILED";
        agentTurn.error = true;
        agentTurn.text = err.message;
        setRunningUI(false);
        save();
        renderMessages();
      }
    };

    state.pollTimer = setInterval(poll, 700);
    await poll();
  } catch (err) {
    if (agentTurn && agentTurn.status === "RUNNING") {
      agentTurn.status = "FAILED";
      agentTurn.error = true;
      agentTurn.text = err?.message || "No se pudo iniciar la sesión del agente.";
      save();
      renderMessages();
    }
    state.isSubmitting = false;
    setRunningUI(false);
    toast(err.message);
  }
}

async function publishVersion(versionId) {
  if (!state.activeSiteId) return;
  if (!await confirmAction("Publicar esta versión hará visible la tienda. ¿Quieres continuar?")) return;
  try {
    const body = versionId ? { version_id: versionId } : {};
    await api("POST", `/v1/sites/${state.activeSiteId}/publish`, body);
    toast("Tienda publicada");
    await refreshSites();
    await loadActiveSite(state.activeSiteId, true);
  } catch (err) {
    toast("No se pudo publicar: " + err.message);
  }
}

async function rebuildVersion() {
  if (!state.activeSiteId) return;
  try {
    await api("POST", `/v1/sites/${state.activeSiteId}/versions`, {});
    toast("Vista previa compilada");
    await loadActiveSite(state.activeSiteId, true);
  } catch (err) {
    toast("Error al compilar: " + err.message);
  }
}

function autoSizePrompt() {
  const ta = $("#prompt");
  ta.style.height = "auto";
  ta.style.height = Math.min(180, Math.max(26, ta.scrollHeight)) + "px";
}

function wireEvents() {
  const ta = $("#prompt");
  ta.addEventListener("input", autoSizePrompt);
  ta.addEventListener("keydown", (e) => {
    if (e.key === "Enter" && !e.shiftKey && !e.isComposing) {
      e.preventDefault();
      sendPrompt(ta.value);
    }
  });
  $("#composer").addEventListener("submit", (e) => {
    e.preventDefault();
    sendPrompt(ta.value);
  });
  $("#attach-btn")?.addEventListener("click", () => $("#photo-input")?.click());
  $("#photo-input")?.addEventListener("change", (e) => {
    if (e.target.files?.length) addPendingFiles(e.target.files);
    e.target.value = "";
  });
  ta.addEventListener("paste", (e) => {
    const imgs = [...(e.clipboardData?.files || [])].filter((f) => f.type.startsWith("image/"));
    if (imgs.length) addPendingFiles(imgs);
  });
  $("#stop-btn").addEventListener("click", async () => {
    if (!state.runningSessionId) return;
    await api("POST", `/v1/agent-sessions/${state.runningSessionId}/cancel`, {}).catch(() => {});
  });
  $("#backend-select").addEventListener("change", (e) => {
    state.selectedBackend = e.target.value;
    save();
  });
  $("#new-store-btn").addEventListener("click", () => {
    state.activeSiteId = null;
    state.activeSite = null;
    state.activeVersions = [];
    state.activeOrders = [];
    state.previewUrl = null;
    save();
    setArtifactOpen(false);
    renderAll();
    $("#prompt").focus();
  });
  $("#reset-client-btn").addEventListener("click", async () => {
    if (state.runningSessionId) return toast("Detén la sesión actual antes de reiniciar.");
    if (!await confirmAction("Se borrará la sesión local y empezarás como cliente nuevo. ¿Continuar?")) return;
    localStorage.removeItem(STORE_KEY);
    state.account = null;
    state.sites = [];
    state.activeSiteId = null;
    state.activeSite = null;
    state.activeVersions = [];
    state.activeOrders = [];
    state.previewUrl = null;
    state.threads = {};
    setArtifactOpen(false);
    renderBackends();
    renderAll();
    toast("Listo: ahora simulas un cliente nuevo desde cero.");
    $("#prompt").focus();
  });
  $("#close-rail").addEventListener("click", () => setRail(false));
  $("#rail-backdrop").addEventListener("click", () => setRail(false));
  $("#open-rail").addEventListener("click", () => {
    const sh = $("#shell");
    setRail(sh.dataset.rail === "closed");
  });
  $("#toggle-artifact").addEventListener("click", () => {
    const open = $("#shell").dataset.artifact !== "open";
    setArtifactOpen(open);
    if (open) renderArtifact();
  });
  $("#close-artifact").addEventListener("click", () => setArtifactOpen(false));
  window.addEventListener("keydown", (e) => { if (e.key === "Escape") { if (isMobileOverlay() && $("#shell").dataset.artifact === "open") setArtifactOpen(false); else if (isMobileOverlay() && $("#shell").dataset.rail === "open") setRail(false); } });
  window.matchMedia?.("(max-width: 1080px)")?.addEventListener("change", syncInert);
  for (const b of $$("[data-art-tab]")) {
    b.addEventListener("click", () => {
      state.artifactTab = b.dataset.artTab;
      renderArtifact();
    });
    b.addEventListener("keydown", (e) => {
      const tabs = $$("[data-art-tab]");
      const index = tabs.indexOf(b);
      const next = e.key === "ArrowRight" || e.key === "ArrowDown"
        ? (index + 1) % tabs.length
        : e.key === "ArrowLeft" || e.key === "ArrowUp"
          ? (index - 1 + tabs.length) % tabs.length
          : e.key === "Home"
            ? 0
            : e.key === "End"
              ? tabs.length - 1
              : -1;
      if (next < 0) return;
      e.preventDefault();
      tabs[next].focus();
      state.artifactTab = tabs[next].dataset.artTab;
      renderArtifact();
    });
  }
  for (const b of $$("[data-vp]")) {
    b.addEventListener("click", () => {
      state.viewport = b.dataset.vp;
      renderArtifact();
      if (state.artifactTab === "editor" && state.editorDoc) {
        renderEditorInspector();
        renderEditorFloatingBar();
      }
    });
  }
  $("#publish-btn").addEventListener("click", () => publishVersion(null));
  $("#rebuild-btn").addEventListener("click", () => rebuildVersion());

  // Validated postMessage tactile bridge from sandboxed editor iframe (no allow-same-origin)
  window.addEventListener("message", (e) => {
    const edFrame = $("#editor-frame");
    if (!edFrame || e.source !== edFrame.contentWindow || e.origin !== "null" || state.editorSiteId !== state.activeSiteId) return;
    const d = e.data;
    if (!d || typeof d !== "object" || !state.editorNonce || d.nonce !== state.editorNonce) return;
    if (!Number.isSafeInteger(d.sequence) || d.sequence <= state.editorSequence) return;
    state.editorSequence = d.sequence;
    const validRect = (r) => r && [r.x, r.y, r.w, r.h].every(v => typeof v === "number" && Number.isFinite(v) && Math.abs(v) <= 1e7) && r.w >= 0 && r.h >= 0;
    if (d.rect && !validRect(d.rect)) return;
    if (d.type === "isymarket.editor.history" && ["undo", "redo"].includes(d.direction)) {
      undoRedoEditor(d.direction); return;
    }
    if (!state.editorDoc || !findNodeInTree(state.editorDoc.document.root, d.nodeId)) return;
    if (d.type === "isymarket.editor.select" && typeof d.nodeId === "string") {
      state.editorSelectedId = d.nodeId;
      state.editorSelectedRect = d.rect || null;
      renderEditorInspector();
      renderEditorFloatingBar();
    } else if (d.type === "isymarket.editor.rect" && typeof d.nodeId === "string" && d.nodeId === state.editorSelectedId) {
      state.editorSelectedRect = d.rect || null;
      positionEditorFloatingBar();
    } else if (d.type === "isymarket.editor.drop_move" && typeof d.nodeId === "string" && typeof d.targetId === "string") {
      const root = state.editorDoc?.document?.root;
      const src = root ? findNodeInTree(root, d.nodeId) : null;
      const dst = root ? findNodeInTree(root, d.targetId) : null;
      if (src?.parent && dst?.parent && src.parent.id === dst.parent.id) {
        let toIndex = d.position === "before" ? dst.index : dst.index + 1;
        if (src.index < toIndex) toIndex--;
        if (toIndex !== src.index) {
          applyEditorOp([{ op: "node.move", node_id: d.nodeId, target_parent_id: dst.parent.id, index: Math.max(0, toIndex) }]);
        }
      }
    } else if (d.type === "isymarket.editor.inline_text" && typeof d.nodeId === "string" && typeof d.field === "string" && typeof d.value === "string") {
      applyEditorOp([{ op: "node.set_text", node_id: d.nodeId, field: d.field, value: d.value }]);
    }
  });

  // Keyboard Undo/Redo inside Visual Editor tab
  window.addEventListener("keydown", (e) => {
    if (state.artifactTab !== "editor" || !state.activeSiteId || e.target.closest?.("input,textarea,select,[contenteditable]")) return;
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z" && !e.shiftKey) {
      e.preventDefault();
      undoRedoEditor("undo");
    } else if ((e.ctrlKey || e.metaKey) && (e.key.toLowerCase() === "y" || (e.key.toLowerCase() === "z" && e.shiftKey))) {
      e.preventDefault();
      undoRedoEditor("redo");
    }
  });
}

async function renderTemplatesBrowser() {
  const box = $("#templates-view");
  if (!box) return;
  if (!state.templatesCatalog) {
    box.replaceChildren(h("div", { class: "detail-muted" }, "Cargando catálogo de plantillas…"));
    try {
      state.templatesCatalog = await api("GET", "/v1/templates?limit=50", undefined, null);
    } catch (err) {
      box.replaceChildren(h("div", { class: "detail-muted" }, "Error cargando plantillas: " + err.message));
      return;
    }
  }
  const cat = state.templatesCatalog;
  const ready = (cat.templates || []).filter((t) => t.status === "PUBLISHED");
  const fixtures = (cat.templates || []).filter((t) => t.status === "TECHNICAL_FIXTURE");
  const reserved = (cat.templates || []).filter((t) => t.status === "RESERVED");

  const cardFor = (t) => h("div", { class: "tpl-card" + (t.status === "RESERVED" ? " reserved" : "") },
    ...(t.status !== "RESERVED" ? [h("button", { class: "tpl-preview-thumb", "aria-label": "Previsualizar " + t.title, onclick: () => { state.templatePreviewId = t.id; renderArtifact(); } },
      h("img", { src: `/v1/templates/${encodeURIComponent(t.id)}/thumbnail/desktop`, alt: "Vista previa de " + t.title, loading: "lazy" }))] : []),
    h("div", { class: "ed-row" },
      h("span", { class: "tpl-tag" }, t.sector),
      h("span", { class: "tpl-tag" }, t.status === "TECHNICAL_FIXTURE" ? "Fixture técnico" : t.status === "PUBLISHED" ? "Publicada" : "Reservada"),
    ),
    h("h4", {}, t.title),
    h("p", {}, t.description),
    h("div", { class: "tpl-tags" }, ...(t.aesthetic_tags || []).slice(0, 4).map((tg) => h("span", { class: "tpl-tag" }, tg))),
    t.status !== "RESERVED"
      ? h("div", { class: "tpl-actions" },
          h("button", { class: "subtle-btn", onclick: () => { state.templatePreviewId = t.id; renderArtifact(); } }, "Previsualizar"),
          h("button", { class: "primary-btn", onclick: () => applyTemplateFromUI(t.id) }, "Aplicar"),
        )
      : h("div", { class: "detail-muted" }, `Slot ${t.id} · pendiente de diseño`),
  );

  box.replaceChildren(
    h("div", { class: "detail-box" },
      h("h3", {}, `Disponibles para aplicar (${ready.length})`),
      h("div", { class: "detail-muted" }, "Aplicar una plantilla actualiza solo el borrador visual sin modificar productos, precios, variantes ni envíos."),
      h("div", { class: "tpl-grid", style: "margin-top:10px" }, ...ready.map(cardFor)),
    ),
    ...(reserved.length ? [h("div", { class: "detail-box" },
      h("h3", {}, `Slots pendientes (${reserved.length})`),
      h("div", { class: "tpl-grid", style: "margin-top:10px" }, ...reserved.map(cardFor)),
    )] : []),
    ...(fixtures.length ? [h("details", { class: "detail-box" },
      h("summary", {}, `Fixtures técnicas (${fixtures.length})`),
      h("div", { class: "tpl-grid", style: "margin-top:10px" }, ...fixtures.map(cardFor)),
    )] : []),
  );
}

async function applyTemplateFromUI(templateId, openTab = "editor") {
  if (!state.activeSiteId || !templateId) return false;
  try {
    const doc = await api("GET", `/v1/sites/${state.activeSiteId}/document`);
    await api("POST", `/v1/sites/${state.activeSiteId}/templates/apply`, {
      template_id: templateId,
      expected_revision: doc.revision,
    });
    await api("POST", `/v1/sites/${state.activeSiteId}/versions`, {});
    state.templatePreviewId = null;
    state.editorDoc = null;
    const f = $("#preview-frame");
    if (f) f.dataset.src = "";
    toast("Plantilla aplicada al borrador (productos y precios intactos)");
    await loadActiveSite(state.activeSiteId, true);
    state.artifactTab = openTab;
    setArtifactOpen(true);
    renderArtifact();
    return true;
  } catch (err) {
    toast("No se pudo aplicar: " + err.message);
    return false;
  }
}

function renderChatTemplatePicker(turn) {
  if (turn.appliedTemplateId && !turn.templatesExpanded) {
    const chosenTpl = turn.templateCards.find((t) => t.id === turn.appliedTemplateId);
    return h("div", { class: "inline-card" },
      h("div", {},
        h("strong", {}, `✓ Plantilla aplicada: ${chosenTpl?.title || turn.appliedTemplateId}`),
        h("span", {}, "Vista previa actualizada con tus productos y precios intactos."),
      ),
      h("div", { class: "ed-row" },
        h("button", {
          type: "button",
          class: "subtle-btn",
          onclick: () => { turn.templatesExpanded = true; renderMessages(); },
        }, "Cambiar"),
        h("button", {
          type: "button",
          class: "pill-btn",
          onclick: () => { state.artifactTab = "preview"; setArtifactOpen(true); renderArtifact(); },
        }, "Ver vista previa"),
      ),
    );
  }
  return h("div", { class: "chat-picker" },
    h("div", { class: "chat-picker-head" },
      h("div", {},
        h("strong", {}, "Plantillas recomendadas para tu tienda"),
        h("span", {}, "Haz clic para previsualizar o elegir sin copiar códigos."),
      ),
      h("button", {
        type: "button",
        class: "subtle-btn",
        onclick: () => {
          state.templatePreviewId = null;
          state.artifactTab = "templates";
          setArtifactOpen(true);
          renderArtifact();
        },
      }, "Ver las 20"),
    ),
    h("div", { class: "chat-tpl-grid" }, ...turn.templateCards.map((t) => {
      const chosen = turn.appliedTemplateId === t.id;
      return h("div", { class: "chat-tpl-card" + (chosen ? " chosen" : "") },
        h("button", {
          type: "button",
          class: "tpl-preview-thumb",
          "aria-label": "Previsualizar " + t.title,
          onclick: () => {
            state.templatePreviewId = t.id;
            state.artifactTab = "templates";
            setArtifactOpen(true);
            renderArtifact();
          },
        }, h("img", { src: t.thumbnail_url || `/v1/templates/${encodeURIComponent(t.id)}/thumbnail/desktop`, alt: "Vista previa de " + t.title, loading: "lazy" })),
        h("div", { class: "chat-tpl-meta" },
          h("span", { class: "tpl-tag" }, t.sector),
          h("strong", {}, t.title),
          h("p", {}, t.description || ""),
        ),
        h("div", { class: "tpl-actions" },
          h("button", {
            type: "button",
            class: "subtle-btn",
            onclick: () => {
              state.templatePreviewId = t.id;
              state.artifactTab = "templates";
              setArtifactOpen(true);
              renderArtifact();
            },
          }, "Previsualizar"),
          h("button", {
            type: "button",
            class: chosen ? "subtle-btn" : "primary-btn",
            onclick: async () => {
              const ok = await applyTemplateFromUI(t.id, "preview");
              if (ok) {
                turn.appliedTemplateId = t.id;
                turn.templatesExpanded = false;
                save();
                renderMessages();
              }
            },
          }, chosen ? "✓ Elegida" : "Elegir"),
        ),
      );
    })),
  );
}

async function applyLicensedPhotoFromUI(candidate, targetValue, turn) {
  if (!state.activeSiteId || !candidate?.publishable) return false;
  const siteId = state.activeSiteId;
  try {
    const isLocalMedia = Boolean(candidate.local_media) || String(candidate.source_url || "").startsWith("/media/");
    let finalUrl = candidate.source_url;
    let regId = null;

    if (!isLocalMedia) {
      const reg = await api("POST", `/v1/sites/${siteId}/assets`, {
        source_kind: candidate.source_kind,
        source_url: candidate.source_url,
        license_code: candidate.license_code,
        license_url: candidate.license_url || "",
        author: candidate.author || "",
        attribution_text: candidate.attribution_text || "",
        commercial_use: candidate.commercial_use !== false,
        modifications_allowed: candidate.modifications_allowed !== false,
        cache_allowed: candidate.cache_allowed !== false,
        third_party_brand_risk: Boolean(candidate.third_party_brand_risk),
        match_kind: candidate.match_kind || "ILLUSTRATIVE",
        alt_text: candidate.alt_text || candidate.title || "",
        evidence: candidate.evidence || {},
      });
      await api("POST", `/v1/sites/${siteId}/assets/${encodeURIComponent(reg.id)}/approve`, {});
      finalUrl = reg.source_url;
      regId = reg.id;
    }

    if (targetValue === "__logo__") {
      await api("PATCH", `/v1/sites/${siteId}`, { logo_url: finalUrl });
    } else if (targetValue === "__hero__") {
      const doc = await api("GET", `/v1/sites/${siteId}/document`);
      const findHero = (n) => (n?.type === "hero" ? n.id : (n?.children || []).map(findHero).find(Boolean));
      const heroId = findHero(doc?.document?.root);
      if (!heroId) throw new Error("No se encontró el bloque de portada en este borrador");
      await api("POST", `/v1/sites/${siteId}/document/patch`, {
        expected_revision: doc.revision,
        ops: [{ op: "node.set_asset", node_id: heroId, role: "hero", url: finalUrl, alt: candidate.alt_text || candidate.title || "Portada" }],
      });
    } else if (targetValue) {
      let assignedViaOffer = false;
      if (regId) {
        try {
          await api("POST", `/v1/sites/${siteId}/assets/assign`, { sku: targetValue, asset_id: regId });
          assignedViaOffer = true;
        } catch {
          assignedViaOffer = false;
        }
      }
      if (!assignedViaOffer) {
        const fresh = await api("GET", `/v1/sites/${siteId}`);
        const prods = (fresh.products || []).map((p) => (p.sku === targetValue ? { ...p, image_url: finalUrl } : p));
        await api("POST", `/v1/sites/${siteId}/products`, { products: prods });
      }
    }

    await api("POST", `/v1/sites/${siteId}/versions`, {});
    const f = $("#preview-frame");
    if (f) f.dataset.src = "";
    turn.photoPicker.assigned = { ...(turn.photoPicker.assigned || {}), [candidate.candidate_id]: targetValue };
    save();
    toast(targetValue === "__logo__" ? "Foto asignada como logo y vista previa actualizada" : targetValue === "__hero__" ? "Foto asignada a la portada y vista previa actualizada" : `Foto asignada a ${targetValue} y vista previa actualizada`);
    await loadActiveSite(siteId, true);
    state.artifactTab = "preview";
    setArtifactOpen(true);
    renderArtifact();
    renderMessages();
    return true;
  } catch (err) {
    toast("No se pudo asignar la foto: " + err.message);
    return false;
  }
}

function renderChatGeminiGrid(turn) {
  // Back-compat with older single-card threads saved in localStorage
  if (!turn.geminiCards?.length && turn.geminiCard?.prompt) {
    turn.geminiCards = [{ ...turn.geminiCard, id: "gem_legacy", selectedTarget: null, pendingDataUrl: null, pendingFilename: null }];
  }
  const cards = turn.geminiCards || [];
  const products = state.activeSite?.products || [];
  const savedCount = cards.filter((c) => c.appliedUrl).length;
  const rawGeminiUrl = cards[0]?.url;
  let geminiUrl = "https://gemini.google.com/";
  try { const u = new URL(rawGeminiUrl || geminiUrl); if (u.protocol === "https:" && u.origin === "https://gemini.google.com") geminiUrl = u.href; } catch {}

  const stageFileForCard = (card, file) => {
    if (!file || !state.activeSiteId) return;
    if (!["image/png", "image/jpeg", "image/webp"].includes(file.type)) {
      toast("Usa una imagen PNG, JPG o WebP");
      return;
    }
    const fr = new FileReader();
    fr.onload = () => {
      card.pendingDataUrl = String(fr.result || "");
      card.pendingFilename = file.name || `gemini-${Date.now()}.png`;
      renderMessages();
    };
    fr.onerror = () => toast("No se pudo leer la imagen");
    fr.readAsDataURL(file);
  };

  const commitCardImage = async (card, targetValue, btn) => {
    if (!card.pendingDataUrl || !state.activeSiteId) return;
    const siteId = state.activeSiteId;
    const role = targetValue === "__logo__" ? "logo" : targetValue === "__hero__" ? "hero" : "product";
    if (btn) {
      btn.disabled = true;
      btn.textContent = "Guardando…";
    }
    try {
      const b64 = card.pendingDataUrl.includes(",") ? card.pendingDataUrl.split(",")[1] : card.pendingDataUrl;
      const up = await api("POST", `/v1/sites/${siteId}/media`, {
        data_base64: b64,
        filename: card.pendingFilename || `gemini-${Date.now()}.png`,
        role,
      });
      const fakeCand = {
        candidate_id: `gem_${up.id}`,
        source_url: up.url,
        local_media: true,
        publishable: true,
        title: card.title,
        alt_text: card.title,
      };
      if (!turn.photoPicker) turn.photoPicker = { query: "", targetSku: null, candidates: [], assigned: {} };
      const ok = await applyLicensedPhotoFromUI(fakeCand, targetValue, turn);
      if (ok) {
        card.appliedUrl = up.url;
        card.appliedTarget = targetValue;
        card.pendingDataUrl = null;
        card.pendingFilename = null;
        save();
        renderMessages();
      } else if (btn) {
        btn.disabled = false;
        btn.textContent = "OK · Guardar";
      }
    } catch (err) {
      toast("Error subiendo imagen: " + err.message);
      if (btn) {
        btn.disabled = false;
        btn.textContent = "OK · Guardar";
      }
    }
  };

  const renderSlotCard = (card) => {
    const defaultTarget =
      card.selectedTarget ||
      card.appliedTarget ||
      card.targetSku ||
      (card.targetRole === "logo" ? "__logo__" : card.targetRole === "hero" ? "__hero__" : products[0]?.sku || "__hero__");
    card.selectedTarget = defaultTarget;

    const sel = h("select", {
      class: "chat-photo-select",
      "aria-label": `Destino para ${card.title}`,
      onchange: (e) => { card.selectedTarget = e.target.value; },
    },
      ...products.map((p) => h("option", { value: p.sku, selected: p.sku === defaultTarget }, `${p.name} (${p.sku})`)),
      h("option", { value: "__hero__", selected: defaultTarget === "__hero__" }, "Portada principal (Hero)"),
      h("option", { value: "__logo__", selected: defaultTarget === "__logo__" }, "Logo de la tienda"),
    );

    const fileInput = h("input", {
      type: "file",
      accept: "image/png,image/jpeg,image/webp",
      hidden: true,
      onchange: (e) => {
        const f = e.target.files?.[0];
        if (f) stageFileForCard(card, f);
        e.target.value = "";
      },
    });

    const copyBtn = h("button", {
      type: "button",
      class: "pill-btn",
      onclick: async () => {
        try {
          await navigator.clipboard.writeText(card.prompt);
          copyBtn.textContent = "✓ Copiado";
          toast(`Prompt copiado: ${card.title}`);
          setTimeout(() => { copyBtn.textContent = "Copiar prompt"; }, 1500);
        } catch {
          toast("No se pudo copiar automáticamente; selecciona el texto");
        }
      },
    }, "Copiar prompt");

    const previewSrc = card.pendingDataUrl || card.appliedUrl;
    const dropZone = h("div", {
      class: "gemini-placeholder" + (card.pendingDataUrl ? " staged" : card.appliedUrl ? " saved" : ""),
      tabindex: "0",
      role: "button",
      "aria-label": `Arrastra, pega o sube foto para ${card.title}`,
      onclick: () => fileInput.click(),
      onkeydown: (e) => { if ((e.key === "Enter" || e.key === " ") && !e.isComposing) { e.preventDefault(); fileInput.click(); } },
      onpaste: (e) => {
        const img = [...(e.clipboardData?.files || [])].find((f) => f.type.startsWith("image/"));
        if (img) {
          e.preventDefault();
          e.stopPropagation();
          stageFileForCard(card, img);
        }
      },
      ondragover: (e) => { e.preventDefault(); dropZone.classList.add("over"); },
      ondragleave: () => dropZone.classList.remove("over"),
      ondrop: (e) => {
        e.preventDefault();
        dropZone.classList.remove("over");
        const img = [...(e.dataTransfer?.files || [])].find((f) => f.type.startsWith("image/"));
        if (img) stageFileForCard(card, img);
      },
    },
      previewSrc
        ? h("img", { src: previewSrc, alt: card.title })
        : h("div", { class: "gemini-placeholder-empty" },
            h("span", {}, "🖼️ Arrastra tu foto aquí"),
            h("small", {}, "o clic / Ctrl+V para pegar"),
          ),
    );

    const statusBadge = card.pendingDataUrl
      ? h("span", { class: "tpl-tag warn" }, "Vista previa · falta OK")
      : card.appliedUrl
        ? h("span", { class: "tpl-tag ok" }, "✓ Guardada")
        : h("span", { class: "tpl-tag" }, "Pendiente");

    const okBtn = card.pendingDataUrl
      ? h("button", {
          type: "button",
          class: "primary-btn",
          onclick: () => commitCardImage(card, sel.value, okBtn),
        }, "OK · Guardar")
      : null;

    const clearPendingBtn = card.pendingDataUrl
      ? h("button", {
          type: "button",
          class: "pill-btn",
          onclick: () => { card.pendingDataUrl = null; card.pendingFilename = null; renderMessages(); },
        }, "Cambiar")
      : null;

    return h("div", { class: "chat-photo-card gemini-slot-card" },
      h("div", { class: "gemini-slot-top" },
        h("strong", {}, card.title),
        statusBadge,
      ),
      dropZone,
      h("div", { class: "gemini-prompt-box gemini-prompt-compact", title: card.prompt }, card.prompt),
      h("div", { class: "chat-photo-actions" },
        sel,
        h("div", { class: "gemini-slot-btns" },
          copyBtn,
          okBtn,
          clearPendingBtn,
        ),
      ),
      fileInput,
    );
  };

  const sendAllBtn = h("button", {
    type: "button",
    class: "primary-btn",
    disabled: savedCount === 0 || Boolean(state.runningSessionId),
    onclick: async () => {
      const doneList = cards
        .filter((c) => c.appliedUrl)
        .map((c) => `${c.title} (${c.appliedTarget === "__hero__" ? "Portada" : c.appliedTarget === "__logo__" ? "Logo" : c.appliedTarget})`);
      if (!doneList.length) return;
      await sendPrompt(`Ya guardé las imágenes de: ${doneList.join(", ")}. Verifica la tienda y compila la vista previa final.`);
    },
  }, savedCount === cards.length && cards.length > 0 ? "Enviar todas y actualizar tienda" : `Enviar (${savedCount}/${cards.length}) y actualizar`);

  const headerCards = cards.filter((c) => !c.targetSku && (c.targetRole === "hero" || c.targetRole === "logo"));
  const productCards = cards.filter((c) => !headerCards.includes(c));
  const sections = [];
  if (headerCards.length) {
    sections.push(
      h("div", { class: "gemini-section" },
        h("div", { class: "gemini-section-title" }, "Encabezado y marca"),
        h("div", { class: "chat-photo-grid" }, ...headerCards.map(renderSlotCard)),
      ),
    );
  }
  if (productCards.length) {
    sections.push(
      h("div", { class: "gemini-section" },
        h("div", { class: "gemini-section-title" }, `Productos (${productCards.length})`),
        h("div", { class: "chat-photo-grid" }, ...productCards.map(renderSlotCard)),
      ),
    );
  }

  return h("div", { class: "chat-picker gemini-card" },
    h("div", { class: "chat-picker-head" },
      h("div", {},
        h("strong", {}, `✨ Imágenes con tu cuenta de Gemini (${savedCount}/${cards.length} guardadas)`),
        h("span", {}, "Abre Gemini una vez, copia cada prompt, arrastra o pega su foto en el placeholder y dale OK."),
      ),
      h("button", {
        type: "button",
        class: "pill-btn gemini-open-btn",
        "aria-label": "Abrir Gemini en una pestaña nueva",
        onclick: () => window.open(geminiUrl, "_blank", "noopener"),
      }, "Abrir Gemini ↗"),
    ),
    ...sections,
    h("div", { class: "gemini-grid-foot" },
      h("span", { class: "detail-muted" },
        savedCount === 0
          ? "Arrastra o pega al menos una foto y pulsa OK · Guardar."
          : `${savedCount} de ${cards.length} imágenes guardadas en tu tienda.`,
      ),
      sendAllBtn,
    ),
  );
}

function renderChatPhotoPicker(turn, picker = turn.photoPicker) {
  const products = state.activeSite?.products || [];
  const defaultTarget = picker.targetSku || (picker.targetRole === "logo" ? "__logo__" : picker.targetRole === "hero" ? "__hero__" : products[0]?.sku || "__hero__");
  const targetProd = picker.targetSku ? products.find((p) => p.sku === picker.targetSku) : null;
  const heading = targetProd
    ? `Fotos para ${targetProd.name}${picker.query ? ` (${picker.query})` : ""}`
    : picker.targetRole === "hero"
      ? `Fotos para Portada${picker.query ? ` (${picker.query})` : ""}`
      : `Fotos con licencia${picker.query ? `: ${picker.query}` : ""}`;

  return h("div", { class: "chat-picker" },
    h("div", { class: "chat-picker-head" },
      h("div", {},
        h("strong", {}, heading),
        h("span", {}, "Selecciona el producto o logo y haz clic en Usar foto (aprobación humana en 1 clic)."),
      ),
    ),
    h("div", { class: "chat-photo-grid" }, ...picker.candidates.map((c) => {
      const decision = c.rights?.decision || (c.publishable ? "ALLOWED" : "BLOCKED");
      const assignedTo = picker.assigned?.[c.candidate_id] || null;
      const sel = h("select", { class: "chat-photo-select", "aria-label": "Destino para " + c.title },
        ...products.map((p) => h("option", { value: p.sku, selected: p.sku === defaultTarget }, `${p.name} (${p.sku})`)),
        h("option", { value: "__hero__", selected: defaultTarget === "__hero__" }, "Portada principal (Hero)"),
        h("option", { value: "__logo__", selected: defaultTarget === "__logo__" }, "Logo de la tienda"),
      );
      const card = h("div", { class: "chat-photo-card" + (assignedTo ? " chosen" : "") + (!c.publishable ? " blocked" : "") });
      const imgEl = h("img", {
        src: c.preview_url || c.source_url,
        alt: c.alt_text || c.title || "Foto licenciada",
        loading: "lazy",
        referrerpolicy: "no-referrer",
        onerror: () => {
          if (c.source_url && imgEl.src !== c.source_url && !imgEl.dataset.retried) {
            imgEl.dataset.retried = "1";
            imgEl.src = c.source_url;
          } else {
            card.style.display = "none";
          }
        },
      });
      card.append(
        h("div", { class: "chat-photo-thumb" }, imgEl),
        h("div", { class: "chat-photo-meta" },
          h("div", { class: "ed-row" },
            h("span", { class: "tpl-tag" }, c.license_code || "LICENCIA"),
            h("span", { class: "tpl-tag " + (decision === "ALLOWED" ? "ok" : decision === "REVIEW" ? "warn" : "bad") },
              decision === "ALLOWED" ? "Permitida" : decision === "REVIEW" ? "Revisión" : "Bloqueada"),
          ),
          h("strong", {}, c.title || "Imagen sin título"),
          h("p", {}, c.attribution_text || c.author || c.source_kind),
        ),
        c.publishable
          ? h("div", { class: "chat-photo-actions" },
              sel,
              h("button", {
                type: "button",
                class: assignedTo ? "subtle-btn" : "primary-btn",
                onclick: () => applyLicensedPhotoFromUI(c, sel.value, turn),
              }, assignedTo ? `✓ En ${assignedTo === "__logo__" ? "logo" : assignedTo === "__hero__" ? "portada" : assignedTo}` : "Usar foto"),
            )
          : h("div", { class: "detail-muted" }, (c.rights?.reasons || ["No autorizada para uso comercial"]).slice(0, 1).join("")),
      );
      return card;
    })),
  );
}

let editorLoadEpoch = 0;
async function loadAndRenderEditor(siteId) {
  const epoch = ++editorLoadEpoch;
  const tb = $("#editor-toolbar");
  const edFrame = $("#editor-frame");
  if (!tb || !edFrame) return;
  try {
    const prev = await api("GET", `/v1/sites/${siteId}/document/preview`);
    if (epoch !== editorLoadEpoch || state.activeSiteId !== siteId || state.artifactTab !== "editor") return;
    state.editorDoc = prev.document_state;
    state.editorSiteId = siteId;
    state.editorNonce = prev.editor_nonce;
    state.editorSequence = 0;
    state.editorSelectedRect = null;
    const loaded = new Promise(resolve => edFrame.addEventListener("load", resolve, { once: true }));
    edFrame.onload = () => {
      if (epoch === editorLoadEpoch && state.activeSiteId === siteId && state.editorSelectedId && state.editorNonce) {
        edFrame.contentWindow?.postMessage({ type: "isymarket.editor.highlight", nonce: state.editorNonce, nodeId: state.editorSelectedId }, "*");
      }
    };
    edFrame.srcdoc = prev.html;
    renderEditorToolbar();
    renderEditorInspector();
    renderEditorFloatingBar();
    await loaded;
  } catch (err) {
    if (epoch === editorLoadEpoch && state.activeSiteId === siteId) tb.replaceChildren(h("span", { class: "detail-muted" }, "Error cargando editor: " + err.message));
  }
}

const FRAMEWORKS_UI = [
  { id: "editorial", label: "Editorial IR" },
  { id: "storefront", label: "Storefront Moderno" },
  { id: "spa", label: "SPA Interactiva" },
  { id: "showcase_3d", label: "Showcase 3D" },
];

function insertQuickBlock(kind) {
  const root = state.editorDoc?.document?.root;
  if (!root) return;
  const suffix = Math.random().toString(36).slice(2, 6);
  let node = null;
  if (kind.startsWith("comp:")) {
    const compId = kind.slice(5);
    const meta = state.frameworkComponents.find((c) => c.id === compId);
    node = {
      id: `comp_${suffix}`,
      type: "component",
      props: {
        component_id: compId,
        component_props: meta?.default_props ? JSON.parse(JSON.stringify(meta.default_props)) : {},
      },
      layout: { width: "wide" },
      style: { padding: "12px 0" },
    };
  } else {
    const templates = {
      text: {
        id: `sec_text_${suffix}`,
        type: "text",
        props: { heading: "Nueva sección", body: "Haz doble clic aquí para editar este texto directamente en el lienzo." },
        layout: { width: "wide" },
        style: { padding: "28px 24px", radius: "16px" },
      },
      cta: {
        id: `sec_cta_${suffix}`,
        type: "cta",
        props: { heading: "¿Listo para hacer tu pedido?", body: "Compra en línea y paga directo al negocio con CoDi.", cta_label: "Pedir ahora" },
        layout: { width: "wide" },
        style: { padding: "28px 24px", radius: "18px", text_align: "center" },
      },
      faq: {
        id: `sec_faq_${suffix}`,
        type: "faq",
        props: { heading: "Preguntas frecuentes", items: [{ q: "¿Cómo hago un pedido?", a: "Elige tus productos y confirma tu pago directo con CoDi." }] },
        layout: { width: "wide" },
        style: { padding: "24px", radius: "16px" },
      },
      image: {
        id: `sec_img_${suffix}`,
        type: "image",
        props: { image_url: state.activeMedia[0]?.url || "", alt: "Imagen de tienda", caption: "Imagen destacada", role: "lifestyle" },
        layout: { width: "wide" },
        style: { padding: "16px", radius: "16px" },
      },
    };
    node = templates[kind] || null;
  }
  if (!node) return;
  const kids = root.children || [];
  const footerIdx = kids.findIndex((c) => c.type === "footer");
  const idx = footerIdx >= 0 ? footerIdx : kids.length;
  state.editorSelectedId = node.id;
  state.editorPendingDeleteId = null;
  applyEditorOp([{ op: "node.insert", parent_id: root.id, index: idx, node }]);
}

function renderEditorToolbar() {
  const tb = $("#editor-toolbar");
  const d = state.editorDoc;
  if (!tb || !d) return;
  const curMode = d.document?.build_mode || "editorial";
  const profileSpec = state.frameworkProfiles.find((p) => p.id === curMode);
  const fwSel = h("select", {
    class: "ed-fw-select",
    "aria-label": "Framework de diseño",
    title: profileSpec ? `${profileSpec.title}: ${profileSpec.description}` : "Framework / modo de compilación",
    onchange: (e) => applyEditorOp([{ op: "framework.set", build_mode: e.target.value, apply_defaults: true }]),
  }, ...FRAMEWORKS_UI.map((fw) => h("option", { value: fw.id, selected: fw.id === curMode }, `Framework: ${fw.label}`)));

  const compOpts = (state.frameworkComponents || []).map((c) =>
    h("option", { value: `comp:${c.id}` }, `+ Componente: ${c.title}`),
  );
  const addSel = h("select", {
    class: "ed-fw-select",
    "aria-label": "Añadir bloque al lienzo",
    onchange: (e) => {
      const v = e.target.value;
      e.target.value = "";
      if (v) insertQuickBlock(v);
    },
  },
    h("option", { value: "" }, "+ Bloque / Componente"),
    h("option", { value: "text" }, "+ Texto / Historia"),
    h("option", { value: "cta" }, "+ Banner CTA"),
    h("option", { value: "faq" }, "+ Preguntas FAQ"),
    h("option", { value: "image" }, "+ Bloque de Imagen"),
    ...compOpts,
  );

  const jsBudget = profileSpec?.compute_cost?.client_js_kb_budget ?? 0;
  const profileNote = profileSpec
    ? `${jsBudget} KB JS · ${profileSpec.visual_editing_level || "full"}`
    : "";

  tb.replaceChildren(
    h("div", { class: "ed-row" },
      fwSel,
      addSel,
    ),
    h("div", { class: "ed-row" },
      h("span", { class: "detail-muted", id: "editor-profile-meta", title: profileSpec?.security_envelope?.csp_script_policy || "" }, profileNote ? `rev ${d.revision} · ${profileNote}` : `rev ${d.revision}`),
      h("button", { class: "subtle-btn", "aria-label": "Deshacer", disabled: !d.can_undo, onclick: () => undoRedoEditor("undo"), title: "Deshacer (Ctrl+Z)" }, "↶"),
      h("button", { class: "subtle-btn", "aria-label": "Rehacer", disabled: !d.can_redo, onclick: () => undoRedoEditor("redo"), title: "Rehacer (Ctrl+Y)" }, "↷"),
      h("button", { class: "primary-btn", onclick: async () => { await rebuildVersion(); toast("Vista previa actualizada desde el editor"); } }, "Compilar borrador"),
    ),
  );
}

function positionEditorFloatingBar() {
  // Reserve space above the canvas: wrapped controls must never cover editable text.
  const bar = $("#editor-floating-bar");
  if (bar) bar.style.top = "";
}

function renderEditorFloatingBar() {
  const bar = $("#editor-floating-bar");
  const d = state.editorDoc;
  if (!bar) return;
  const found = d && state.editorSelectedId ? findNodeInTree(d.document.root, state.editorSelectedId) : null;
  if (!found || found.node.id === d.document.root.id) {
    state.editorPendingDeleteId = null;
    bar.hidden = true;
    bar.replaceChildren();
    return;
  }
  const { node, parent, index } = found;
  if (state.editorPendingDeleteId && state.editorPendingDeleteId !== node.id) {
    state.editorPendingDeleteId = null;
  }
  const isProtected = node.type === "header" || node.type === "footer";
  const curWidth = node.layout?.width || "full";
  const curRadius = node.style?.radius || "14px";
  const curShadow = node.style?.shadow || "none";
  const curAlign = node.style?.text_align || "left";
  const bp = state.viewport === "mobile" ? "mobile" : "desktop";
  const isHidden = Boolean(node.responsive?.[bp]?.hidden);
  const nextShadow = { none: "sm", sm: "md", md: "lg", lg: "none" }[curShadow] || "md";
  const confirmingDelete = state.editorPendingDeleteId === node.id;

  const bgPicker = h("input", {
    type: "color",
    class: "efb-color",
    title: "Color de fondo de esta caja",
    "aria-label": "Color de fondo de esta caja",
    value: /^#[0-9a-fA-F]{6}$/.test(node.style?.bg || "") ? node.style.bg : "#1c1410",
    onchange: (e) => applyEditorOp([{ op: "node.set_style", node_id: node.id, style: { bg: e.target.value } }]),
  });

  bar.replaceChildren(
    h("span", { class: "efb-tag", title: "Arrastra la caja en el lienzo o doble clic para editar texto" }, `${node.type} · ${bp}`),
    h("span", { class: "efb-sep" }),
    h("span", { class: "efb-group" },
      h("button", { class: "efb-btn", "aria-label": "Subir sección", title: "Subir sección", disabled: !parent || index <= 0, onclick: () => moveEditorNode(node.id, -1) }, "↑"),
      h("button", { class: "efb-btn", "aria-label": "Bajar sección", title: "Bajar sección", disabled: !parent || index >= (parent.children?.length || 1) - 1, onclick: () => moveEditorNode(node.id, 1) }, "↓"),
    ),
    h("span", { class: "efb-sep" }),
    h("span", { class: "efb-group", title: "Ancho de la caja" },
      ...[
        ["narrow", "S"],
        ["medium", "M"],
        ["wide", "L"],
        ["full", "XL"],
      ].map(([w, lbl]) => h("button", {
        class: "efb-btn" + (curWidth === w ? " active" : ""), "aria-label": `Ancho ${lbl}`, "aria-pressed": curWidth === w,
        onclick: () => applyEditorOp([{ op: "node.resize", node_id: node.id, width: w }]),
      }, lbl)),
    ),
    h("span", { class: "efb-sep" }),
    h("span", { class: "efb-group", title: "Forma / redondeo de esquinas" },
      ...[
        ["0px", "▢"],
        ["14px", "▢·"],
        ["28px", "◯"],
      ].map(([rad, lbl]) => h("button", {
        class: "efb-btn" + (curRadius === rad ? " active" : ""), "aria-pressed": curRadius === rad,
        "aria-label": `Radio ${rad}`, title: `Radio ${rad}`,
        onclick: () => applyEditorOp([{ op: "node.set_style", node_id: node.id, style: { radius: rad } }]),
      }, lbl)),
    ),
    h("span", { class: "efb-sep" }),
    h("span", { class: "efb-group", title: "Alineación" },
      ...[["left", "⫷"], ["center", "☰"], ["right", "⫸"]].map(([al, lbl]) => h("button", {
        class: "efb-btn" + (curAlign === al ? " active" : ""), "aria-label": `Alinear ${al}`, "aria-pressed": curAlign === al,
        onclick: () => applyEditorOp([{ op: "node.set_style", node_id: node.id, style: { text_align: al } }]),
      }, lbl)),
    ),
    h("span", { class: "efb-sep" }),
    h("button", { class: "efb-btn" + (curShadow !== "none" ? " active" : ""), "aria-label": "Cambiar sombra", "aria-pressed": curShadow !== "none", title: `Sombra actual: ${curShadow} (clic para cambiar)`, onclick: () => applyEditorOp([{ op: "node.set_style", node_id: node.id, style: { shadow: nextShadow } }]) }, `✦ ${curShadow}`),
    bgPicker,
    h("span", { class: "efb-sep" }),
    h("button", { class: "efb-btn", "aria-label": "Duplicar bloque", title: "Duplicar bloque", disabled: isProtected, onclick: () => applyEditorOp([{ op: "node.duplicate", node_id: node.id }]) }, "⧉"),
    h("button", {
      class: "efb-btn" + (isHidden ? " active" : ""),
      "aria-label": isHidden ? `Mostrar en ${bp}` : `Ocultar en ${bp}`, "aria-pressed": isHidden,
      title: isHidden ? `Mostrar en ${bp}` : `Ocultar en ${bp}`,
      disabled: isProtected,
      onclick: () => applyEditorOp([{ op: "node.set_hidden", node_id: node.id, hidden: !isHidden, breakpoint: bp }]),
    }, isHidden ? "👁‍🗨" : "👁"),
    confirmingDelete
      ? h("span", { class: "efb-group" },
          h("button", {
            class: "efb-btn danger active",
            "aria-label": "Confirmar eliminación",
            title: "Confirmar eliminación (reversible con Deshacer)",
            onclick: () => {
              state.editorPendingDeleteId = null;
              state.editorSelectedId = null;
              state.editorSelectedRect = null;
              applyEditorOp([{ op: "node.remove", node_id: node.id }]);
            },
          }, "Eliminar"),
          h("button", {
            class: "efb-btn",
            "aria-label": "Cancelar eliminación",
            title: "Cancelar",
            onclick: () => {
              state.editorPendingDeleteId = null;
              renderEditorFloatingBar();
            },
          }, "×"),
        )
      : h("button", {
          class: "efb-btn danger",
          "aria-label": "Eliminar bloque",
          title: "Eliminar bloque",
          disabled: isProtected,
          onclick: () => {
            state.editorPendingDeleteId = node.id;
            renderEditorFloatingBar();
          },
        }, "🗑"),
  );
  bar.hidden = false;
  positionEditorFloatingBar();
}

function findNodeInTree(node, id, parent = null) {
  if (!node) return null;
  if (node.id === id) return { node, parent, index: -1 };
  const kids = node.children || [];
  for (let i = 0; i < kids.length; i++) {
    if (kids[i].id === id) return { node: kids[i], parent: node, index: i };
    const r = findNodeInTree(kids[i], id, kids[i]);
    if (r) return r;
  }
  return null;
}

function renderEditorInspector() {
  const insp = $("#editor-inspector");
  const d = state.editorDoc;
  if (!insp || !d) return;
  const flat = [];
  const walk = (n, depth) => {
    flat.push({ n, depth });
    for (const c of n.children || []) walk(c, depth + 1);
  };
  walk(d.document.root, 0);

  const FRIENDLY_NODE_LABELS = {
    page: "Página completa",
    header: "Encabezado",
    hero: "Portada principal",
    product_grid: "Tus productos",
    product_feature: "Producto destacado",
    text: "Historia / Texto",
    faq: "Preguntas frecuentes",
    contact: "Contacto",
    cta: "Botón de acción",
    image: "Imagen",
    footer: "Pie de página",
    component: "Bloque especial",
  };
  const treeBox = h("div", {},
    h("strong", {}, "Secciones de tu página"),
    ...flat.map(({ n, depth }) => {
      const label = n.type === "component"
        ? (state.frameworkComponents.find((c) => c.id === n.props?.component_id)?.title || n.props?.component_id || "Bloque")
        : (FRIENDLY_NODE_LABELS[n.type] || n.id);
      return h("button", {
        type: "button",
        class: "ed-tree-item" + (state.editorSelectedId === n.id ? " sel" : ""),
        style: `padding-left:${8 + depth * 10}px`,
        onclick: () => {
          state.editorSelectedId = n.id;
          state.editorPendingDeleteId = null;
          $("#editor-frame")?.contentWindow?.postMessage({ type: "isymarket.editor.highlight", nonce: state.editorNonce, nodeId: n.id }, "*");
          renderEditorInspector();
          renderEditorFloatingBar();
        },
      }, h("span", {}, label), h("span", { class: "detail-muted" }, n.type === "page" ? "" : FRIENDLY_NODE_LABELS[n.type] ? "" : n.type));
    }),
  );

  // Global Design Tokens box
  const tokens = d.document.tokens || {};
  const tokenFields = [
    ["color-bg", "Fondo global", "#faf8f4"],
    ["color-surface", "Superficie / Tarjetas", "#ffffff"],
    ["color-primary", "Color principal", "#14532d"],
    ["color-accent", "Color acento", "#c2410c"],
    ["color-text", "Color de texto", "#171412"],
  ];
  const tokensBox = h("div", { class: "detail-box" },
    h("h3", {}, "Tokens de marca"),
    ...tokenFields.map(([key, label, defHex]) => {
      const curVal = /^#[0-9a-fA-F]{6}$/.test(tokens[key] || "") ? tokens[key] : defHex;
      const picker = h("input", {
        type: "color",
        value: curVal,
        "data-token": key,
        "aria-label": label,
        onchange: (e) => applyEditorOp([{ op: "tokens.set", tokens: { [key]: e.target.value } }]),
      });
      return h("div", { class: "detail-row" },
        h("span", { class: "detail-muted" }, label),
        h("div", { class: "ed-row" }, h("span", { class: "detail-muted" }, curVal), picker),
      );
    }),
  );

  const propsBox = h("div", { class: "detail-box" });
  const found = state.editorSelectedId ? findNodeInTree(d.document.root, state.editorSelectedId) : null;
  if (!found) {
    propsBox.append(h("div", { class: "detail-muted" }, "Haz clic en un bloque en la vista previa o en el árbol para editarlo."));
  } else {
    const { node, parent, index } = found;
    propsBox.append(h("h3", {}, `${node.id} (${node.type})`));

    // Editable text fields
    const textFields = ["title", "heading", "tagline", "subheading", "body", "brand", "cta_label", "label", "line", "note", "eyebrow", "caption"].filter((f) => typeof node.props?.[f] === "string");
    for (const f of textFields) {
      const inp = h("input", { value: node.props[f] });
      propsBox.append(h("div", { class: "ed-field" },
        h("label", {}, f),
        inp,
        h("button", { class: "subtle-btn", onclick: () => applyEditorOp([{ op: "node.set_text", node_id: node.id, field: f, value: inp.value }]) }, "Guardar texto"),
      ));
    }

    // Component SDK props editor
    if (node.type === "component") {
      const compId = String(node.props?.component_id || "");
      const meta = state.frameworkComponents.find((c) => c.id === compId);
      const curProps = (node.props?.component_props && typeof node.props.component_props === "object") ? { ...node.props.component_props } : {};
      if (meta?.props_schema) {
        const inputs = [];
        const commitCompProps = () => {
          if (!parent) return;
          const nextProps = { ...curProps };
          for (const { pkey, pspec, inp } of inputs) {
            nextProps[pkey] = pspec.type === "number" ? Number(inp.value) : inp.value;
          }
          const nextNode = { ...node, props: { ...node.props, component_props: nextProps } };
          applyEditorOp([
            { op: "node.remove", node_id: node.id },
            { op: "node.insert", parent_id: parent.id, index, node: nextNode },
          ]);
        };
        for (const [pkey, pspec] of Object.entries(meta.props_schema)) {
          if (pspec.type === "string" || pspec.type === "number") {
            const inp = h("input", {
              value: curProps[pkey] ?? pspec.default ?? "",
              onchange: commitCompProps,
            });
            inputs.push({ pkey, pspec, inp });
            propsBox.append(h("div", { class: "ed-field" },
              h("label", {}, pspec.label || pkey),
              inp,
            ));
          }
        }
        if (inputs.length) {
          propsBox.append(h("button", { class: "subtle-btn", onclick: commitCompProps }, "Aplicar propiedades"));
        }
      }
    }

    // Asset URL & uploaded media picker for image/hero/header nodes
    if (node.type === "hero" || node.type === "image" || node.type === "header") {
      const curUrl = node.type === "header" ? (node.props?.logo_url || "") : (node.props?.image_url || node.props?.url || "");
      const urlInp = h("input", { placeholder: "/media/... o https://...", value: curUrl });
      const mediaQuick = state.activeMedia.length
        ? h("select", {
            onchange: (e) => {
              if (!e.target.value) return;
              urlInp.value = e.target.value;
              applyEditorOp([{ op: "node.set_asset", node_id: node.id, url: e.target.value, role: node.type === "header" ? "logo" : node.type === "hero" ? "hero" : "lifestyle" }]);
            },
          },
            h("option", { value: "" }, "Elegir foto subida…"),
            ...state.activeMedia.map((m) => h("option", { value: m.url, selected: m.url === curUrl }, m.filename || m.id)),
          )
        : null;
      propsBox.append(h("div", { class: "ed-field" },
        h("label", {}, node.type === "header" ? "Logo (URL o foto subida)" : "Imagen del bloque"),
        urlInp,
        mediaQuick,
        h("button", {
          class: "subtle-btn",
          onclick: () => applyEditorOp([{ op: "node.set_asset", node_id: node.id, url: urlInp.value.trim(), role: node.type === "header" ? "logo" : node.type === "hero" ? "hero" : "lifestyle" }]),
        }, "Aplicar imagen"),
      ));
    }

    // Reorder & responsive width + breakpoint visibility
    if (parent && node.id !== d.document.root.id) {
      const bp = state.viewport === "mobile" ? "mobile" : "desktop";
      const isHiddenBp = Boolean(node.responsive?.[bp]?.hidden);
      const widthSel = h("select", {}, ...["full", "wide", "medium", "narrow"].map((w) => h("option", { value: w, selected: (node.layout?.width || "full") === w }, w)));
      widthSel.addEventListener("change", () => applyEditorOp([{ op: "node.resize", node_id: node.id, width: widthSel.value }]));
      propsBox.append(
        h("div", { class: "ed-field" }, h("label", {}, "Ancho responsivo"), widthSel),
        h("div", { class: "ed-row" },
          h("button", { class: "subtle-btn", disabled: index <= 0, onclick: () => moveEditorNode(node.id, -1) }, "Subir"),
          h("button", { class: "subtle-btn", disabled: index >= (parent.children?.length || 1) - 1, onclick: () => moveEditorNode(node.id, 1) }, "Bajar"),
          h("button", {
            class: "subtle-btn",
            onclick: () => applyEditorOp([{ op: "node.set_hidden", node_id: node.id, hidden: !isHiddenBp, breakpoint: bp }]),
          }, isHiddenBp ? `Mostrar (${bp})` : `Ocultar (${bp})`),
        ),
      );
    }

    // Style controls (form, spacing, shadow, background color)
    const curRad = node.style?.radius || "14px";
    const curPad = node.style?.padding || "24px";
    const curSh = node.style?.shadow || "none";
    const bgInp = h("input", { placeholder: "#FFFDF9", value: node.style?.bg || "" });
    propsBox.append(
      h("div", { class: "ed-field" },
        h("label", {}, "Forma / esquinas"),
        h("div", { class: "ed-chip-row" }, ...[["0px", "Recto"], ["14px", "Suave"], ["28px", "Curvo"], ["40px", "Pill"]].map(([r, l]) =>
          h("button", { type: "button", class: curRad === r ? "active" : "", onclick: () => applyEditorOp([{ op: "node.set_style", node_id: node.id, style: { radius: r } }]) }, l),
        )),
      ),
      h("div", { class: "ed-field" },
        h("label", {}, "Espaciado interior"),
        h("div", { class: "ed-chip-row" }, ...[["14px", "Compacto"], ["26px", "Normal"], ["44px 28px", "Amplio"]].map(([p, l]) =>
          h("button", { type: "button", class: curPad === p ? "active" : "", onclick: () => applyEditorOp([{ op: "node.set_style", node_id: node.id, style: { padding: p } }]) }, l),
        )),
      ),
      h("div", { class: "ed-field" },
        h("label", {}, "Sombra"),
        h("div", { class: "ed-chip-row" }, ...[["none", "Sin"], ["sm", "SM"], ["md", "MD"], ["lg", "LG"]].map(([sh, l]) =>
          h("button", { type: "button", class: curSh === sh ? "active" : "", onclick: () => applyEditorOp([{ op: "node.set_style", node_id: node.id, style: { shadow: sh } }]) }, l),
        )),
      ),
      h("div", { class: "ed-field" },
        h("label", {}, "Fondo (#rrggbb)"),
        bgInp,
        h("button", { class: "subtle-btn", onclick: () => applyEditorOp([{ op: "node.set_style", node_id: node.id, style: { bg: bgInp.value.trim() } }]) }, "Aplicar color"),
      ),
    );
  }

  insp.replaceChildren(treeBox, propsBox, tokensBox);
}

// Capture the target and account at enqueue time. Each write obtains a fresh revision,
// then uses CAS; no two local actions compete for the same revision.
let editorMutationTail = Promise.resolve();
let editorPendingMutations = 0;
function enqueueEditorMutation(direction, ops) {
  const siteId = state.activeSiteId;
  const token = state.account?.token;
  if (!siteId || !state.editorDoc || state.editorSiteId !== siteId) return Promise.resolve();
  editorPendingMutations++;
  $("#editor-stage")?.setAttribute("aria-busy", "true");
  const frame = $("#editor-frame"); if (frame) frame.style.pointerEvents = "none";
  const task = editorMutationTail.then(async () => {
    if (state.account?.token !== token) return;
    const current = await api("GET", `/v1/sites/${siteId}/document`, undefined, token);
    const resolvedOps = typeof ops === "function" ? ops(current.document) : ops;
    if (!direction && !resolvedOps.length) return;
    await api("POST", `/v1/sites/${siteId}/document/${direction || "patch"}`, {
      expected_revision: current.revision,
      ...(direction ? {} : { ops: resolvedOps }),
    }, token);
    if (state.activeSiteId === siteId && state.account?.token === token) {
      await loadAndRenderEditor(siteId);
      toast(direction === "undo" ? "Cambio deshecho" : direction === "redo" ? "Cambio rehecho" : "Cambio guardado en borrador");
    }
  });
  editorMutationTail = task.catch(async (err) => {
    if (state.activeSiteId !== siteId || state.account?.token !== token) return;
    await loadAndRenderEditor(siteId);
    toast("No se guardó el cambio: " + err.message);
  }).finally(() => {
    editorPendingMutations--;
    if (!editorPendingMutations) {
      $("#editor-stage")?.setAttribute("aria-busy", "false");
      const frame = $("#editor-frame"); if (frame) frame.style.pointerEvents = "";
    }
  });
  return editorMutationTail;
}
function applyEditorOp(ops) { return enqueueEditorMutation(null, ops); }
function moveEditorNode(nodeId, delta) {
  return applyEditorOp(doc => {
    const found = findNodeInTree(doc.root, nodeId);
    if (!found?.parent) return [];
    return [{ op: "node.move", node_id: nodeId, target_parent_id: found.parent.id, index: Math.max(0, Math.min(found.parent.children.length - 1, found.index + delta)) }];
  });
}
function undoRedoEditor(dir) { return enqueueEditorMutation(dir); }

async function boot() {
  loadSaved();
  wireEvents();
  try {
    const [cfg, caps, profs, comps] = await Promise.all([
      api("GET", "/v1/config", undefined, null),
      api("GET", "/v1/capabilities", undefined, null).catch(() => null),
      api("GET", "/v1/framework/profiles", undefined, null).catch(() => ({ profiles: [] })),
      api("GET", "/v1/framework/components", undefined, null).catch(() => ({ components: [] })),
    ]);
    state.config = cfg;
    state.capabilities = caps;
    state.frameworkProfiles = profs?.profiles || [];
    state.frameworkComponents = comps?.components || [];
  } catch {}
  if (state.account?.token) {
    await Promise.all([refreshBackends(), refreshSites()]);
    if (state.activeSiteId && state.sites.some((s) => s.id === state.activeSiteId)) {
      await loadActiveSite(state.activeSiteId, !isMobileOverlay());
    } else {
      state.activeSiteId = null;
      setArtifactOpen(false);
      renderAll();
    }
  } else {
    setArtifactOpen(false);
    renderBackends();
    renderAll();
  }
}

function mountStudioMagneticField() {
  const canvas = document.getElementById("studio-field");
  const pane = canvas?.parentElement;
  if (!canvas || !pane) return;
  const ctx = canvas.getContext("2d");
  if (!ctx) return;

  const motionQuery = window.matchMedia?.("(prefers-reduced-motion: reduce)");
  let reduced = motionQuery?.matches ?? false;
  const palette = ["#47e59a", "#2fd68a", "#52f2a8", "#3a8ef5", "#a78bfa", "#f5b841"];
  let w = 0, hgt = 0, dpr = 1, pts = [], raf = 0;
  let targetX = 0.5, targetY = 0.44, curX = 0.5, curY = 0.44, vx = 0, vy = 0, active = false;

  const rebuild = () => {
    const r = canvas.getBoundingClientRect();
    w = Math.max(1, Math.round(r.width));
    hgt = Math.max(1, Math.round(r.height));
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(hgt * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    pts = [];
    const step = w < 640 ? 38 : 34;
    for (let y = step * 0.5; y < hgt; y += step) {
      for (let x = step * 0.5; x < w; x += step) {
        const jx = (Math.sin(x * 12.9898 + y * 78.233) * 43758.5453) % 1;
        const jy = (Math.sin(x * 39.346 + y * 11.135) * 24634.6345) % 1;
        pts.push({
          x: x + (jx - 0.5) * 14,
          y: y + (jy - 0.5) * 14,
          color: palette[Math.abs(Math.floor(x * 7 + y * 13)) % palette.length],
        });
      }
    }
  };

  const draw = (t) => {
    ctx.clearRect(0, 0, w, hgt);
    const time = t * 0.001;
    if (!active) {
      targetX = 0.5 + Math.cos(time * 0.35) * 0.16;
      targetY = 0.45 + Math.sin(time * 0.28) * 0.12;
    }
    vx = (vx + (targetX - curX) * 0.12) * 0.76;
    vy = (vy + (targetY - curY) * 0.12) * 0.76;
    curX += vx;
    curY += vy;
    const mx = curX * w;
    const my = curY * hgt;
    const maxR = Math.min(w, hgt) * 0.52;
    const ringR = maxR * 0.54;

    for (let i = 0; i < pts.length; i += 1) {
      const p = pts[i];
      const dx = p.x - mx;
      const dy = p.y - my;
      const dist = Math.hypot(dx, dy);
      if (dist > maxR * 1.15) {
        ctx.fillStyle = "rgba(71, 229, 154, 0.07)";
        ctx.fillRect(p.x - 0.7, p.y - 0.7, 1.4, 1.4);
        continue;
      }
      const ringBell = Math.exp(-Math.pow((dist - ringR) / (maxR * 0.34), 2));
      const coreFade = Math.min(1, dist / 52);
      const strength = ringBell * coreFade;
      if (strength < 0.03) continue;

      const angle = Math.atan2(dy, dx);
      const len = 2.4 + strength * 8.5;
      const thick = 1.4 + strength * 1.4;
      const push = strength * 8;
      ctx.save();
      ctx.translate(p.x + Math.cos(angle) * push, p.y + Math.sin(angle) * push);
      ctx.rotate(angle);
      ctx.globalAlpha = 0.12 + strength * 0.56;
      ctx.fillStyle = p.color;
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

  motionQuery?.addEventListener("change", (e) => { reduced = e.matches; if (reduced) { if (raf) cancelAnimationFrame(raf); raf = 0; draw(0); } else if (!document.hidden && !raf) raf = requestAnimationFrame(loop); });
  pane.addEventListener("pointermove", (e) => {
    const r = canvas.getBoundingClientRect();
    if (!r.width || !r.height) return;
    targetX = Math.max(0, Math.min(1, (e.clientX - r.left) / r.width));
    targetY = Math.max(0, Math.min(1, (e.clientY - r.top) / r.height));
    active = true;
  }, { passive: true });
  pane.addEventListener("pointerleave", () => { active = false; }, { passive: true });
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden && !reduced && !raf) raf = requestAnimationFrame(loop);
  });
  new ResizeObserver(() => { rebuild(); if (reduced) draw(0); }).observe(canvas);
  rebuild();
  if (reduced) draw(0);
  else raf = requestAnimationFrame(loop);
}

mountStudioMagneticField();
$("#shell")?.setAttribute("data-rail", isMobileOverlay() ? "closed" : "open");
$("#shell")?.setAttribute("data-artifact", "closed");
syncInert();
window.matchMedia?.("(max-width: 1080px)")?.addEventListener?.("change", () => syncInert());
boot();
