import {
  BUSINESS_PRESETS,
  BUTTON_SIZE_OPTIONS,
  COLOR_PALETTES,
  STYLE_OPTIONS,
  applyProposedActionsToDraft,
  buildWhatsAppShareUrl,
  cleanWhatsAppDigits,
  computeOnboardingTasks,
  computePublishChecklist,
  formatMxn,
  generateSku,
  getPresetById,
  parseOpenFoodFactsProduct,
  parsePriceToCents,
  parseVariantsLine,
  renderLocalPreviewHtml,
  renderQrSvg,
  slugifyStoreName,
  validateClabe,
} from "./facil_logic.js";

const STUDIO_STORE_KEY = "ism.studio.v1";
const FACIL_DRAFT_KEY = "ism.facil.draft.v1";
const FACIL_GUIDE_KEY = "ism.facil.guide.v1";

const $ = (sel) => document.querySelector(sel);
const $$ = (sel) => Array.from(document.querySelectorAll(sel));
const isSafePublishedUrl = (url) => /^https?:\/\//i.test(String(url || ""));

function h(tag, attrs = {}, ...children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v === null || v === undefined || v === false) continue;
    if (k.startsWith("on") && typeof v === "function") el.addEventListener(k.slice(2), v);
    else if (k === "checked" || k === "disabled" || k === "selected" || k === "hidden" || k === "value") el[k] = v;
    else el.setAttribute(k, v === true ? "" : String(v));
  }
  for (const c of children.flat()) {
    if (c === null || c === undefined || c === false) continue;
    el.append(typeof c === "string" ? document.createTextNode(c) : c);
  }
  return el;
}

const state = {
  step: 1,
  viewport: "mobile",
  config: { payments_mode: "off", dev_signup: false, ai_editor: { configured: false, provider: "local-parser" } },
  account: null, // shared with Studio: { handle, name, token, providerId }
  siteId: null,
  slug: null,
  published: false,
  publishedUrl: null,
  syncStatus: "saved", // saved | saving | local | error
  undoStack: [],
  editingProductIdx: null, // null = closed, -1 = new, >=0 = edit existing
  pendingDeleteIdx: null,
  productError: "",
  productDraft: null,
  publishing: false,
  publishConfirmOpen: false,
  publishError: "",
  listeningField: null,
  showTokenConnect: false,
  guideOpen: true,
  guideSelectedTaskId: null,
  presetTouched: false,
  styleTouched: false,
  converseInput: "",
  converseBusy: false,
  converseError: "",
  converseResult: null, // { reply, engine, actions, insights, blocked_reason }
  payoutSummary: null, // { configured, clabe_last4, pey_bank_account_id, holder_name, codi_status }
  payoutInput: { clabe: "", peyAccountId: "", holderName: "" },
  draft: {
    presetId: "comida",
    name: "",
    tagline: "",
    about: "",
    theme: "editorial-luxury",
    accent: "#b45309",
    buttonSize: "md",
    promoBanner: "",
    logo_url: "",
    cover_url: "",
    contact: { whatsapp: "", address: "", hours: "", email: "" },
    faq: [],
    products: [],
  },
};

let toastTimer = null;
let previewTimer = null;
let syncQueue = Promise.resolve();
function toast(msg) {
  const el = $("#toast");
  if (!el) return;
  el.textContent = msg;
  el.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove("show"), 3000);
}

function loadLocalState() {
  try {
    const studioRaw = JSON.parse(localStorage.getItem(STUDIO_STORE_KEY) || "null");
    if (studioRaw?.account?.token) state.account = studioRaw.account;
    if (studioRaw?.activeSiteId) state.siteId = studioRaw.activeSiteId;
  } catch {}
  try {
    const draftRaw = JSON.parse(localStorage.getItem(FACIL_DRAFT_KEY) || "null");
    if (draftRaw && typeof draftRaw === "object") {
      if (draftRaw.draft) state.draft = { ...state.draft, ...draftRaw.draft, contact: { ...state.draft.contact, ...(draftRaw.draft.contact || {}) } };
      if (draftRaw.siteId && !state.siteId) state.siteId = draftRaw.siteId;
      if (draftRaw.slug) state.slug = draftRaw.slug;
      if (draftRaw.published) state.published = Boolean(draftRaw.published);
      if (isSafePublishedUrl(draftRaw.publishedUrl)) state.publishedUrl = draftRaw.publishedUrl;
      if (draftRaw.payoutSummary?.configured) state.payoutSummary = draftRaw.payoutSummary;
    }
  } catch {}
}

function saveLocalState() {
  try {
    localStorage.setItem(FACIL_DRAFT_KEY, JSON.stringify({
      draft: state.draft,
      siteId: state.siteId,
      slug: state.slug,
      published: state.published,
      publishedUrl: state.publishedUrl,
      payoutSummary: state.payoutSummary,
    }));
  } catch (err) {
    if (err?.name === "QuotaExceededError") toast("El almacenamiento local está lleno. Quita alguna foto o descarga una copia HTML.");
  }
  try {
    const prev = JSON.parse(localStorage.getItem(STUDIO_STORE_KEY) || "{}") || {};
    localStorage.setItem(STUDIO_STORE_KEY, JSON.stringify({
      ...prev,
      account: state.account || prev.account || null,
      activeSiteId: state.siteId || prev.activeSiteId || null,
    }));
  } catch {}
}

function pushUndoSnapshot() {
  state.undoStack.push(JSON.parse(JSON.stringify(state.draft)));
  if (state.undoStack.length > 25) state.undoStack.shift();
  const btn = $("#undo-btn");
  if (btn) btn.disabled = state.undoStack.length === 0;
}

function undoLastChange() {
  if (!state.undoStack.length) return;
  state.draft = state.undoStack.pop();
  const btn = $("#undo-btn");
  if (btn) btn.disabled = state.undoStack.length === 0;
  saveLocalState();
  updatePreview();
  scheduleServerSync();
  renderAll();
  toast("Cambio deshecho");
}

async function api(method, path, body, tokenOverride) {
  const headers = { "content-type": "application/json" };
  const tok = tokenOverride !== undefined ? tokenOverride : state.account?.token;
  if (tok) headers.authorization = `Bearer ${tok}`;
  const r = await fetch(path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) {
    const err = new Error(j?.error?.message || `HTTP ${r.status}`);
    err.code = j?.error?.code;
    err.status = r.status;
    throw err;
  }
  return j;
}

async function ensureServerAccount() {
  if (state.account?.token && state.account?.providerId) return state.account;
  if (!state.config.dev_signup) return null;
  const suffix = Math.random().toString(36).slice(2, 7);
  const u = await api("POST", "/v1/users", { handle: `comerciante_${suffix}`, name: state.draft.name || "Mi Negocio" }, null);
  const prov = await api("POST", "/v1/providers", { display_name: state.draft.name || "Mi Negocio", kind: "HUMAN", capabilities: ["commerce"] }, u.token);
  state.account = { handle: u.user.handle, name: u.user.name, token: u.token, providerId: prov.id };
  saveLocalState();
  return state.account;
}

function setSaveStatus(mode, text) {
  state.syncStatus = mode;
  const el = $("#save-status");
  if (el) el.textContent = text;
}

function updatePreview() {
  const frame = $("#live-preview-frame");
  if (!frame) return;
  frame.srcdoc = renderLocalPreviewHtml(state.draft);
  const titleEl = $("#preview-title");
  if (titleEl) titleEl.textContent = state.draft.name?.trim() ? `Vista previa · ${state.draft.name.trim()}` : "Así se ve tu página";
}

function schedulePreview() {
  clearTimeout(previewTimer);
  previewTimer = setTimeout(updatePreview, 180);
}

function buildServerProductsPayload() {
  const used = [];
  return (state.draft.products || [])
    .filter((p) => p && p.active !== false && Number(p.price_cents) > 0)
    .map((p, idx) => {
      const sku = p.sku && /^[A-Za-z0-9_-]{1,32}$/.test(p.sku) ? p.sku : generateSku(p.name, idx, used);
      used.push(sku);
      p.sku = sku;
      const item = {
        sku,
        name: String(p.name || "Producto").slice(0, 80),
        price_cents: Number(p.price_cents),
        category: String(p.category || "General").slice(0, 40),
        description: String(p.description || "").slice(0, 240),
        shippable: p.shippable !== false,
      };
      if (p.image_url && (p.image_url.startsWith("/media/") || p.image_url.startsWith("https://"))) {
        item.image_url = p.image_url;
      }
      if (Array.isArray(p.variants) && p.variants.length) {
        item.variants = p.variants;
      }
      return item;
    });
}

async function syncToServerNow({ createIfMissing = false } = {}) {
  const name = state.draft.name.trim();
  if (name.length < 2) return null;
  const acc = await ensureServerAccount().catch(() => null);
  if (!acc) {
    setSaveStatus("local", "Guardado aquí");
    return null;
  }

  setSaveStatus("saving", "Guardando…");
  try {
    const style = STYLE_OPTIONS.find((s) => s.id === state.draft.theme) || STYLE_OPTIONS[0];
    const specPayload = {
      name: name.slice(0, 80),
      tagline: (state.draft.tagline.trim() || "Pedidos en línea").slice(0, 140),
      about: state.draft.about.trim().slice(0, 800),
      theme: style.id,
      accent: state.draft.accent || "#0f766e",
      palette: {
        bg: style.bg,
        surface: style.surface,
        text: style.text,
        accent: state.draft.accent || "#0f766e",
      },
      contact: {
        whatsapp: cleanWhatsAppDigits(state.draft.contact.whatsapp),
        email: state.draft.contact.email.trim(),
        address: [state.draft.contact.address.trim(), state.draft.contact.hours.trim()].filter(Boolean).join(" · ").slice(0, 180),
      },
      faq: (state.draft.faq || []).filter((f) => f?.q && f?.a).slice(0, 6),
    };
    if (state.draft.logo_url && (state.draft.logo_url.startsWith("/media/") || state.draft.logo_url.startsWith("https://"))) {
      specPayload.logo_url = state.draft.logo_url;
    }

    if (!state.siteId) {
      if (!createIfMissing) {
        setSaveStatus("local", "Guardado aquí");
        return null;
      }
      const suffix = Math.random().toString(36).slice(2, 6);
      const slug = slugifyStoreName(name, suffix);
      const created = await api("POST", "/v1/sites", { provider_id: acc.providerId, slug, ...specPayload });
      state.siteId = created.id;
      state.slug = created.slug;
    } else {
      await api("POST", `/v1/sites/${state.siteId}/spec`, specPayload);
    }

    const products = buildServerProductsPayload();
    if (products.length) {
      await api("POST", `/v1/sites/${state.siteId}/products`, { products });
    }

    // Sync DocumentIR (single source of truth): cover image, button size tokens, promo eyebrow
    try {
      const docRes = await api("GET", `/v1/sites/${state.siteId}/document`);
      const docOps = [];
      const btnSpec = BUTTON_SIZE_OPTIONS[state.draft.buttonSize] || BUTTON_SIZE_OPTIONS.md;
      docOps.push({
        op: "tokens.set",
        tokens: {
          "btn-pad": btnSpec.pad,
          "btn-font-size": btnSpec.fontSize,
          "btn-radius": btnSpec.radius,
          "btn-sm-pad": btnSpec.smPad,
          "btn-sm-font-size": btnSpec.smFontSize,
        },
      });
      if (state.draft.cover_url && (state.draft.cover_url.startsWith("/media/") || state.draft.cover_url.startsWith("https://"))) {
        docOps.push({ op: "node.set_asset", node_id: "hero_main", url: state.draft.cover_url, role: "hero", alt: name });
      }
      if (state.draft.promoBanner && state.draft.promoBanner.trim()) {
        docOps.push({ op: "node.set_text", node_id: "hero_main", field: "eyebrow", value: state.draft.promoBanner.trim().slice(0, 120) });
      }
      if (docOps.length) {
        await api("POST", `/v1/sites/${state.siteId}/document/patch`, {
          expected_revision: docRes.revision,
          ops: docOps,
        });
      }
    } catch {}

    // Sync optional merchant payout account (CLABE / Pey) without storing full 18-digit CLABE in SiteSpec or localStorage
    await syncPayoutAccountIfNeeded(acc, { strict: false });

    saveLocalState();
    setSaveStatus("saved", "Guardado");
    return state.siteId;
  } catch (err) {
    setSaveStatus("error", "Guardado aquí");
    if (createIfMissing) throw err;
    return null;
  }
}

let syncTimer = null;
function syncToServer(options = {}) {
  clearTimeout(syncTimer);
  const run = syncQueue.then(() => syncToServerNow(options));
  syncQueue = run.catch(() => null);
  return run;
}

function scheduleServerSync() {
  saveLocalState();
  schedulePreview();
  clearTimeout(syncTimer);
  syncTimer = setTimeout(() => {
    syncToServer({ createIfMissing: Boolean(state.account?.token || state.config.dev_signup) }).catch(() => {});
  }, 550);
}

async function handleImageFile(file, role) {
  if (!file) return "";
  if (file.size > 5 * 1024 * 1024) {
    toast("La foto es muy pesada (máximo 5 MB).");
    return "";
  }
  // If we have a live site (or can create one), upload directly to /v1/sites/:id/media
  let siteId = state.siteId;
  if (!siteId && state.draft.name.trim().length >= 2 && (state.account?.token || state.config.dev_signup)) {
    siteId = await syncToServer({ createIfMissing: true });
  }
  if (siteId && state.account?.token) {
    try {
      const fd = new FormData();
      fd.append("file", file);
      fd.append("role", role || "product");
      const r = await fetch(`/v1/sites/${siteId}/media`, {
        method: "POST",
        headers: { authorization: `Bearer ${state.account.token}` },
        body: fd,
      });
      if (r.ok) {
        const j = await r.json();
        if (j?.url) return j.url;
      }
    } catch {}
  }
  // Instant offline/local fallback via Data URL, downscaled for localStorage.
  return await new Promise((resolve) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result !== "string") return resolve("");
      const img = new Image();
      img.onload = () => {
        const scale = Math.min(1, 1200 / Math.max(img.naturalWidth || 1, img.naturalHeight || 1));
        const canvas = document.createElement("canvas");
        canvas.width = Math.max(1, Math.round((img.naturalWidth || 1) * scale));
        canvas.height = Math.max(1, Math.round((img.naturalHeight || 1) * scale));
        const ctx = canvas.getContext("2d");
        ctx?.drawImage(img, 0, 0, canvas.width, canvas.height);
        resolve(canvas.toDataURL("image/jpeg", 0.82));
      };
      img.onerror = () => resolve(reader.result);
      img.src = reader.result;
    };
    reader.onerror = () => resolve("");
    reader.readAsDataURL(file);
  });
}

function startVoiceInput(fieldName, onText) {
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SR) {
    toast("Tu navegador no tiene dictado por voz; puedes escribirlo normalmente.");
    return;
  }
  try {
    const rec = new SR();
    rec.lang = "es-MX";
    rec.interimResults = false;
    rec.maxAlternatives = 1;
    state.listeningField = fieldName;
    renderStep();
    rec.onresult = (e) => {
      const spoken = e.results?.[0]?.[0]?.transcript?.trim();
      state.listeningField = null;
      if (spoken) {
        pushUndoSnapshot();
        onText(spoken);
        scheduleServerSync();
        toast("Texto dictado agregado");
      }
      renderStep();
    };
    rec.onerror = () => {
      state.listeningField = null;
      renderStep();
      toast("No se pudo escuchar el micrófono.");
    };
    rec.onend = () => {
      state.listeningField = null;
      renderStep();
    };
    rec.start();
  } catch {
    state.listeningField = null;
    toast("No se pudo iniciar el micrófono.");
  }
}

function applyPreset(presetId) {
  const p = getPresetById(presetId);
  pushUndoSnapshot();
  state.presetTouched = true;
  const prevPreset = getPresetById(state.draft.presetId);
  state.draft.presetId = p.id;
  state.draft.theme = p.defaultTheme;
  state.draft.accent = p.defaultAccent;
  if (!state.draft.tagline || state.draft.tagline === prevPreset.tagline) state.draft.tagline = p.tagline;
  if (!state.draft.about || state.draft.about === prevPreset.about) state.draft.about = p.about;
  if (!state.draft.faq?.length || JSON.stringify(state.draft.faq) === JSON.stringify(prevPreset.faq)) {
    state.draft.faq = p.faq.map((x) => ({ ...x }));
  }
  scheduleServerSync();
  renderAll();
}

function loadSampleProductsForPreset() {
  const p = getPresetById(state.draft.presetId);
  pushUndoSnapshot();
  const existingSkus = (state.draft.products || []).map((x) => x.sku).filter(Boolean);
  const samples = p.sampleProducts.map((sp, i) => ({
    sku: generateSku(sp.name, i, existingSkus),
    name: sp.name,
    price_cents: sp.price_cents,
    category: sp.category,
    description: sp.description,
    variants: sp.variants || [],
    shippable: sp.shippable !== false,
    image_url: "",
    active: true,
  }));
  state.draft.products = [...(state.draft.products || []), ...samples];
  scheduleServerSync();
  renderAll();
  toast("Se agregaron 3 productos de ejemplo. Tócalos para cambiarles el precio o nombre.");
}

async function syncPayoutAccountIfNeeded(acc, { strict = false } = {}) {
  const rawClabe = state.payoutInput?.clabe || "";
  const rawPeyId = (state.payoutInput?.peyAccountId || "").trim();
  if (!rawClabe.trim() && !rawPeyId) return state.payoutSummary;

  const clabeCheck = validateClabe(rawClabe);
  if (!clabeCheck.empty && !clabeCheck.valid) {
    if (strict) throw new Error(clabeCheck.error || "CLABE inválida");
    return null;
  }
  if (!acc?.providerId) return null;

  const res = await api("POST", `/v1/providers/${acc.providerId}/payout-account`, {
    ...(clabeCheck.normalized ? { clabe: clabeCheck.normalized } : {}),
    ...(rawPeyId ? { pey_bank_account_id: rawPeyId } : {}),
    ...(state.payoutInput.holderName.trim() ? { holder_name: state.payoutInput.holderName.trim() } : state.draft.name.trim() ? { holder_name: state.draft.name.trim() } : {}),
  });
  state.payoutSummary = res;
  state.payoutInput.clabe = "";
  state.payoutInput.peyAccountId = "";
  saveLocalState();
  return res;
}

async function savePayoutAccountFromStep4() {
  const clabeCheck = validateClabe(state.payoutInput.clabe);
  if (!clabeCheck.empty && !clabeCheck.valid) {
    toast(clabeCheck.error || "Revisa los 18 dígitos de tu CLABE.");
    $("#f-clabe")?.focus();
    return;
  }
  if (clabeCheck.empty && !state.payoutInput.peyAccountId.trim()) {
    toast("Escribe tu CLABE de 18 dígitos o tu ID de cuenta Pey.");
    $("#f-clabe")?.focus();
    return;
  }
  try {
    const acc = await ensureServerAccount();
    if (!acc) {
      toast("Conecta tu cuenta primero para guardar la CLABE.");
      return;
    }
    await syncPayoutAccountIfNeeded(acc, { strict: true });
    toast("Cuenta destino guardada (0% custodia).");
    renderStep();
  } catch (err) {
    toast(err?.message || "No se pudo guardar la cuenta.");
  }
}

async function refreshPayoutAccountStatus() {
  if (!state.account?.providerId) return;
  try {
    const res = await api("POST", `/v1/providers/${state.account.providerId}/payout-account/refresh`, {});
    state.payoutSummary = res;
    saveLocalState();
    renderStep();
    toast(res?.codi_status === "ACTIVE" ? "Cuenta verificada y activa en Pey." : `Estado en Pey: ${res?.codi_status || "PENDING"}`);
  } catch (err) {
    toast(err?.message || "No se pudo consultar el estado en Pey.");
  }
}

async function publishStoreNow() {
  if (state.publishing) return;
  const clabeCheck = validateClabe(state.payoutInput.clabe);
  if (!clabeCheck.empty && !clabeCheck.valid) {
    state.step = 4;
    renderAll();
    toast(`Revisa tu CLABE antes de publicar: ${clabeCheck.error}`);
    $("#f-clabe")?.focus();
    return;
  }
  const check = computePublishChecklist(state.draft);
  if (!check.canPublish) {
    const firstMissing = check.items.find((i) => i.required && !i.done);
    if (firstMissing) {
      state.step = firstMissing.step;
      renderAll();
      toast(`Antes de publicar falta: ${firstMissing.label}`);
    }
    return;
  }

  if (!state.publishConfirmOpen) {
    state.publishConfirmOpen = true;
    state.publishError = "";
    renderAll();
    return;
  }
  state.publishing = true;
  state.publishConfirmOpen = false;
  state.publishError = "";
  renderAll();
  const btn = $("#publish-now-btn");
  if (btn) { btn.disabled = true; btn.textContent = "Publicando tu página…"; }

  try {
    const siteId = await syncToServer({ createIfMissing: true });
    if (!siteId || !state.account?.token) {
      // Server doesn't allow anonymous signup and user hasn't entered a token yet
      state.published = false;
      state.showTokenConnect = true;
      renderAll();
      toast("Tu página está lista. Puedes descargarla en HTML o conectar tu cuenta para publicarla en línea.");
      return;
    }

    const res = await api("POST", `/v1/sites/${siteId}/publish`, {});
    if (state.account) {
      await syncPayoutAccountIfNeeded(state.account, { strict: true }).catch((err) => {
        toast(err?.message || "Tienda publicada, pero revisa tu CLABE en Paso 4.");
      });
    }
    const slug = res?.site?.slug || state.slug;
    state.slug = slug;
    state.published = true;
    state.publishedUrl = `${location.origin}/s/${slug}/`;
    saveLocalState();
    setSaveStatus("saved", "Publicada");
    renderAll();
    window.scrollTo({ top: 0, behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
    toast("¡Listo! Tu página ya está publicada.");
  } catch {
    state.publishError = "No se pudo publicar ahora. Revisa tu conexión e inténtalo de nuevo.";
  } finally {
    state.publishing = false;
    renderAll();
  }
}

function downloadPrintableQrPoster(storeName, storeUrl) {
  const svgStr = renderQrSvg(storeUrl, { size: 420, fg: "#18181b", bg: "#ffffff" });
  const img = new Image();
  const blob = new Blob([svgStr], { type: "image/svg+xml;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  img.onload = () => {
    const canvas = document.createElement("canvas");
    canvas.width = 720;
    canvas.height = 960;
    const ctx = canvas.getContext("2d");
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = state.draft.accent || "#0f766e";
    ctx.fillRect(0, 0, canvas.width, 28);
    ctx.fillStyle = "#18181b";
    ctx.textAlign = "center";
    ctx.font = "700 44px Georgia, serif";
    ctx.fillText((storeName || "Mi Tienda").slice(0, 28), 360, 128);
    ctx.fillStyle = "#52525b";
    ctx.font = "500 24px system-ui, sans-serif";
    ctx.fillText("Escanea para ver nuestro catálogo y pedir", 360, 178);
    ctx.drawImage(img, 150, 230, 420, 420);
    ctx.fillStyle = "#18181b";
    ctx.font = "600 20px system-ui, sans-serif";
    ctx.fillText(storeUrl.replace(/^https?:\/\//, "").slice(0, 48), 360, 720);
    ctx.fillStyle = "#71717a";
    ctx.font = "400 18px system-ui, sans-serif";
    ctx.fillText("Pedidos en línea · Hecho con ISyMarket", 360, 880);
    URL.revokeObjectURL(url);

    const a = document.createElement("a");
    a.href = canvas.toDataURL("image/png");
    a.download = `qr-${slugifyStoreName(storeName || "mi-tienda")}.png`;
    a.click();
    toast("Cartel con QR descargado listo para imprimir");
  };
  img.src = url;
}

function downloadOfflineHtml() {
  const html = renderLocalPreviewHtml(state.draft);
  const blob = new Blob([html], { type: "text/html;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `${slugifyStoreName(state.draft.name || "mi-pagina")}.html`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  toast("Página descargada en archivo HTML");
}

/* ============================================================================
 * Step Renderers
 * ============================================================================ */

function renderStep1() {
  const d = state.draft;
  const listeningName = state.listeningField === "name";
  const listeningTag = state.listeningField === "tagline";

  return h("div", { class: "step-container" },
    h("div", { class: "step-head" },
      h("h1", { tabindex: "-1" }, "Cuéntanos de tu negocio"),
      h("p", {}, "No necesitas saber nada de computadoras ni diseño. Solo escribe o dicta tu nombre y elige a qué te dedicas."),
    ),

    h("div", { class: "field" },
      h("label", { for: "f-name" }, "¿Cómo se llama tu negocio? (obligatorio)"),
      h("div", { class: "input-with-mic" },
        h("input", {
          id: "f-name",
          class: "input",
          placeholder: "Ej. Tacos Doña Lupe, Panadería Sol, Estética Rosa",
          value: d.name,
          "aria-required": "true",
          "aria-invalid": String(d.name || "").trim().length >= 2 ? "false" : "true",
          oninput: (e) => {
            if (!state.draft.name) pushUndoSnapshot();
            state.draft.name = e.target.value;
            scheduleServerSync();
            updateChecklistBanner();
            renderGuideOverlay();
          },
        }),
        h("button", {
          type: "button",
          class: "mic-btn" + (listeningName ? " listening" : ""),
          "aria-label": "Dictar nombre de tu negocio con voz",
          onclick: () => startVoiceInput("name", (txt) => { state.draft.name = txt; }),
        }, listeningName ? "Escuchando…" : "Dictar"),
      ),
    ),

    h("div", { class: "field" },
      h("label", {}, "¿A qué te dedicas?"),
      h("span", { class: "field-help" }, "Al elegir tu giro, preparamos textos, colores y ejemplos listos para editar."),
      h("div", { class: "preset-grid", role: "group", "aria-label": "Giro del negocio" },
        ...BUSINESS_PRESETS.map((p) =>
          h("button", {
            type: "button",
            class: "choice-card" + (d.presetId === p.id ? " on" : ""),
            "aria-pressed": d.presetId === p.id ? "true" : "false",
            onclick: () => applyPreset(p.id),
          },
            h("strong", {}, p.title),
            h("span", {}, p.examples),
          ),
        ),
      ),
    ),

    h("div", { class: "field" },
      h("label", { for: "f-tagline" }, "En una frase corta, ¿qué hace especial a tu negocio?"),
      h("div", { class: "input-with-mic" },
        h("input", {
          id: "f-tagline",
          class: "input",
          placeholder: "Ej. Tacos al pastor hechos al momento desde 1998",
          value: d.tagline,
          oninput: (e) => {
            state.draft.tagline = e.target.value;
            scheduleServerSync();
          },
        }),
        h("button", {
          type: "button",
          class: "mic-btn" + (listeningTag ? " listening" : ""),
          "aria-label": "Dictar frase corta con voz",
          onclick: () => startVoiceInput("tagline", (txt) => { state.draft.tagline = txt; }),
        }, listeningTag ? "Escuchando…" : "Dictar"),
      ),
    ),
  );
}

function renderStep2() {
  const d = state.draft;
  const logoInput = h("input", {
    type: "file",
    accept: "image/png,image/jpeg,image/webp",
    hidden: true,
    onchange: async (e) => {
      const f = e.target.files?.[0];
      if (!f) return;
      pushUndoSnapshot();
      const url = await handleImageFile(f, "logo");
      if (url) {
        state.draft.logo_url = url;
        scheduleServerSync();
        renderStep();
        toast("Logo guardado");
      }
    },
  });
  const coverInput = h("input", {
    type: "file",
    accept: "image/png,image/jpeg,image/webp",
    hidden: true,
    onchange: async (e) => {
      const f = e.target.files?.[0];
      if (!f) return;
      pushUndoSnapshot();
      const url = await handleImageFile(f, "hero");
      if (url) {
        state.draft.cover_url = url;
        scheduleServerSync();
        renderStep();
        toast("Foto de portada guardada");
      }
    },
  });

  return h("div", { class: "step-container" },
    h("div", { class: "step-head" },
      h("h1", { tabindex: "-1" }, "Elige el estilo y tus fotos"),
      h("p", {}, "Toca un estilo y un color para ver cómo cambia tu página al instante. Si aún no tienes fotos, puedes subirlas después."),
    ),

    h("div", { class: "field" },
      h("label", {}, "Estilo de tu página"),
      h("div", { class: "style-grid" },
        ...STYLE_OPTIONS.map((st) =>
          h("button", {
            type: "button",
            class: "choice-card" + (d.theme === st.id ? " on" : ""),
            "aria-pressed": d.theme === st.id ? "true" : "false",
            onclick: () => {
              pushUndoSnapshot();
              state.styleTouched = true;
              state.draft.theme = st.id;
              scheduleServerSync();
              renderAll();
            },
          },
            h("div", { class: "style-swatch", style: `background:${st.bg}` },
              h("span", { class: "style-bar", style: `background:${st.text}` }),
              h("span", { class: "style-dot", style: `background:${d.accent}` }),
            ),
            h("strong", {}, st.label),
            h("span", {}, st.desc),
          ),
        ),
      ),
    ),

    h("div", { class: "field" },
      h("label", {}, "Color principal de tus botones"),
      h("div", { class: "color-grid" },
        ...COLOR_PALETTES.map((c) =>
          h("button", {
            type: "button",
            class: "color-btn" + (d.accent === c.hex ? " on" : ""),
            "aria-pressed": d.accent === c.hex ? "true" : "false",
            onclick: () => {
              pushUndoSnapshot();
              state.styleTouched = true;
              state.draft.accent = c.hex;
              scheduleServerSync();
              renderAll();
            },
          },
            h("span", { class: "swatch", style: `background:${c.hex}` }),
            h("span", {}, c.label),
          ),
        ),
      ),
    ),

    h("div", { class: "field" },
      h("label", {}, "Tamaño de los botones"),
      h("div", { class: "style-grid" },
        ...Object.entries(BUTTON_SIZE_OPTIONS).map(([sizeId, spec]) =>
          h("button", {
            type: "button",
            class: "choice-card" + ((d.buttonSize || "md") === sizeId ? " on" : ""),
            "aria-pressed": (d.buttonSize || "md") === sizeId ? "true" : "false",
            onclick: () => {
              pushUndoSnapshot();
              state.styleTouched = true;
              state.draft.buttonSize = sizeId;
              scheduleServerSync();
              renderAll();
            },
          },
            h("strong", {}, spec.label),
            h("span", {}, sizeId === "lg" ? "Más visibles y fáciles de tocar en celular" : sizeId === "sm" ? "Más compactos y discretos" : "Tamaño equilibrado"),
          ),
        ),
      ),
    ),

    h("div", { class: "field" },
      h("label", {}, "Tus fotos (opcional)"),
      h("div", { class: "upload-row" },
        h("div", { class: "upload-card" },
          h("strong", {}, "Foto o logo del negocio"),
          d.logo_url ? h("img", { class: "upload-thumb", src: d.logo_url, alt: "Logo del negocio" }) : h("span", { class: "field-help" }, "Se muestra arriba junto al nombre."),
          logoInput,
          h("div", { class: "upload-actions" },
            h("button", { type: "button", class: "btn-secondary btn-sm", onclick: () => logoInput.click() }, d.logo_url ? "Cambiar logo" : "Subir logo"),
            d.logo_url ? h("button", { type: "button", class: "btn-danger btn-sm", onclick: () => { pushUndoSnapshot(); state.draft.logo_url = ""; scheduleServerSync(); renderStep(); } }, "Quitar") : null,
          ),
        ),
        h("div", { class: "upload-card" },
          h("strong", {}, "Foto principal de portada"),
          d.cover_url ? h("img", { class: "upload-thumb", src: d.cover_url, alt: "Foto de portada" }) : h("span", { class: "field-help" }, "Una foto de tu local o tu producto estrella."),
          coverInput,
          h("div", { class: "upload-actions" },
            h("button", { type: "button", class: "btn-secondary btn-sm", onclick: () => coverInput.click() }, d.cover_url ? "Cambiar foto" : "Subir foto"),
            d.cover_url ? h("button", { type: "button", class: "btn-danger btn-sm", onclick: () => { pushUndoSnapshot(); state.draft.cover_url = ""; scheduleServerSync(); renderStep(); } }, "Quitar") : null,
          ),
        ),
      ),
    ),
  );
}

function renderProductEditorForm() {
  const isNew = state.editingProductIdx === -1;
  const existing = isNew ? null : state.draft.products[state.editingProductIdx];
  if (!state.productDraft || state.productDraft.index !== state.editingProductIdx) {
    state.productDraft = { index: state.editingProductIdx, name: existing?.name || "", price: existing ? String((existing.price_cents / 100).toFixed(existing.price_cents % 100 ? 2 : 0)) : "", category: existing?.category || "", description: existing?.description || "", variants: existing?.variants?.[0]?.options?.join(", ") || "", image: existing?.image_url || "", pickup: existing?.shippable === false };
  }
  const pd = state.productDraft;
  let tempImage = pd.image;

  const nameInp = h("input", { id: "p-name", class: "input", placeholder: "Ej. Orden de 4 tacos al pastor", value: pd.name, oninput: (e) => { pd.name = e.target.value; } });
  const priceInp = h("input", {
    id: "p-price",
    class: "input",
    inputmode: "decimal",
    placeholder: "Ej. 85 o 0.01",
    value: pd.price,
    oninput: (e) => { pd.price = e.target.value; },
  });
  const catInp = h("input", { id: "p-cat", class: "input", placeholder: "Ej. Platillos, Bebidas, Ropa", value: pd.category, oninput: (e) => { pd.category = e.target.value; } });
  const descInp = h("textarea", { id: "p-desc", class: "textarea", placeholder: "Cuenta brevemente qué incluye o de qué está hecho (opcional)", value: pd.description, oninput: (e) => { pd.description = e.target.value; } });
  const varsInp = h("input", { id: "p-vars", class: "input", placeholder: "Ej. Chico, Mediano, Grande (opcional)", value: pd.variants, oninput: (e) => { pd.variants = e.target.value; } });
  const pickupChk = h("input", { type: "checkbox", id: "p-pickup", checked: pd.pickup, onchange: (e) => { pd.pickup = e.target.checked; } });

  const syncDraftFields = () => {
    Object.assign(pd, {
      name: nameInp.value,
      price: priceInp.value,
      category: catInp.value,
      description: descInp.value,
      variants: varsInp.value,
      image: tempImage,
      pickup: pickupChk.checked,
    });
  };

  const photoFile = h("input", {
    type: "file",
    accept: "image/png,image/jpeg,image/webp",
    hidden: true,
    onchange: async (e) => {
      const f = e.target.files?.[0];
      if (!f) return;
      const url = await handleImageFile(f, "product");
      if (url) {
        tempImage = url;
        syncDraftFields();
        renderStep();
        toast("Foto lista");
      }
    },
  });
  const imgUrlInp = h("input", {
    id: "p-img-url",
    class: "input",
    type: "url",
    placeholder: "O pega enlace de imagen (https://...)",
    value: tempImage.startsWith("data:") ? "" : tempImage,
    oninput: (e) => {
      const v = e.target.value.trim();
      if (!v || /^(\/media\/|https?:\/\/)/i.test(v)) {
        tempImage = v;
        pd.image = v;
        const wrap = $("#p-thumb-wrap");
        if (wrap) {
          wrap.replaceChildren(
            v
              ? h("img", { class: "upload-thumb", src: v, alt: "Foto del producto" })
              : h("span", { class: "field-help" }, "Una foto real del producto aumenta tus ventas."),
          );
        }
      }
    },
  });

  const saveProduct = (e) => {
    e.preventDefault();
    const cleanName = nameInp.value.trim();
    if (cleanName.length < 2) {
      Object.assign(pd, { name: nameInp.value, price: priceInp.value, category: catInp.value, description: descInp.value, variants: varsInp.value, image: tempImage, pickup: pickupChk.checked });
      state.productError = "Escribe el nombre del producto (al menos 2 letras).";
      renderStep();
      requestAnimationFrame(() => $("#p-name")?.focus());
      return;
    }
    const parsedPrice = parsePriceToCents(priceInp.value);
    if (!parsedPrice.ok) {
      Object.assign(pd, { name: nameInp.value, price: priceInp.value, category: catInp.value, description: descInp.value, variants: varsInp.value, image: tempImage, pickup: pickupChk.checked });
      state.productError = parsedPrice.error;
      renderStep();
      requestAnimationFrame(() => $("#p-price")?.focus());
      return;
    }
    state.productError = "";
    pushUndoSnapshot();
    const existingSkus = state.draft.products.map((x) => x.sku).filter(Boolean);
    const nextItem = {
      sku: existing?.sku || generateSku(cleanName, state.draft.products.length, existingSkus),
      name: cleanName.slice(0, 80),
      price_cents: parsedPrice.cents,
      category: catInp.value.trim().slice(0, 40) || "General",
      description: descInp.value.trim().slice(0, 240),
      variants: parseVariantsLine(varsInp.value, "Opciones"),
      shippable: !pickupChk.checked,
      image_url: tempImage,
      active: existing ? existing.active !== false : true,
    };
    if (isNew) state.draft.products.push(nextItem);
    else state.draft.products[state.editingProductIdx] = nextItem;
    state.editingProductIdx = null;
    state.productDraft = null;
    scheduleServerSync();
    renderAll();
    toast(isNew ? "Producto agregado" : "Producto actualizado");
  };

  const offQueryInp = h("input", {
    id: "p-off-query",
    class: "input",
    placeholder: "Código de barras (ej. 7501055300075) o nombre (ej. leche lala)",
  });
  const offStatus = h("span", { class: "field-help", id: "p-off-status", "aria-live": "polite" });
  const offResults = h("div", { class: "off-results", id: "p-off-results" });
  const applyOffItem = (item) => {
    nameInp.value = item.name;
    pd.name = item.name;
    if (item.category) { catInp.value = item.category; pd.category = item.category; }
    if (item.description && !descInp.value.trim()) { descInp.value = item.description; pd.description = item.description; }
    if (item.image_url) {
      tempImage = item.image_url;
      pd.image = item.image_url;
      imgUrlInp.value = item.image_url;
      const wrap = $("#p-thumb-wrap");
      if (wrap) wrap.replaceChildren(h("img", { class: "upload-thumb", src: item.image_url, alt: "Foto del producto" }));
    }
    offResults.replaceChildren();
    offStatus.textContent = `✓ Cargado desde Open Food Facts (${item.name}). Solo ajusta el precio.`;
    priceInp.focus();
  };
  const offSearchBtn = h("button", {
    type: "button",
    class: "btn-secondary btn-sm",
    onclick: async () => {
      const q = offQueryInp.value.trim();
      if (q.length < 2) { offStatus.textContent = "Escribe un código de barras o al menos 2 letras."; return; }
      offSearchBtn.disabled = true;
      offStatus.textContent = "Buscando en Open Food Facts…";
      offResults.replaceChildren();
      try {
        const isBarcode = /^\d{8,14}$/.test(q);
        const url = isBarcode
          ? `https://world.openfoodfacts.org/api/v2/product/${encodeURIComponent(q)}.json?fields=code,product_name,product_name_es,generic_name,generic_name_es,brands,quantity,categories,image_front_small_url,image_front_url,image_small_url,image_url`
          : `https://mx.openfoodfacts.org/cgi/search.pl?search_terms=${encodeURIComponent(q)}&search_simple=1&action=process&json=1&page_size=4&fields=code,product_name,product_name_es,generic_name,generic_name_es,brands,quantity,categories,image_front_small_url,image_front_url,image_small_url,image_url`;
        const res = await fetch(url, { headers: { accept: "application/json" } });
        if (!res.ok) throw new Error("No se pudo consultar Open Food Facts.");
        const data = await res.json();
        const items = isBarcode
          ? [parseOpenFoodFactsProduct(data?.product)].filter(Boolean)
          : (Array.isArray(data?.products) ? data.products.map(parseOpenFoodFactsProduct).filter(Boolean).slice(0, 4) : []);
        if (!items.length) {
          offStatus.textContent = "No encontramos coincidencias. Puedes escribir el producto manualmente.";
          return;
        }
        if (items.length === 1) { applyOffItem(items[0]); return; }
        offStatus.textContent = `Encontramos ${items.length} productos — toca uno para rellenar nombre y foto:`;
        offResults.replaceChildren(...items.map((it) =>
          h("button", { type: "button", class: "off-item", onclick: () => applyOffItem(it) },
            it.image_url ? h("img", { src: it.image_url, alt: "", class: "off-thumb", referrerpolicy: "no-referrer" }) : h("span", { class: "off-thumb-ph" }, "📦"),
            h("span", { class: "off-meta" }, h("strong", {}, it.name), h("small", {}, it.category)),
          ),
        ));
      } catch {
        offStatus.textContent = "No pudimos conectar con Open Food Facts ahora. Puedes llenar los campos a mano.";
      } finally {
        offSearchBtn.disabled = false;
      }
    },
  }, "Buscar");

  return h("form", { class: "product-form", onsubmit: saveProduct },
    h("strong", {}, isNew ? "Nuevo producto o servicio" : `Editando: ${existing?.name || "Producto"}`),
    state.productError ? h("div", { class: "input-error", role: "alert" }, state.productError) : null,
    h("div", { class: "field off-box" },
      h("label", { for: "p-off-query" }, "Autocompletar con Open Food Facts (abarrotes / código de barras · opcional)"),
      h("div", { class: "off-row" }, offQueryInp, offSearchBtn),
      offStatus,
      offResults,
    ),
    h("div", { class: "form-two" },
      h("div", { class: "field" }, h("label", { for: "p-name" }, "Nombre"), nameInp),
      h("div", { class: "field" }, h("label", { for: "p-price" }, "Precio ($ MXN)"), priceInp),
    ),
    h("div", { class: "form-two" },
      h("div", { class: "field" }, h("label", { for: "p-cat" }, "Categoría (opcional)"), catInp),
      h("div", { class: "field" }, h("label", { for: "p-vars" }, "Tallas o sabores (opcional)"), varsInp),
    ),
    h("div", { class: "field" }, h("label", { for: "p-desc" }, "Descripción corta (opcional)"), descInp),
    h("div", { class: "field" },
      h("label", {}, "Foto del producto (opcional)"),
      h("div", { class: "upload-card" },
        h("div", { id: "p-thumb-wrap" },
          tempImage
            ? h("img", { class: "upload-thumb", src: tempImage, alt: "Foto del producto" })
            : h("span", { class: "field-help" }, "Sube una foto o pega un enlace para lucir este producto."),
        ),
        photoFile,
        h("div", { class: "upload-actions" },
          h("button", { type: "button", class: "btn-secondary btn-sm", onclick: () => photoFile.click() }, tempImage ? "Cambiar foto" : "Subir foto"),
          tempImage ? h("button", {
            type: "button",
            class: "btn-danger btn-sm",
            onclick: () => {
              tempImage = "";
              syncDraftFields();
              renderStep();
            },
          }, "Quitar") : null,
        ),
        imgUrlInp,
      ),
    ),
    h("label", { class: "check-line" }, pickupChk, h("span", {}, "Solo para recoger en tienda o consumo en local")),
    h("div", { class: "upload-actions" },
      h("button", { type: "submit", class: "btn-primary" }, isNew ? "Guardar producto" : "Guardar cambios"),
      h("button", { type: "button", class: "btn-secondary", onclick: () => { state.editingProductIdx = null; state.productError = ""; renderStep(); } }, "Cancelar"),
    ),
  );
}

function renderStep3() {
  const products = state.draft.products || [];
  const preset = getPresetById(state.draft.presetId);

  return h("div", { class: "step-container" },
    h("div", { class: "step-head" },
      h("h1", { tabindex: "-1" }, "Agrega lo que vendes"),
      h("p", {}, "Solo pon el nombre y el precio en pesos. Puedes editar, pausar si se agota o subir fotos cuando quieras."),
    ),

    h("div", { class: "product-toolbar" },
      h("button", {
        type: "button",
        class: "btn-primary",
        id: "add-product-btn",
        onclick: () => { state.editingProductIdx = -1; state.productError = ""; renderStep(); },
      }, "+ Agregar producto"),
      products.length === 0
        ? h("button", {
            type: "button",
            class: "btn-secondary",
            id: "load-samples-btn",
            onclick: loadSampleProductsForPreset,
          }, `Cargar ejemplos de ${preset.title.toLowerCase()}`)
        : h("span", { class: "field-help" }, `${products.length} producto${products.length === 1 ? "" : "s"} en tu catálogo`),
    ),

    state.editingProductIdx !== null ? renderProductEditorForm() : null,

    products.length === 0 && state.editingProductIdx === null
      ? h("div", { class: "card-box" },
          h("strong", {}, "Tu catálogo todavía está vacío"),
          h("span", { class: "field-help" }, "Presiona “+ Agregar producto” para escribir tu primer artículo, o carga 3 ejemplos de tu giro para empezar rápido y luego editarlos."),
        )
      : h("div", { class: "product-list" },
          ...products.map((p, idx) => {
            const isPaused = p.active === false;
            const confirmingDel = state.pendingDeleteIdx === idx;
            const metaParts = [
              `${formatMxn(p.price_cents)} MXN`,
              p.category || "General",
              isPaused ? "Agotado" : "Disponible",
              p.shippable === false ? "Solo en tienda" : null,
            ].filter(Boolean);
            const rowPhotoInput = h("input", {
              type: "file",
              accept: "image/png,image/jpeg,image/webp",
              hidden: true,
              onchange: async (e) => {
                const f = e.target.files?.[0];
                if (!f) return;
                const url = await handleImageFile(f, "product");
                if (url) {
                  pushUndoSnapshot();
                  state.draft.products[idx].image_url = url;
                  scheduleServerSync();
                  renderAll();
                  toast(`Foto de ${p.name} guardada`);
                }
              },
            });
            return h("div", { class: "product-row" + (isPaused ? " paused" : "") },
              p.image_url
                ? h("img", { class: "product-thumb", src: p.image_url, alt: p.name })
                : h("div", { class: "product-thumb", "aria-hidden": "true" }, (p.name || "P").slice(0, 1).toUpperCase()),
              h("div", { class: "product-info" },
                h("strong", {}, p.name),
                h("div", { class: "product-meta" }, metaParts.join(" · ")),
              ),
              rowPhotoInput,
              h("div", { class: "product-btns" },
                h("button", {
                  type: "button",
                  class: "btn-secondary btn-sm",
                  "aria-label": `${p.image_url ? "Cambiar" : "Subir"} foto de ${p.name}`,
                  onclick: () => rowPhotoInput.click(),
                }, p.image_url ? "Cambiar foto" : "Subir foto"),
                h("button", {
                  type: "button",
                  class: "btn-secondary btn-sm",
                  "aria-label": `Editar ${p.name}`,
                  onclick: () => { state.editingProductIdx = idx; state.productError = ""; renderStep(); },
                }, "Editar"),
                h("button", {
                  type: "button",
                  class: "btn-secondary btn-sm",
                  "aria-label": isPaused ? `Activar ${p.name}` : `Marcar agotado ${p.name}`,
                  onclick: () => {
                    pushUndoSnapshot();
                    state.draft.products[idx].active = isPaused;
                    scheduleServerSync();
                    renderAll();
                  },
                }, isPaused ? "Activar" : "Agotado"),
                confirmingDel
                  ? h("button", {
                      type: "button",
                      class: "btn-danger btn-sm",
                      onclick: () => {
                        pushUndoSnapshot();
                        state.draft.products.splice(idx, 1);
                        state.pendingDeleteIdx = null;
                        scheduleServerSync();
                        renderAll();
                        toast("Producto eliminado");
                      },
                    }, "Confirmar")
                  : h("button", {
                      type: "button",
                      class: "btn-danger btn-sm",
                      "aria-label": `Quitar ${p.name}`,
                      onclick: () => { state.pendingDeleteIdx = idx; renderStep(); },
                    }, "Quitar"),
              ),
            );
          }),
        ),
  );
}

function renderStep4() {
  const d = state.draft;
  const check = computePublishChecklist(d);
  const canLivePublish = Boolean(state.account?.token || state.config.dev_signup);

  const paymentExplain = state.config.payments_mode === "live"
    ? "Cobro directo con CoDi / Pey disponible: el dinero entra directo a tu cuenta bancaria sin intermediarios."
    : state.config.payments_mode === "fixture"
      ? "Pedidos por WhatsApp activos desde hoy. También tienes disponible el simulador de cobros CoDi para probar cómo pagan tus clientes."
      : "Tus clientes pueden ver tu catálogo y enviarte su pedido directo a tu WhatsApp para pagar al entregar o por transferencia.";

  const tokenInput = h("input", { id: "f-token", class: "input", placeholder: "Pega tu clave de acceso (ism_...)" });

  const publishedCard = state.published && state.publishedUrl
    ? h("div", { class: "published-box", id: "published-card" },
        h("h2", {}, "¡Tu página ya está lista y en línea!"),
        h("p", { class: "field-help" }, "Compártela con tus clientes por WhatsApp o imprime este código QR para pegarlo en tu mostrador."),
        h("div", { class: "url-box" }, state.publishedUrl),
        h("div", { class: "qr-wrap" },
          (() => {
            const qrHost = h("div", { class: "qr-card", id: "store-qr-code" });
            const svgDoc = new DOMParser().parseFromString(renderQrSvg(state.publishedUrl, { size: 176 }), "image/svg+xml");
            if (svgDoc.documentElement?.nodeName === "svg") qrHost.replaceChildren(svgDoc.documentElement);
            return qrHost;
          })(),
          h("div", { class: "share-actions" },
            h("a", { class: "btn-wa", href: buildWhatsAppShareUrl(d.name, state.publishedUrl), target: "_blank", rel: "noopener noreferrer" }, "Compartir por WhatsApp"),
            h("button", { type: "button", class: "btn-primary", onclick: () => downloadPrintableQrPoster(d.name, state.publishedUrl) }, "Descargar QR para imprimir"),
            h("a", { class: "btn-secondary", href: state.publishedUrl, target: "_blank", rel: "noopener noreferrer" }, "Abrir mi página"),
            state.slug ? h("a", { class: "btn-secondary", href: `/tienda/${state.slug}`, target: "_blank", rel: "noopener noreferrer" }, "Ver checkout CoDi / Pey") : null,
            h("button", {
              type: "button",
              class: "btn-secondary",
              onclick: async () => {
                try { await navigator.clipboard.writeText(state.publishedUrl); toast("Enlace copiado"); }
                catch { toast("Copia el enlace de arriba"); }
              },
            }, "Copiar enlace"),
          ),
        ),
      )
    : null;

  return h("div", { class: "step-container" },
    h("div", { class: "step-head" },
      h("h1", { tabindex: "-1" }, "Contacto y publicar"),
      h("p", {}, "Pon tu WhatsApp para recibir pedidos, revisa que todo esté completo y publica tu página con un botón."),
    ),

    publishedCard,
    state.publishError ? h("div", { class: "card-box", role: "alert" }, h("strong", {}, state.publishError), h("button", { type: "button", class: "btn-secondary", onclick: publishStoreNow }, "Reintentar")) : null,

    h("div", { class: "card-box" },
      h("h2", {}, "¿Cómo te contactan tus clientes?"),
      h("div", { class: "form-two" },
        h("div", { class: "field" },
          h("label", { for: "f-wa" }, "Tu WhatsApp (10 dígitos)"),
          h("input", {
            id: "f-wa",
            class: "input",
            type: "tel",
            placeholder: "Ej. 55 1234 5678",
            value: d.contact.whatsapp,
            oninput: (e) => {
              state.draft.contact.whatsapp = e.target.value;
              scheduleServerSync();
              updateChecklistBanner();
              renderGuideOverlay();
            },
          }),
        ),
        h("div", { class: "field" },
          h("label", { for: "f-hours" }, "Horario (opcional)"),
          h("input", {
            id: "f-hours",
            class: "input",
            placeholder: "Ej. Lun a Sáb 9:00 a 19:00",
            value: d.contact.hours,
            oninput: (e) => { state.draft.contact.hours = e.target.value; scheduleServerSync(); },
          }),
        ),
      ),
      h("div", { class: "field" },
        h("label", { for: "f-addr" }, "Dirección, colonia o zona de entrega (opcional)"),
        h("input", {
          id: "f-addr",
          class: "input",
          placeholder: "Ej. Colonia Centro, entregas a 3 km",
          value: d.contact.address,
          oninput: (e) => { state.draft.contact.address = e.target.value; scheduleServerSync(); },
        }),
      ),
      h("p", { class: "field-help" }, paymentExplain),
    ),

    (() => {
      const clabeStatus = validateClabe(state.payoutInput.clabe);
      const hintText = !clabeStatus.empty
        ? (clabeStatus.valid ? `✓ CLABE válida (terminación ••••${clabeStatus.last4})` : clabeStatus.error)
        : (state.payoutSummary?.configured
            ? `Cuenta activa en Paso 4: ${state.payoutSummary.clabe_last4 && state.payoutSummary.clabe_last4 !== "••••" ? `CLABE ••••${state.payoutSummary.clabe_last4}` : `Cuenta Pey ${state.payoutSummary.pey_bank_account_id}`}${state.payoutSummary.holder_name ? ` · ${state.payoutSummary.holder_name}` : ""} · ${state.payoutSummary.codi_status === "ACTIVE" ? (state.config.payments_mode === "live" ? "Activa en Pey" : "Lista en modo fixture") : "Pendiente de validación Banxico"}`
            : "Opcional: puedes publicar hoy con pedidos por WhatsApp y agregar tu CLABE después.");
      const hintNode = h("p", { id: "f-clabe-hint", class: "field-help" }, hintText);
      return h("div", { class: "card-box", id: "payout-account-box" },
        h("h2", {}, "¿A qué cuenta cae el dinero? (CoDi / Pey · opcional)"),
        h("p", { class: "field-help" }, "0% custodia: ISyMarket nunca retiene tus fondos. Cada cobro CoDi vía Pey entra directo a tu cuenta bancaria."),
        h("div", { class: "form-two" },
          h("div", { class: "field" },
            h("label", { for: "f-clabe" }, "CLABE interbancaria (18 dígitos)"),
            h("input", {
              id: "f-clabe",
              class: "input",
              type: "text",
              inputmode: "numeric",
              maxlength: "22",
              autocomplete: "off",
              placeholder: state.payoutSummary?.clabe_last4 && state.payoutSummary.clabe_last4 !== "••••"
                ? `Guardada: ••••${state.payoutSummary.clabe_last4} (escribe nueva para cambiar)`
                : "Ej. 012180001234567899",
              value: state.payoutInput.clabe,
              oninput: (e) => {
                state.payoutInput.clabe = e.target.value;
                const c = validateClabe(e.target.value);
                hintNode.textContent = !c.empty
                  ? (c.valid ? `✓ CLABE válida (terminación ••••${c.last4})` : c.error)
                  : "Opcional: puedes publicar hoy con pedidos por WhatsApp y agregar tu CLABE después.";
                if (c.valid && !c.empty) scheduleServerSync();
              },
            }),
          ),
          h("div", { class: "field" },
            h("label", { for: "f-holder" }, "Titular de la cuenta (opcional)"),
            h("input", {
              id: "f-holder",
              class: "input",
              maxlength: "120",
              placeholder: d.name ? `Ej. ${d.name}` : "Ej. María Guadalupe Pérez",
              value: state.payoutInput.holderName || state.payoutSummary?.holder_name || "",
              oninput: (e) => { state.payoutInput.holderName = e.target.value; },
            }),
          ),
        ),
        h("div", { class: "field" },
          h("label", { for: "f-pey-id" }, "O ID de cuenta Pey (si ya la diste de alta en Pey)"),
          h("input", {
            id: "f-pey-id",
            class: "input",
            maxlength: "64",
            placeholder: state.payoutSummary?.pey_bank_account_id ? `Actual: ${state.payoutSummary.pey_bank_account_id}` : "Ej. 01J... (déjalo vacío si pusiste CLABE)",
            value: state.payoutInput.peyAccountId,
            oninput: (e) => { state.payoutInput.peyAccountId = e.target.value; },
          }),
        ),
        hintNode,
        h("div", { class: "upload-actions" },
          h("button", { type: "button", class: "btn-secondary", id: "save-payout-btn", onclick: savePayoutAccountFromStep4 }, state.payoutSummary?.configured ? "Actualizar cuenta destino" : "Guardar cuenta destino"),
          state.payoutSummary?.configured ? h("button", { type: "button", class: "btn-secondary", id: "refresh-payout-btn", onclick: refreshPayoutAccountStatus }, "Verificar estado con Pey") : null,
        ),
      );
    })(),

    state.publishConfirmOpen ? h("div", { class: "card-box", role: "dialog", "aria-modal": "true", "aria-labelledby": "publish-confirm-title" },
      h("h2", { id: "publish-confirm-title" }, "Confirma la publicación"),
      h("p", {}, "Se hará pública esta información:"),
      h("ul", {},
        h("li", {}, `Negocio: ${d.name || "Sin nombre"}`),
        h("li", {}, `URL: ${state.publishedUrl || `${location.origin}/s/${slugifyStoreName(d.name || "mi-tienda")}/`}`),
        h("li", {}, `WhatsApp: ${cleanWhatsAppDigits(d.contact.whatsapp) || "No indicado"}`),
        h("li", {}, `Cuenta destino CoDi/Pey (privada, 0% custodia): ${!validateClabe(state.payoutInput.clabe).empty && validateClabe(state.payoutInput.clabe).valid ? `CLABE ••••${validateClabe(state.payoutInput.clabe).last4}` : state.payoutSummary?.configured ? (state.payoutSummary.clabe_last4 && state.payoutSummary.clabe_last4 !== "••••" ? `CLABE ••••${state.payoutSummary.clabe_last4}` : `Cuenta Pey ${state.payoutSummary.pey_bank_account_id}`) : "Pendiente (pedidos por WhatsApp)"}`),
      ),
      h("div", { class: "upload-actions" }, h("button", { type: "button", class: "btn-primary", onclick: publishStoreNow }, "Sí, publicar"), h("button", { type: "button", class: "btn-secondary", onclick: () => { state.publishConfirmOpen = false; renderAll(); } }, "Cancelar")),
    ) : null,
    h("div", { class: "card-box", id: "publish-checklist-box" },
      h("h2", {}, `Lista antes de publicar (${check.requiredDone} de ${check.totalRequired} esenciales)`),
      h("ul", { class: "checklist" },
        ...check.items.map((item) =>
          h("li", { class: "check-item" },
            h("span", {},
              h("span", { class: "check-state " + (item.done ? "ok" : "todo") }, item.done ? "✓" : "•"),
              item.label,
            ),
            !item.done
              ? h("button", { type: "button", class: "btn-secondary btn-sm", onclick: () => { state.step = item.step; renderAll(); } }, "Completar")
              : null,
          ),
        ),
      ),
      h("p", { class: "field-help" }, "Tus cambios se guardan solos. Nadie verá tu página hasta que presiones Publicar."),
      h("div", { class: "upload-actions" },
        h("button", {
          type: "button",
          class: "btn-primary",
          id: "publish-now-btn",
          disabled: !check.canPublish || state.publishing,
          onclick: publishStoreNow,
        }, state.publishing ? "Publicando…" : state.published ? "Publicar cambios nuevos" : "Publicar mi página"),
        h("button", { type: "button", class: "btn-secondary", onclick: downloadOfflineHtml }, "Descargar copia HTML"),
      ),
    ),

    (!canLivePublish || state.showTokenConnect)
      ? h("div", { class: "card-box" },
          h("strong", {}, "Publicación en línea con clave de acceso"),
          h("p", { class: "field-help" }, "Este servidor tiene el registro público desactivado. Ya puedes diseñar y descargar tu página completa aquí, o pegar tu clave de acceso si el administrador te dio una."),
          h("div", { class: "input-with-mic" },
            h("label", { for: "f-token", class: "sr-only" }, "Clave de acceso"), tokenInput,
            h("button", {
              type: "button",
              class: "btn-secondary",
              onclick: async () => {
                const tok = tokenInput.value.trim();
                if (!tok) return;
                try {
                  const me = await api("GET", "/v1/me", undefined, tok);
                  const prov = await api("POST", "/v1/providers", { display_name: state.draft.name || me.name || "Mi Negocio", kind: "HUMAN", capabilities: ["commerce"] }, tok);
                  state.account = { handle: me.handle, name: me.name, token: tok, providerId: prov.id };
                  state.showTokenConnect = false;
                  saveLocalState();
                  toast("Cuenta conectada. Ya puedes publicar en línea.");
                  renderAll();
                } catch (err) {
                  toast("Clave inválida: " + err.message);
                }
              },
            }, "Conectar"),
          ),
        )
      : null,
  );
}

function updateChecklistBanner() {
  const check = computePublishChecklist(state.draft);
  const topBtn = $("#top-publish-cta");
  if (topBtn) {
    topBtn.textContent = state.published ? "Ver publicada" : "Publicar mi página";
  }
  const pubBtn = $("#publish-now-btn");
  if (pubBtn) pubBtn.disabled = !check.canPublish || state.publishing;
}

let lastRenderedStep = null;

function renderStep() {
  const container = $("#step-container");
  if (!container) return;
  let view;
  if (state.step === 1) view = renderStep1();
  else if (state.step === 2) view = renderStep2();
  else if (state.step === 3) view = renderStep3();
  else view = renderStep4();
  container.replaceChildren(view);
  const stepChanged = lastRenderedStep !== null && lastRenderedStep !== state.step;
  lastRenderedStep = state.step;
  const heading = container.querySelector("h1");
  if (stepChanged && heading) requestAnimationFrame(() => heading.focus({ preventScroll: true }));
}

function renderChrome() {
  const counter = $("#step-counter");
  if (counter) counter.textContent = `Paso ${state.step} de 4`;
  const announcer = $("#step-announcer");
  if (announcer) announcer.textContent = `Paso ${state.step} de 4`;
  const fill = $("#progress-fill");
  if (fill) fill.style.width = `${state.step * 25}%`;

  for (const b of $$("#step-nav .step-link")) {
    const n = Number(b.dataset.step);
    b.classList.toggle("on", n === state.step);
    b.classList.toggle("done", n < state.step);
    if (n === state.step) b.setAttribute("aria-current", "step");
    else b.removeAttribute("aria-current");
  }

  const prev = $("#prev-btn");
  const next = $("#next-btn");
  if (prev) prev.disabled = state.step <= 1;
  if (next) {
    next.hidden = state.step >= 4;
    next.textContent = state.step === 3 ? "Ir a publicar" : "Siguiente paso";
  }

  const stage = $("#preview-stage");
  if (stage) stage.dataset.vp = state.viewport;
  for (const b of $$(".seg-btn")) {
    b.classList.toggle("on", b.dataset.vp === state.viewport);
    b.setAttribute("aria-pressed", b.dataset.vp === state.viewport ? "true" : "false");
  }

  const studioLink = $("#studio-link");
  if (studioLink) studioLink.href = state.siteId ? `/studio` : "/studio";
  updateChecklistBanner();
}

function setGuideOpen(open) {
  state.guideOpen = Boolean(open);
  try {
    localStorage.setItem(FACIL_GUIDE_KEY, state.guideOpen ? "open" : "dismissed");
  } catch {}
  renderGuideOverlay();
  applyGuideSpotlight();
}

function clearGuideSpotlight() {
  for (const el of $$(".guide-spotlight")) el.classList.remove("guide-spotlight");
}

function applyGuideSpotlight() {
  clearGuideSpotlight();
  if (!state.guideOpen) return;
  const info = computeOnboardingTasks(state.draft, {
    presetTouched: state.presetTouched,
    styleTouched: state.styleTouched,
    published: state.published,
  });
  const activeTask = info.tasks.find((t) => t.id === state.guideSelectedTaskId) || info.nextTask;
  if (!activeTask || activeTask.step !== state.step) return;
  const target = $(activeTask.target);
  if (target) target.classList.add("guide-spotlight");
}

function renderGuideOverlay() {
  const host = $("#guide-overlay-host");
  const toggleBtn = $("#guide-toggle-btn");
  const info = computeOnboardingTasks(state.draft, {
    presetTouched: state.presetTouched,
    styleTouched: state.styleTouched,
    published: state.published,
  });

  if (toggleBtn) {
    toggleBtn.textContent = `Guía (${info.completedCount}/${info.totalCount})`;
    toggleBtn.setAttribute("aria-expanded", state.guideOpen ? "true" : "false");
  }
  if (!host) return;
  if (!state.guideOpen) {
    host.replaceChildren();
    clearGuideSpotlight();
    return;
  }

  let activeTask = info.tasks.find((t) => t.id === state.guideSelectedTaskId);
  if (!activeTask || activeTask.done) {
    activeTask = info.nextTask || info.tasks[info.tasks.length - 1];
    state.guideSelectedTaskId = activeTask ? activeTask.id : null;
  }

  const jumpToTask = (task) => {
    state.guideSelectedTaskId = task.id;
    if (state.step !== task.step) {
      state.step = task.step;
      renderAll();
    } else {
      renderGuideOverlay();
      applyGuideSpotlight();
    }
    const target = $(task.target);
    if (target) {
      target.scrollIntoView({ behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth", block: "center" });
      if (typeof target.focus === "function" && (target.tagName === "INPUT" || target.tagName === "BUTTON")) {
        target.focus({ preventScroll: true });
      }
    }
  };

  const card = h("section", { class: "guide-overlay", id: "getting-started-overlay", "aria-label": "Guía paso a paso para empezar" },
    h("div", { class: "guide-top" },
      h("span", { class: "guide-meta" }, `Guía paso a paso · ${info.completedCount} de ${info.totalCount} tareas listas`),
      h("button", { type: "button", class: "guide-close", onclick: () => setGuideOpen(false) }, "Ocultar guía"),
    ),
    h("div", { class: "guide-bar", "aria-hidden": "true" },
      h("div", { class: "guide-bar-fill", style: `width:${info.percent}%` }),
    ),
    info.allDone
      ? h("div", { class: "guide-tip-box" },
          h("strong", {}, "¡Excelente! Completaste todos los pasos básicos"),
          h("p", {}, "Tu página ya tiene nombre, diseño, productos y contacto. Puedes publicarla o pedir cambios rápidos al asistente cuando quieras."),
        )
      : h("div", { class: "guide-tip-box" },
          h("strong", {}, `Siguiente paso: ${activeTask.title}`),
          h("p", {}, activeTask.tip),
        ),
    h("ul", { class: "guide-tasks" },
      ...info.tasks.map((t, idx) =>
        h("li", {},
          h("button", {
            type: "button",
            class: "guide-task-btn" + (t.done ? " done" : "") + (!info.allDone && activeTask && t.id === activeTask.id ? " active" : ""),
            onclick: () => jumpToTask(t),
          },
            h("span", { class: "guide-mark", "aria-hidden": "true" }, t.done ? "✓" : String(idx + 1)),
            h("span", {}, t.title),
          ),
        ),
      ),
    ),
    !info.allDone && activeTask
      ? h("div", { class: "guide-actions" },
          h("button", {
            type: "button",
            class: "btn-primary btn-sm",
            onclick: () => jumpToTask(activeTask),
          }, state.step === activeTask.step ? "Señalar dónde escribir" : `Ir al paso ${activeTask.step}`),
          h("button", {
            type: "button",
            class: "btn-secondary btn-sm",
            onclick: () => {
              const curIdx = info.tasks.findIndex((x) => x.id === activeTask.id);
              const next = info.tasks[(curIdx + 1) % info.tasks.length];
              if (next) jumpToTask(next);
            },
          }, "Siguiente consejo"),
        )
      : h("div", { class: "guide-actions" },
          h("button", { type: "button", class: "btn-primary btn-sm", onclick: () => setGuideOpen(false) }, "Cerrar guía"),
        ),
  );

  host.replaceChildren(card);
  applyGuideSpotlight();
}

async function submitConverseMessage(rawText) {
  const msg = String(rawText ?? state.converseInput ?? "").trim();
  if (msg.length < 2) {
    state.converseError = "Escribe qué cambio quieres hacer o pregúntame algo de tu negocio.";
    renderConverseBox();
    return;
  }
  state.converseInput = msg;
  state.converseBusy = true;
  state.converseError = "";
  renderConverseBox();

  try {
    const res = await api("POST", "/v1/assistant/converse", {
      message: msg,
      site_id: state.siteId || undefined,
      draft: {
        name: state.draft.name,
        tagline: state.draft.tagline,
        theme: state.draft.theme,
        accent: state.draft.accent,
        buttonSize: state.draft.buttonSize || "md",
        promoBanner: state.draft.promoBanner || "",
        hours: state.draft.contact?.hours || "",
        products: (state.draft.products || []).map((p) => ({
          name: p.name,
          price_cents: p.price_cents,
          category: p.category,
          active: p.active !== false,
        })),
      },
    });
    state.converseResult = res;
    state.converseInput = "";
  } catch (err) {
    state.converseError = err.message || "No se pudo procesar tu solicitud.";
  } finally {
    state.converseBusy = false;
    renderConverseBox();
  }
}

function applyConverseProposal() {
  const actions = state.converseResult?.actions;
  if (!Array.isArray(actions) || !actions.length) return;
  pushUndoSnapshot();
  const { nextDraft, applied } = applyProposedActionsToDraft(state.draft, actions);
  state.draft = nextDraft;
  if (actions.some((a) => a.type === "set_accent" || a.type === "set_theme" || a.type === "set_button_size")) {
    state.styleTouched = true;
  }
  state.converseResult = null;
  scheduleServerSync();
  renderAll();
  toast(applied.length ? `Cambio aplicado: ${applied[0]}` : "Cambios aplicados");
}

function renderConverseBox() {
  const host = $("#converse-host");
  if (!host) return;
  const listeningChat = state.listeningField === "converse";
  const aiLabel = state.config?.ai_editor?.configured
    ? "Asistente conversacional con IA"
    : "Edita escribiendo o hablando";

  const form = h("form", {
    class: "converse-form",
    onsubmit: (e) => {
      e.preventDefault();
      submitConverseMessage(state.converseInput);
    },
  },
    h("input", {
      id: "converse-input",
      class: "input",
      "aria-label": "Describe un cambio para tu página o pregunta por tu negocio",
      placeholder: "Ej. “cambia el tema a azul”, “haz los botones más grandes” o “¿cuánto vendí hoy?”",
      value: state.converseInput,
      disabled: state.converseBusy,
      oninput: (e) => { state.converseInput = e.target.value; },
    }),
    h("button", {
      type: "button",
      class: "mic-btn" + (listeningChat ? " listening" : ""),
      "aria-label": "Dictar cambio con voz",
      disabled: state.converseBusy,
      onclick: () => startVoiceInput("converse", (txt) => {
        state.converseInput = txt;
        submitConverseMessage(txt);
      }),
    }, listeningChat ? "Escuchando…" : "Dictar"),
    h("button", {
      type: "submit",
      class: "btn-primary btn-sm",
      id: "converse-send-btn",
      disabled: state.converseBusy,
    }, state.converseBusy ? "Pensando…" : "Pedir"),
  );

  const suggestions = [
    "Cambia el tema a azul",
    "Haz los botones más grandes",
    "Prepara promoción de fin de semana",
    "¿Cuánto vendí hoy?",
  ];

  const res = state.converseResult;
  const replyBlock = res
    ? h("div", { class: "converse-reply", id: "converse-reply-box" },
        res.blocked_reason
          ? h("div", { class: "converse-blocked", role: "alert" }, res.reply)
          : h("p", {}, res.reply),
        Array.isArray(res.actions) && res.actions.length
          ? h("div", { style: "display:flex;flex-direction:column;gap:8px" },
              h("ul", { class: "proposal-list" },
                ...res.actions.map((a) => h("li", {}, `• ${a.summary || a.type}`)),
              ),
              h("div", { class: "upload-actions" },
                h("button", {
                  type: "button",
                  class: "btn-primary btn-sm",
                  id: "apply-converse-btn",
                  onclick: applyConverseProposal,
                }, "Aplicar cambio"),
                h("button", {
                  type: "button",
                  class: "btn-secondary btn-sm",
                  onclick: () => { state.converseResult = null; renderConverseBox(); },
                }, "Descartar"),
              ),
            )
          : null,
        Array.isArray(res.insights) && res.insights.length
          ? h("div", { style: "display:flex;flex-direction:column;gap:8px" },
              ...res.insights.map((ins) =>
                h("div", { class: "insight-card" },
                  h("strong", {}, ins.title),
                  ...(ins.lines || []).map((line) => h("span", {}, line)),
                ),
              ),
            )
          : null,
      )
    : null;

  const box = h("section", { class: "converse-card", "aria-label": "Asistente de edición por conversación" },
    h("div", { class: "converse-head" },
      h("strong", {}, "Pide un cambio con tus palabras"),
      h("span", { class: "converse-sub" }, aiLabel),
    ),
    form,
    h("div", { class: "converse-suggestions" },
      ...suggestions.map((s) =>
        h("button", {
          type: "button",
          class: "suggest-btn",
          disabled: state.converseBusy,
          onclick: () => submitConverseMessage(s),
        }, s),
      ),
    ),
    state.converseError ? h("div", { class: "input-error", role: "alert" }, state.converseError) : null,
    replyBlock,
  );

  host.replaceChildren(box);
}

function renderAll() {
  renderChrome();
  renderGuideOverlay();
  renderConverseBox();
  renderStep();
  applyGuideSpotlight();
  schedulePreview();
}

async function hydrateExistingSite(siteId) {
  if (!siteId || !state.account?.token) return;
  try {
    const s = await api("GET", `/v1/sites/${siteId}`);
    if (!s?.id) return;
    state.siteId = s.id;
    state.slug = s.slug;
    state.published = s.status === "PUBLISHED";
    if (state.published) state.publishedUrl = `${location.origin}/s/${s.slug}/`;
    const sp = s.spec || {};
    state.draft = {
      ...state.draft,
      name: sp.name || state.draft.name,
      tagline: sp.tagline || state.draft.tagline,
      about: sp.about || state.draft.about,
      theme: sp.theme || state.draft.theme,
      accent: sp.accent || state.draft.accent,
      logo_url: sp.logo_url || state.draft.logo_url,
      contact: {
        whatsapp: sp.contact?.whatsapp || "",
        address: sp.contact?.address || "",
        hours: "",
        email: sp.contact?.email || "",
      },
      faq: Array.isArray(sp.faq) ? sp.faq : [],
      products: Array.isArray(s.products) ? s.products.map((p) => ({ ...p, active: true })) : [],
    };
    if (state.account?.providerId) {
      const pa = await api("GET", `/v1/providers/${state.account.providerId}/payout-account`).catch(() => null);
      if (pa?.configured) state.payoutSummary = pa;
    }
    saveLocalState();
  } catch {}
}

async function boot() {
  loadLocalState();

  const params = new URLSearchParams(location.search);
  const paramStep = Number(params.get("paso"));
  if (paramStep >= 1 && paramStep <= 4) state.step = paramStep;
  const paramSite = params.get("site");
  if (paramSite) state.siteId = paramSite;

  // Getting started overlay: open by default for brand-new users unless dismissed or ?autostart=1 / ?guia=0
  try {
    const savedGuide = localStorage.getItem(FACIL_GUIDE_KEY);
    if (savedGuide === "dismissed") state.guideOpen = false;
    else if (window.matchMedia("(max-width: 980px)").matches && savedGuide !== "open") state.guideOpen = false;
  } catch {}
  if (params.get("autostart") === "1" || params.get("guia") === "0") {
    state.guideOpen = false;
  } else if (params.get("guia") === "1") {
    state.guideOpen = true;
  }

  try {
    state.config = await api("GET", "/v1/config", undefined, null);
  } catch {}

  if (state.siteId && state.account?.token) {
    await hydrateExistingSite(state.siteId);
  }

  // Wire navigation events
  for (const b of $$("#step-nav .step-link")) {
    b.addEventListener("click", () => {
      state.step = Number(b.dataset.step);
      renderAll();
    });
  }
  $("#prev-btn")?.addEventListener("click", () => {
    if (state.step > 1) { state.step--; renderAll(); }
  });
  $("#next-btn")?.addEventListener("click", () => {
    if (state.step < 4) { state.step++; renderAll(); }
  });
  $("#top-publish-cta")?.addEventListener("click", () => {
    if (state.published && state.publishedUrl) { window.open(state.publishedUrl, "_blank", "noopener"); return; }
    state.step = 4;
    renderAll();
  });
  $("#guide-toggle-btn")?.addEventListener("click", () => {
    setGuideOpen(!state.guideOpen);
  });
  $("#undo-btn")?.addEventListener("click", undoLastChange);

  for (const b of $$(".seg-btn")) {
    b.addEventListener("click", () => {
      state.viewport = b.dataset.vp;
      renderChrome();
    });
  }

  $("#mobile-preview-btn")?.addEventListener("click", () => {
    $("#preview-col")?.classList.add("open");
  });
  $("#close-preview-btn")?.addEventListener("click", () => {
    $("#preview-col")?.classList.remove("open");
  });
  document.addEventListener("keydown", (e) => {
    if (e.key !== "Escape") return;
    if (state.publishConfirmOpen) { state.publishConfirmOpen = false; renderAll(); }
    else $("#preview-col")?.classList.remove("open");
  });

  renderAll();
}

boot();
