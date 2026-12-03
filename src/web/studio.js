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
  site_build_preview: "Compilando vista previa",
  site_build_version: "Compilando vista previa",
  "catalog.list": "Revisando catálogo",
  "catalog.get": "Consultando producto",
  "catalog.search": "Buscando en catálogo",
  "catalog.propose_import": "Analizando importación CSV",
  "catalog.propose_change": "Proponiendo cambio de catálogo",
  "assets.search_candidates": "Buscando imágenes licenciadas",
  "assets.get_rights": "Verificando derechos de imagen",
  "assets.propose_assign": "Proponiendo imagen para producto",
  "accounting.summary": "Consultando resumen contable",
  "accounting.list_entries": "Revisando libro contable",
  "accounting.reconcile_preview": "Conciliando pagos",
};

const BACKEND_LABELS = {
  nim: "NVIDIA NIM",
  "claude-code": "Claude Code",
  codex: "Codex",
  fixture: "Agente Demo",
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
  previewUrl: null,
  artifactTab: "preview", // preview | shop | details
  viewport: "desktop",
  threads: {}, // siteId -> [{ role, text, backend, status, steps: [], error }]
  runningSessionId: null,
  pollTimer: null,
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
  try {
    u = await api("POST", "/v1/users", { handle: "danny", name: "Danny" }, null);
  } catch (err) {
    if (err.code === "SIGNUP_DISABLED") {
      throw new Error("El registro automático está desactivado en este servidor (ISYMARKET_DEV_SIGNUP=1).");
    }
    const suffix = Math.random().toString(36).slice(2, 7);
    u = await api("POST", "/v1/users", { handle: `cliente_${suffix}`, name: "Cliente Nuevo" }, null);
  }
  const prov = await api("POST", "/v1/providers", { display_name: "Mi Negocio", kind: "HUMAN" }, u.token);
  state.account = { handle: u.user.handle, name: u.user.name, token: u.token, providerId: prov.id };
  save();
  await refreshBackends();
  renderRail();
  return state.account;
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
    if (!state.backends.some((b) => b.id === state.selectedBackend)) {
      const pref = state.backends.find((b) => b.id === "nim")
        || state.backends.find((b) => b.id === "claude-code")
        || state.backends.find((b) => b.id === "codex")
        || state.backends[0];
      state.selectedBackend = pref ? pref.id : "";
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
  if (!state.backends.length) {
    sel.append(h("option", { value: "" }, "Sin agente configurado"));
    dot.style.background = "var(--warn)";
    return;
  }
  for (const b of state.backends) {
    const label = BACKEND_LABELS[b.id] || b.id;
    sel.append(h("option", { value: b.id, selected: b.id === state.selectedBackend }, label));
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

async function loadActiveSite(siteId, openArtifact = false) {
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
    const [site, versions, orders] = await Promise.all([
      api("GET", `/v1/sites/${siteId}`),
      api("GET", `/v1/sites/${siteId}/versions`).catch(() => []),
      api("GET", `/v1/sites/${siteId}/orders`).catch(() => []),
    ]);
    state.activeSite = site;
    state.activeVersions = Array.isArray(versions) ? versions : [];
    state.activeOrders = Array.isArray(orders) ? orders : [];
    if (site.status === "PUBLISHED") {
      state.previewUrl = `/s/${site.slug}/?v=${encodeURIComponent(site.published_version_id || Date.now())}`;
    } else if (state.activeVersions.length) {
      const latest = state.activeVersions[0];
      const link = await api("POST", `/v1/sites/${siteId}/versions/${latest.id}/preview`, {}).catch(() => null);
      state.previewUrl = link?.preview_url || null;
    } else {
      state.previewUrl = null;
    }
    if (openArtifact && (state.previewUrl || site.status === "PUBLISHED")) {
      setArtifactOpen(true);
    }
  } catch (err) {
    toast("No se pudo cargar la tienda: " + err.message);
  }
  renderAll();
}

function setArtifactOpen(open) {
  const shell = $("#shell");
  shell.dataset.artifact = open ? "open" : "closed";
  const btn = $("#toggle-artifact");
  const lbl = $("#toggle-artifact-label");
  btn.hidden = !state.activeSite;
  lbl.textContent = open ? "Ocultar vista previa" : "Ver vista previa";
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

function renderMessages(forceScroll = false) {
  const box = $("#messages");
  const nearBottom = box.scrollHeight - box.scrollTop - box.clientHeight < 120;
  const thread = state.activeSiteId ? (state.threads[state.activeSiteId] || []) : [];
  box.replaceChildren();

  if (!thread.length) {
    box.append(h("div", { class: "welcome" },
      h("h1", {}, "¿Qué tienda vamos a construir hoy?"),
      h("p", {}, "Cuéntame qué vendes en lenguaje normal. El agente arma tu diseño, catálogo y vista previa en vivo; tú revisas y publicas cuando te guste."),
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
        h("span", {}, BACKEND_LABELS[turn.backend] || turn.backend || "Agente ISyMarket"),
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
  const details = $("#details-view");
  const status = $("#artifact-status");
  const pubBtn = $("#publish-btn");
  const rebBtn = $("#rebuild-btn");
  const ext = $("#open-external");
  const vpToggle = $("#viewport-toggle");

  for (const b of $$("[data-art-tab]")) b.classList.toggle("on", b.dataset.artTab === state.artifactTab);
  for (const b of $$("[data-vp]")) b.classList.toggle("on", b.dataset.vp === state.viewport);
  stage.dataset.vp = state.viewport;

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

  const targetUrl = state.artifactTab === "shop"
    ? (isPublished ? `/tienda/${site.slug}` : null)
    : state.previewUrl;

  if (!targetUrl) {
    frame.hidden = true;
    empty.hidden = false;
    empty.textContent = state.artifactTab === "shop"
      ? "Publica la tienda primero (botón azul abajo) para abrir la caja pública y probar el cobro con Pey."
      : "Aún no hay una vista previa compilada. Pídele al agente que la compile o haz clic en Recompilar.";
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
  const capRows = caps
    ? [
        ["Pagos", `${caps.payments.provider} (${caps.payments.status})`],
        ["Carrito y precios MXN", "Disponible al publicar"],
        ["Selector de tallas/variantes", "No disponible aún (usa SKUs separados)"],
        ["Adjuntar fotos en chat", "No disponible aún"],
        ["Dominios propios", "No disponible aún"],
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
  $("#send-btn").disabled = running;
  $("#stop-btn").hidden = !running;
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
  if (!text || state.runningSessionId) return;

  $("#prompt").value = "";
  autoSizePrompt();
  setRunningUI(true);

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
    const agentTurn = {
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

    const sess = await api("POST", `/v1/sites/${siteId}/agent-sessions`, {
      backend: state.selectedBackend,
      task: agentTask.slice(0, 1950),
    });
    state.runningSessionId = sess.id;
    let after = 0;

    const poll = async () => {
      try {
        const s = await api("GET", `/v1/agent-sessions/${sess.id}?after=${after}`);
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
            if ((ev.data?.name === "site_build_preview" || ev.data?.name === "site_build_version") && ev.data?.ok !== false) {
              agentTurn.builtVersion = ev.data?.result?.n || "nueva";
            }
          } else if (ev.kind === "assistant" && ev.data?.text) {
            agentTurn.text = ev.data.text;
          }
        }

        if (s.status !== "RUNNING") {
          clearInterval(state.pollTimer);
          state.pollTimer = null;
          state.runningSessionId = null;
          agentTurn.status = s.status;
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
        renderMessages();
      } catch (err) {
        clearInterval(state.pollTimer);
        state.pollTimer = null;
        state.runningSessionId = null;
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
    setRunningUI(false);
    toast(err.message);
  }
}

async function publishVersion(versionId) {
  if (!state.activeSiteId) return;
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
    if (e.key === "Enter" && !e.shiftKey) {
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
  $("#reset-client-btn").addEventListener("click", () => {
    if (state.runningSessionId) return toast("Detén la sesión actual antes de reiniciar.");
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
  $("#close-rail").addEventListener("click", () => { $("#shell").dataset.rail = "closed"; });
  $("#open-rail").addEventListener("click", () => {
    const sh = $("#shell");
    sh.dataset.rail = sh.dataset.rail === "closed" ? "open" : "closed";
  });
  $("#toggle-artifact").addEventListener("click", () => {
    const open = $("#shell").dataset.artifact !== "open";
    setArtifactOpen(open);
    if (open) renderArtifact();
  });
  $("#close-artifact").addEventListener("click", () => setArtifactOpen(false));
  for (const b of $$("[data-art-tab]")) {
    b.addEventListener("click", () => {
      state.artifactTab = b.dataset.artTab;
      renderArtifact();
    });
  }
  for (const b of $$("[data-vp]")) {
    b.addEventListener("click", () => {
      state.viewport = b.dataset.vp;
      renderArtifact();
    });
  }
  $("#publish-btn").addEventListener("click", () => publishVersion(null));
  $("#rebuild-btn").addEventListener("click", () => rebuildVersion());
}

async function boot() {
  loadSaved();
  wireEvents();
  try {
    const [cfg, caps] = await Promise.all([
      api("GET", "/v1/config", undefined, null),
      api("GET", "/v1/capabilities", undefined, null).catch(() => null),
    ]);
    state.config = cfg;
    state.capabilities = caps;
  } catch {}
  if (state.account?.token) {
    await Promise.all([refreshBackends(), refreshSites()]);
    if (state.activeSiteId && state.sites.some((s) => s.id === state.activeSiteId)) {
      await loadActiveSite(state.activeSiteId, true);
    } else {
      state.activeSiteId = null;
      renderAll();
    }
  } else {
    renderBackends();
    renderAll();
  }
}

boot();
