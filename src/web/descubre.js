// ISyMarket — «¿Y si armamos tu tienda?»: el asistente conversacional de 7 preguntas.
// Deja la página ideal como borrador del Modo Fácil (misma cuenta, mismo editor).
// Compatible con el copy aprobado (sección 14 del plan); sin jerga de trámite.

import { allCategoryChoices, findCategoryByText, prohibitedMatch } from "./taxonomy.js";
import { voiceButton, voiceSupported, voiceWave } from "./voz.js";
import { BUTTON_SIZE_OPTIONS, STYLE_OPTIONS, generateSku, renderLocalPreviewHtml, slugifyStoreName } from "./facil_logic.js";
import {
  BREATH_AFTER,
  BREATH_CTA,
  BREATH_LINES,
  BREATH_VOICE,
  CLOSING,
  CREATE_CTA,
  CREATE_ERROR,
  MIN_CHARS_REPLY,
  PROHIBITED_REPLY,
  PROPOSAL_NOTE,
  PROPOSAL_TITLE,
  RETRY_CTA,
  UNRECOGNIZED,
  WIZARD_ENTRY,
  WIZARD_QUESTIONS,
  buildProposal,
  nameProposals,
  wizardSuggestions,
  newCreateAttempt,
  runCreateAttempt,
} from "./descubre_logic.js";

const PROGRESS_KEY = "ism.descubre.progress.v1";
const STUDIO_STORE_KEY = "ism.studio.v1";
const FACIL_DRAFT_KEY = "ism.facil.draft.v1";
const ATTEMPT_KEY = "ism.descubre.attempt.v1";

const $ = (sel) => document.querySelector(sel);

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
  screen: "entry", // entry | q | breath | building | proposal
  qIndex: 0,
  answers: { what: "", name: "", place: "", delivery: "", customers: [], payments: [], goals: [], focus: "" },
  resolvedWhat: null, // { categoryId, subcategoryId } cuando el tendero toca una sugerencia
  showChoices: false, // tras escribir algo que no reconocimos
  suggestions: [],
  namePicks: [],
  qError: "",
  creating: false,
  createError: "",
  config: { dev_signup: false },
  proposal: null,
};

let toastTimer = null;
function toast(msg) {
  const el = $("#dz-toast");
  if (!el) return;
  el.textContent = msg;
  el.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove("show"), 3200);
}

function saveProgress() {
  try {
    localStorage.setItem(PROGRESS_KEY, JSON.stringify({ qIndex: state.qIndex, answers: state.answers, resolvedWhat: state.resolvedWhat }));
  } catch {}
}

function loadProgress() {
  try {
    const raw = JSON.parse(localStorage.getItem(PROGRESS_KEY) || "null");
    if (raw && typeof raw === "object" && (raw.answers?.what || (raw.qIndex ?? 0) > 0)) {
      state.answers = { ...state.answers, ...(raw.answers || {}) };
      state.resolvedWhat = raw.resolvedWhat || null;
      state.qIndex = Math.min(Math.max(Number(raw.qIndex) || 0, 0), 6);
      state.screen = "q";
      state.showChoices = Boolean(state.showChoices);
    }
  } catch {}
}

function resetAll() {
  state.screen = "entry";
  state.qIndex = 0;
  state.answers = { what: "", name: "", place: "", delivery: "", customers: [], payments: [], goals: [], focus: "" };
  state.resolvedWhat = null;
  state.showChoices = false;
  state.suggestions = [];
  state.namePicks = [];
  state.qError = "";
  state.proposal = null;
  try { localStorage.removeItem(PROGRESS_KEY); } catch {}
  restartAttempt();
  render();
}

async function api(method, path, body, tokenOverride, idempotencyKey) {
  const headers = { "content-type": "application/json" };
  const tok = tokenOverride !== undefined ? tokenOverride : state.config?.token;
  if (tok) headers.authorization = `Bearer ${tok}`;
  if (idempotencyKey) headers["idempotency-key"] = idempotencyKey;
  const r = await fetch(path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) {
    const err = new Error(j?.error?.message || `HTTP ${r.status}`);
    err.status = r.status;
    throw err;
  }
  return j;
}

// ---------- Navegación ----------

function next() {
  const q = WIZARD_QUESTIONS[state.qIndex];
  state.qError = "";
  if (!validate(q)) { render(); return; }
  saveProgress();
  if (state.qIndex === BREATH_AFTER - 1) { state.screen = "breath"; render(); return; }
  if (state.qIndex === WIZARD_QUESTIONS.length - 1) { startBuilding(); return; }
  state.qIndex++;
  state.showChoices = false;
  state.suggestions = [];
  render();
}

function back() {
  state.qError = "";
  if (state.screen === "proposal") { state.screen = "q"; state.qIndex = WIZARD_QUESTIONS.length - 1; render(); return; }
  if (state.screen === "building") { state.screen = "q"; state.qIndex = WIZARD_QUESTIONS.length - 1; render(); return; }
  if (state.screen === "breath") { state.screen = "q"; render(); return; }
  if (state.qIndex > 0) { state.qIndex--; render(); return; }
  state.screen = "entry";
  render();
}

function validate(q) {
  const a = state.answers;
  if (q.id === "what") {
    const text = String(a.what || "").trim();
    if (text.length < 2) { state.qError = MIN_CHARS_REPLY; return false; }
    if (prohibitedMatch(text)) { state.qError = PROHIBITED_REPLY; state.suggestions = []; return false; }
    if (!state.resolvedWhat && !findCategoryByText(text) && !state.showChoices) {
      state.showChoices = true;
      state.suggestions = allCategoryChoices();
      return false;
    }
    return true;
  }
  if (q.id === "place" && !a.delivery) {
    state.qError = "Toca una opción para saber cómo entregas.";
    return false;
  }
  return true;
}

function startBuilding() {
  state.screen = "building";
  render();
  setTimeout(() => {
    state.proposal = buildProposal(state.answers, state.resolvedWhat);
    state.screen = "proposal";
    render();
  }, 900);
}

// ---------- Crear la página (mismo flujo que el Modo Fácil) ----------

function buildSpec(draft, style) {
  const spec = {
    name: String(draft.name).slice(0, 80),
    tagline: (String(draft.tagline || "Pedidos en línea").trim() || "Pedidos en línea").slice(0, 140),
    about: String(draft.about || "").slice(0, 800),
    theme: style.id,
    accent: draft.accent || "#0f766e",
    palette: { bg: style.bg, surface: style.surface, text: style.text, accent: draft.accent || "#0f766e" },
    contact: {
      whatsapp: "",
      email: "",
      address: String(draft.contact?.address || "").slice(0, 180),
    },
    faq: (draft.faq || []).filter((f) => f?.q && f?.a).slice(0, 6),
  };
  return spec;
}

function serverProducts(products) {
  const used = [];
  return (products || [])
    .filter((p) => p && p.active !== false && Number(p.price_cents) > 0)
    .map((p, idx) => {
      const sku = generateSku(p.name, idx, used);
      used.push(sku);
      const item = {
        sku,
        name: String(p.name || "Producto").slice(0, 80),
        price_cents: Number(p.price_cents),
        category: String(p.category || "General").slice(0, 40),
        description: String(p.description || "").slice(0, 240),
        shippable: p.shippable !== false,
      };
      if (Array.isArray(p.variants) && p.variants.length) item.variants = p.variants;
      return item;
    });
}

function readStudioAccount() {
  try {
    const raw = JSON.parse(localStorage.getItem(STUDIO_STORE_KEY) || "null");
    return raw?.account?.token && raw?.account?.providerId ? raw.account : null;
  } catch {
    return null;
  }
}

function loadAttempt() {
  try {
    const raw = JSON.parse(localStorage.getItem(ATTEMPT_KEY) || "null");
    if (raw?.v === 1 && typeof raw.id === "string") return raw;
  } catch {}
  const rnd = globalThis.crypto?.randomUUID ? crypto.randomUUID().replaceAll("-", "") : `${Date.now().toString(36)}${Math.random().toString(36).slice(2)}`;
  return newCreateAttempt(`dz.${rnd}`);
}

function saveAttempt(attempt) {
  try { localStorage.setItem(ATTEMPT_KEY, JSON.stringify(attempt)); } catch {}
}

function clearAttempt() {
  try { localStorage.removeItem(ATTEMPT_KEY); } catch {}
}

/** «Empezar de nuevo»: otra tienda es otra intención, pero la cuenta ya creada se conserva. */
function restartAttempt() {
  const prev = loadAttempt();
  clearAttempt();
  if (prev.account) { const next = loadAttempt(); next.account = prev.account; saveAttempt(next); }
}

function handoff(draft, siteId, slug, account) {
  try { localStorage.removeItem(PROGRESS_KEY); } catch {}
  clearAttempt();
  try {
    const prev = JSON.parse(localStorage.getItem(STUDIO_STORE_KEY) || "{}") || {};
    localStorage.setItem(STUDIO_STORE_KEY, JSON.stringify({
      ...prev,
      account: account ? { ...prev.account, ...account } : prev.account || null,
      activeSiteId: siteId || prev.activeSiteId || null,
    }));
    localStorage.setItem(FACIL_DRAFT_KEY, JSON.stringify({
      draft,
      siteId: siteId || null,
      slug: slug || null,
      published: false,
      publishedUrl: null,
      payoutSummary: null,
    }));
  } catch {}
  window.location.href = siteId ? `/facil?site=${siteId}&guia=0` : "/facil?guia=0&autostart=1";
}

async function createMyPage() {
  if (state.creating) return;
  state.creating = true;
  state.createError = "";
  render();
  try {
    const draft = state.proposal.draft;
    const style = state.proposal.style || STYLE_OPTIONS[0];
    // Alta idempotente (B1): un reintento retoma el mismo intento, nunca crea otra tienda.
    const { siteId, slug, account } = await runCreateAttempt(loadAttempt(), {
      api,
      save: saveAttempt,
      // Igual que antes: sin dev_signup el wizard no toca el servidor (borrador local).
      existingAccount: state.config?.dev_signup ? readStudioAccount() : null,
      signup: !!state.config?.dev_signup,
      createUser: async () => {
        const suffix = Math.random().toString(36).slice(2, 7);
        const u = await api("POST", "/v1/users", { handle: `comerciante_${suffix}`, display_name: draft.name || "Mi Negocio" }, null);
        return { handle: u.user.handle, name: u.user.display_name, token: u.token };
      },
      provider: { display_name: draft.name || "Mi Negocio", kind: "HUMAN", capabilities: ["commerce"] },
      makeSlug: () => slugifyStoreName(draft.name, Math.random().toString(36).slice(2, 6)),
      spec: buildSpec(draft, style),
      products: serverProducts(draft.products),
      // El aviso de entrega (p.ej. «Recoge en… o te lo llevamos») y el tamaño de botón
      // viajan al documento del sitio, igual que cuando el Modo Fácil sincroniza.
      patch: async (siteId, token) => {
        const doc = await api("GET", `/v1/sites/${siteId}/document`, undefined, token);
        const btn = BUTTON_SIZE_OPTIONS[draft.buttonSize] || BUTTON_SIZE_OPTIONS.md;
        const ops = [
          {
            op: "tokens.set",
            tokens: { "btn-pad": btn.pad, "btn-font-size": btn.fontSize, "btn-radius": btn.radius, "btn-sm-pad": btn.smPad, "btn-sm-font-size": btn.smFontSize },
          },
        ];
        const banner = String(draft.promoBanner || "").trim();
        if (banner) ops.push({ op: "node.set_text", node_id: "hero_main", field: "eyebrow", value: banner.slice(0, 120) });
        await api("POST", `/v1/sites/${siteId}/document/patch`, { expected_revision: doc.revision, ops }, token);
      },
    });
    handoff(draft, siteId, slug, account);
  } catch (err) {
    state.creating = false;
    state.createError = err?.status ? `${CREATE_ERROR} (${err.status})` : CREATE_ERROR;
    render();
  }
}

// ---------- Chrome (barra de arriba) ----------

function renderChrome() {
  const host = $("#dz-progress");
  if (!host) return;
  host.replaceChildren();
  if (state.screen === "entry" || state.screen === "building") return;

  const dots = h("div", { class: "dz-dots", "aria-hidden": "true" });
  WIZARD_QUESTIONS.forEach((q, i) => {
    if (i === BREATH_AFTER) dots.append(h("span", { class: `dz-dot pause${state.screen === "breath" ? " now" : ""}` }));
    const cls = state.screen === "proposal" || state.screen === "building" || i < state.qIndex ? " done" : i === state.qIndex && state.screen === "q" ? " now" : "";
    dots.append(h("span", { class: `dz-dot${cls}` }));
  });
  host.append(dots);
  if (state.screen === "q") host.append(h("span", { class: "dz-count" }, `Pregunta ${state.qIndex + 1} de ${WIZARD_QUESTIONS.length}`));
  host.append(h("button", { class: "dz-again", type: "button", onclick: resetAll }, WIZARD_ENTRY.again));
}

// ---------- Pantallas ----------

function suggestionChips(items, onPick) {
  return h(
    "div",
    { class: "dz-sug-list", role: "list" },
    items.map((s) =>
      h("button", {
        class: "dz-sug",
        type: "button",
        role: "listitem",
        onclick: () => onPick(s),
      },
        s.label,
        s.categoryLabel ? h("span", { class: "dz-sug-sub" }, s.categoryLabel) : null,
      ),
    ),
  );
}

function pickSuggestion(s) {
  state.resolvedWhat = { categoryId: s.categoryId, subcategoryId: s.subcategoryId || null };
  state.showChoices = false;
  state.suggestions = [];
  saveProgress();
  next();
}

// Sugerencias mientras escribes (lógica pura en descubre_logic, probada con bun).

function updateSuggestionsArea() {
  const area = $("#dz-suggestions");
  if (!area) return;
  area.replaceChildren();
  if (state.showChoices) {
    area.append(h("p", { class: "dz-sug-title" }, UNRECOGNIZED));
    area.append(suggestionChips(allCategoryChoices(), pickSuggestion));
    return;
  }
  if (state.suggestions.length) {
    area.append(h("p", { class: "dz-sug-title" }, "¿Quisiste decir…?"));
    area.append(suggestionChips(state.suggestions, pickSuggestion));
  }
}

function multiChips(q, selection, onToggle) {
  return h(
    "div",
    { class: "dz-chips" },
    (q.options || []).map((o) =>
      h("button", {
        class: `dz-chip${selection.includes(o.id) ? " on" : ""}`,
        type: "button",
        onclick: () => onToggle(o.id),
      }, o.label),
    ),
  );
}

function renderQuestion() {
  const q = WIZARD_QUESTIONS[state.qIndex];
  const a = state.answers;
  const wrap = h("div", { class: "dz-qwrap" });

  wrap.append(h("h2", { class: "dz-qtitle" }, q.title));
  if (q.help) wrap.append(h("p", { class: "dz-qhelp" }, q.help));

  if (q.kind === "what") {
    const input = h("input", {
      class: "dz-input",
      type: "text",
      value: a.what || "",
      // barra vacía: sin texto predefinido. Hablar es el camino principal.
      placeholder: "",
      "aria-label": q.title,
      autofocus: true,
      oninput: (e) => {
        a.what = e.target.value;
        state.showChoices = false;
        state.suggestions = String(a.what).trim().length >= 2 ? wizardSuggestions(a.what) : [];
        state.qError = "";
        updateSuggestionsArea();
        saveProgress();
      },
      onkeydown: (e) => { if (e.key === "Enter") { e.preventDefault(); next(); } },
    });
    wrap.append(input);
    const wave = voiceSupported() ? voiceWave() : null;
    const mic = voiceButton(input, { wave });
    if (mic) {
      const micRow = h("div", { class: "dz-voice-row" }, wave ? wave.el : null, mic);
      wrap.append(micRow);
      if (state.autoMic) { state.autoMic = false; mic.click(); }
    }
    wrap.append(h("div", { id: "dz-suggestions" }));
    if (state.qError) wrap.append(h("p", { class: "dz-qerror" }, state.qError));
  } else if (q.kind === "name") {
    const input = h("input", {
      class: "dz-input",
      type: "text",
      value: a.name || "",
      placeholder: q.placeholder || "",
      "aria-label": q.title,
      oninput: (e) => { a.name = e.target.value; saveProgress(); },
      onkeydown: (e) => { if (e.key === "Enter") { e.preventDefault(); next(); } },
    });
    wrap.append(input);
    wrap.append(h("div", { class: "dz-resume" },
      h("button", {
        class: "btn ghost",
        type: "button",
        onclick: () => { state.namePicks = nameProposals(state.answers); render(); },
      }, q.magic || "Ponle nombre por mí"),
    ));
    if (state.namePicks.length) {
      wrap.append(h("div", { class: "dz-sug-list" },
        state.namePicks.map((n) =>
          h("button", {
            class: "dz-sug",
            type: "button",
            onclick: () => { a.name = n; state.namePicks = []; saveProgress(); render(); },
          }, n, h("span", { class: "dz-sug-sub" }, "Toca para usarlo")),
        ),
      ));
    }
  } else if (q.kind === "delivery") {
    wrap.append(multiChips(q, a.delivery ? [a.delivery] : [], (id) => {
      a.delivery = id;
      saveProgress();
      render();
    }));
    wrap.append(h("input", {
      class: "dz-input",
      type: "text",
      value: a.place || "",
      placeholder: q.placeholder || "",
      "aria-label": "Dónde te encuentran",
      oninput: (e) => { a.place = e.target.value; saveProgress(); },
      onkeydown: (e) => { if (e.key === "Enter") { e.preventDefault(); next(); } },
    }));
    if (state.qError) wrap.append(h("p", { class: "dz-qerror" }, state.qError));
  } else if (q.kind === "multi") {
    const key = q.id;
    wrap.append(multiChips(q, a[key] || [], (id) => {
      const list = a[key] || [];
      const i = list.indexOf(id);
      if (i >= 0) list.splice(i, 1); else list.push(id);
      a[key] = list;
      saveProgress();
      render();
    }));
    wrap.append(h("p", { class: "dz-skip" }, "Si algo no aplica, sigue nomás."));
  } else if (q.kind === "single") {
    wrap.append(h("div", { class: "dz-big-choices" },
      (q.options || []).map((o) =>
        h("button", {
          class: `btn${a.focus === o.id ? " primary" : ""}`,
          type: "button",
          onclick: () => {
            a.focus = o.id;
            saveProgress();
            next();
          },
        }, o.label),
      ),
    ));
    if (state.qError) wrap.append(h("p", { class: "dz-qerror" }, state.qError));
  }

  wrap.append(h("nav", { class: "dz-nav" },
    h("button", { class: "btn ghost", type: "button", onclick: back }, "Atrás"),
    q.kind === "single" ? h("span", { class: "dz-skip" }, "Toca tu respuesta y seguimos.") : h("button", { class: "btn primary", type: "button", onclick: next }, "Continuar"),
  ));

  turn(wrap);
  if (q.kind === "what") updateSuggestionsArea();
}

function turn(node) {
  const app = $("#dz-app");
  app.replaceChildren(node);
  const input = app.querySelector(".dz-input");
  if (input) input.focus();
}

function renderEntry() {
  const canVoice = voiceSupported();
  const wave = canVoice ? voiceWave() : null;
  const startTalking = () => {
    state.screen = "q"; state.qIndex = 0; state.autoMic = true; render();
  };
  const box = h("section", { class: "dz-entry" },
    h("h1", {}, WIZARD_ENTRY.title),
    h("p", { class: "lead" }, WIZARD_ENTRY.lead),
    wave ? wave.el : null,
    h("div", { class: "dz-resume" },
      canVoice
        ? h("button", { class: "dz-talk", type: "button", onclick: startTalking },
            h("span", { class: "dz-talk-mic" }, "🎙"), WIZARD_ENTRY.talk || "Háblame")
        : null,
      h("button", { class: "btn ghost", type: "button", onclick: () => { state.screen = "q"; state.qIndex = 0; render(); } }, WIZARD_ENTRY.cta),
      h("a", { class: "btn ghost", href: "/facil" }, "Ya tenía una tienda en proceso"),
    ),
    h("span", { class: "note" }, `☕ ${WIZARD_ENTRY.note}`),
  );
  $("#dz-app").replaceChildren(box);
}

function renderBreath() {
  const voiceOk = typeof window !== "undefined" && "speechSynthesis" in window;
  const speak = () => {
    try {
      const u = new SpeechSynthesisUtterance(BREATH_LINES.join(". "));
      u.lang = "es-MX";
      window.speechSynthesis.cancel();
      window.speechSynthesis.speak(u);
    } catch {}
  };
  const box = h("section", { class: "dz-breath" },
    h("p", { class: "dz-breath-line" }, BREATH_LINES[0]),
    h("p", { class: "dz-breath-line" }, BREATH_LINES[1]),
    h("p", { class: "dz-breath-line" }, BREATH_LINES[2]),
    h("div", { class: "dz-breath-actions" },
      voiceOk ? h("button", { class: "btn voice", type: "button", onclick: speak }, `🔊 ${BREATH_VOICE}`) : null,
      h("button", { class: "btn primary big", type: "button", onclick: () => { state.qIndex++; state.screen = "q"; render(); } }, BREATH_CTA),
    ),
  );
  $("#dz-app").replaceChildren(box);
}

function renderBuilding() {
  const box = h("section", { class: "dz-building" },
    h("h1", {}, CLOSING),
    h("div", { class: "dz-spinner" }),
  );
  $("#dz-app").replaceChildren(box);
}

function renderProposal() {
  const p = state.proposal;
  const frame = h("iframe", { title: "Vista previa de tu página", srcdoc: renderLocalPreviewHtml(p.draft) });

  const plan = h("section", { class: "dz-plan" },
    p.summary.map((row) =>
      h("div", { class: "dz-plan-row" },
        h("span", { class: "dz-plan-k" }, row.k),
        row.lines?.length
          ? h("div", { class: "dz-plan-lines" }, row.lines.map((l) => h("span", {}, l)))
          : h("span", { class: "dz-plan-v" }, row.v || ""),
      ),
    ),
    h("p", { class: "dz-plan-note" }, PROPOSAL_NOTE),
    h("div", { class: "dz-plan-ctas" },
      h("button", {
        class: "btn primary big",
        id: "dz-create",
        type: "button",
        disabled: state.creating,
        onclick: createMyPage,
      }, state.creating ? "Creando tu página…" : CREATE_CTA),
      h("button", { class: "btn ghost", type: "button", onclick: back, disabled: state.creating }, "Cambiar algo"),
    ),
    state.createError ? h("p", { class: "dz-plan-error" }, `${state.createError} `) : null,
    state.createError ? h("button", { class: "btn", type: "button", onclick: createMyPage }, RETRY_CTA) : null,
  );

  const box = h("section", { class: "dz-prop" },
    h("div", {},
      h("h2", {}, PROPOSAL_TITLE),
      plan,
    ),
    h("aside", { class: "dz-preview" },
      h("div", { class: "dz-phone" }, frame),
      h("p", { class: "mini" }, "Así se vería en el celular. Todo se puede cambiar."),
    ),
  );
  $("#dz-app").replaceChildren(box);
}

function render() {
  renderChrome();
  if (state.screen === "entry") renderEntry();
  else if (state.screen === "q") renderQuestion();
  else if (state.screen === "breath") renderBreath();
  else if (state.screen === "building") renderBuilding();
  else if (state.screen === "proposal") renderProposal();
}

// ---------- Arranque ----------

async function boot() {
  try { state.config = await api("GET", "/v1/config", undefined, null); } catch {}
  loadProgress();
  render();
}

boot();
