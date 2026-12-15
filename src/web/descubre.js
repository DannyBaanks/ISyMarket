// ISyMarket — CoDIA: recorrido conversacional con turnos reales.
// Abre directo en la primera pregunta (sin pantalla previa). CoDIA habla (voz local
// o del navegador), la persona responde por voz o texto, corrige la transcripción y
// confirma; CoDIA repite lo que entendió antes de avanzar. La clasificación por giro
// sólo aparece en el resumen, como sugerencia corregible o «pendiente de revisión».
// Los enlaces de cabecera (Atrás, marca/Menú) se conservan tal cual.

import { allCategoryChoices, prohibitedMatch } from "./taxonomy.js";
import { BUTTON_SIZE_OPTIONS, STYLE_OPTIONS, generateSku, renderLocalPreviewHtml, slugifyStoreName } from "./facil_logic.js";
import { ZONAS_MX } from "./zonas_mx.js";
import {
  BREATH_AFTER,
  BREATH_FALLBACK_MS,
  BREATH_LINES,
  CLOSING,
  CONTACT_ERROR,
  CONTACT_HELP,
  CREATE_ACCOUNT_CTA,
  CREATE_CTA,
  CREATE_ERROR,
  CREATED_TEXT,
  DESIRED_QUESTION,
  EDIT_CTA,
  MIN_CHARS_REPLY,
  PEY_COBROS_HELP,
  PROHIBITED_REPLY,
  PROPOSAL_NOTE,
  PROPOSAL_TITLE,
  PUBLISH_CTA,
  PENDING_CLASSIFICATION,
  RETRY_CTA,
  SUGGEST_CHIPS_TITLE,
  SUGGESTION_TAG,
  TRANSCRIBE_NOTE,
  WIZARD_ENTRY,
  WIZARD_QUESTIONS,
  buildProposal,
  channelOnly,
  classifyGiro,
  classificationLabel,
  customersEcho,
  isValidCp,
  migrateAnswers,
  migrateQIndex,
  nameProposals,
  newAnswers,
  newCreateAttempt,
  notSelling,
  needsHelp,
  parseCp,
  parseGoals,
  parsePayments,
  paymentsEcho,
  customerExamples,
  phoneDigits,
  questionSpeech,
  readyForSummary,
  runCreateAttempt,
  sloganEcho,
  sloganProposal,
  validEmail,
  validPhoneMx,
  validateQuestion,
  whatEcho,
  zoneEchoAlt,
  zoneEchoCp,
  zoneDisplay,
} from "./descubre_logic.js";
import { codiaSay, codiaStop, codiaTrack, codiaVisual, voiceButton, voiceSupported } from "./voz.js";

const PROGRESS_KEY = "ism.descubre.progress.v2";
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
  screen: "q", // q | breath | building | proposal
  qIndex: 0,
  answers: newAnswers(),
  resolvedWhat: null, // corrección del giro hecha en el resumen
  queueDecision: null, // decisión del equipo para este giro (cola de giros), si existe
  showChoices: false, // chips de giro abiertos en el resumen
  editing: null, // "name" | "what" | "slogan" | "zone" en el resumen
  editDraft: "",
  editError: "",
  zoneAlt: false, // editor de ubicación: estado + municipio en vez de CP
  altEstado: "",
  altMunicipio: "",
  contact: { email: "", phone: "" },
  contactError: "",
  created: null, // { siteId, slug, account, draft, published, publishedUrl, publishing, error }
  namePicks: [],
  qError: "",
  creating: false,
  createError: "",
  config: { dev_signup: false },
  proposal: null,
  // Turnos reales: CoDIA pregunta -> persona responde -> CoDIA repite lo entendido.
  phase: "answering", // answering | echo. La voz nunca bloquea el teclado.
  draft: "", // transcripción editable del turno actual
  submode: null, // null | "desired" | "examples" | "channel"
  examples: [],
  examplePicks: [],
  followup: "",
  breathDone: false,
};

// Núcleo de píxeles: vive durante todo el recorrido.
const visual = codiaVisual({ size: 210 });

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
    const current = localStorage.getItem(PROGRESS_KEY);
    const raw = JSON.parse(current ?? localStorage.getItem("ism.descubre.progress.v1") ?? "null");
    if (!raw || typeof raw !== "object") return false;
    const answers = migrateAnswers(raw.answers);
    const has = Boolean(String(answers.what || "").trim() || (raw.qIndex ?? 0) > 0);
    if (!has) return false;
    state.answers = answers;
    state.resolvedWhat = raw.resolvedWhat || null;
    const old = Number(raw.qIndex) || 0;
    // Sólo v1 usa los índices anteriores a la pregunta del eslogan.
    state.qIndex = current === null ? migrateQIndex(old) : (WIZARD_QUESTIONS[old] ? old : 0);
    if (old >= 6 && readyForSummary(answers) && (answers.goals.length || answers.goalsNote)) {
      state.screen = "proposal";
      state.proposal = buildProposal(state.answers, state.resolvedWhat, state.queueDecision);
      return true;
    }
    state.screen = "q";
    return true;
  } catch {
    return false;
  }
}

function resetAll() {
  codiaStop();
  state.screen = "q";
  state.qIndex = 0;
  state.answers = newAnswers();
  state.resolvedWhat = null;
  state.queueDecision = null;
  state.showChoices = false;
  state.editing = null;
  state.editDraft = "";
  state.editError = "";
  state.zoneAlt = false;
  state.altEstado = "";
  state.altMunicipio = "";
  state.created = null;
  state.namePicks = [];
  state.qError = "";
  state.proposal = null;
  state.draft = "";
  state.submode = null;
  state.breathDone = false;
  try { localStorage.removeItem(PROGRESS_KEY); localStorage.removeItem("ism.descubre.progress.v1"); } catch {}
  restartAttempt();
  askCurrent();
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

// ---------- Voz de CoDIA ----------

let speakToken = 0;
const SILENT_KEY = "ism.descubre.silent";
let silent = false;
try { silent = sessionStorage.getItem(SILENT_KEY) === "1"; } catch {}

/** CoDIA dice `text` (pista local si existe; síntesis dinámica si no). No toca fases. */
async function say(text, trackId = null) {
  if (silent) return false;
  const token = ++speakToken;
  codiaStop();
  visual.setState("speaking");
  const track = trackId ? await codiaTrack(trackId) : null;
  if (token !== speakToken) return false;
  let played = await codiaSay(text, {
    track,
    onLevel: (v) => visual.setLevel(v),
    onState: (s) => visual.setState(s),
  });
  if (token !== speakToken) return false;
  if (!played && track) {
    // Sin pista utilizable: síntesis dinámica de respaldo.
    played = await codiaSay(text, {
      onLevel: (v) => visual.setLevel(v),
      onState: (s) => visual.setState(s),
    });
    if (token !== speakToken) return false;
  }
  visual.setState("rest");
  visual.setLevel(0);
  return played;
}

// Renderizar una sola vez. La pista puede tardar, quedar bloqueada o terminar
// durante la edición. Ningún evento de audio debe reconstruir los controles.
function readPrompt() {
  if (state.phase === "echo") return say(state.lastEcho);
  const q = WIZARD_QUESTIONS[state.qIndex];
  if (state.submode === "examples") return say([state.followup, ...state.examples].join(". "));
  if (state.submode && state.followup) return say(state.followup);
  if (q.id === "name" && state.namePicks.length) return say([q.title, ...state.namePicks].join(". "));
  return say(questionSpeech(q, state.answers), `q-${q.id}`);
}

function askCurrent(followup = "") {
  state.qError = "";
  state.phase = "answering";
  state.followup = followup;
  render();
  readPrompt().catch(() => {});
}

function stopPrompt() {
  speakToken++;
  codiaStop();
  visual.setState("rest");
  visual.setLevel(0);
}

/** CoDIA repite lo que entendió y espera confirmación (o avanza sola en la primera). */
async function echoThen(text, { advanceAfter = false } = {}) {
  state.phase = "echo";
  state.lastEcho = text;
  state.draft = "";
  render();
  const echoQ = state.qIndex;
  const playback = say(text, null);
  const token = speakToken;
  const played = await playback;
  if (token !== speakToken || !advanceAfter) return played;
  // Si la persona ya confirmó (o corrigió) mientras CoDIA hablaba, no avanzar dos veces.
  if (state.phase !== "echo" || state.qIndex !== echoQ) return played;
  if (played) advance();
  else setTimeout(() => { if (token === speakToken && state.phase === "echo" && state.qIndex === echoQ) advance(); }, 1600);
  return played;
}

// ---------- Navegación del recorrido ----------

function advance() {
  state.qError = "";
  saveProgress();
  if (!silent && state.qIndex === BREATH_AFTER - 1) { state.screen = "breath"; state.breathDone = false; render(); return; }
  if (state.qIndex === WIZARD_QUESTIONS.length - 1) { startBuilding(); return; }
  state.qIndex++;
  saveProgress();
  state.draft = "";
  state.submode = null;
  state.examplePicks = [];
  askCurrent();
}

function confirmTranscription() {
  const q = WIZARD_QUESTIONS[state.qIndex];
  const text = String(state.draft || "").trim();
  state.qError = "";

  if (q.id === "what") {
    if (text.length < 2) { state.qError = MIN_CHARS_REPLY; render(); return; }
    if (prohibitedMatch(text)) { state.qError = PROHIBITED_REPLY; render(); return; }
    state.answers.what = text;
    saveProgress();
    // Sin sugerencias de giro en pantalla: CoDIA confirma con las palabras de la persona.
    echoThen(whatEcho(text), { advanceAfter: true });
    return;
  }
  if (q.id === "slogan") {
    if (text) {
      state.answers.sloganText = text;
      state.answers.sloganSource = "user";
      saveProgress();
      echoThen(sloganEcho(text));
    } else {
      advance(); // opcional: sin eslogan se sigue
    }
    return;
  }
  if (q.id === "name") {
    state.answers.name = text;
    saveProgress();
    advance();
    return;
  }
  if (q.id === "zone") {
    confirmZone(text);
    return;
  }
  if (q.id === "customers") {
    confirmCustomers(text);
    return;
  }
  if (q.id === "payments") {
    // El texto libre puede nombrar métodos: «en efectivo y por transferencia».
    const parsed = parsePayments(text);
    if (parsed) state.answers.payments = parsed;
    saveProgress();
    if (state.answers.payments.length) echoThen(paymentsEcho(state.answers.payments));
    else advance(); // sin selección: sigue (dato opcional)
    return;
  }
  if (q.id === "goals") {
    // El objetivo se puede elegir con toque/teclado, escribir o dictar.
    const parsed = parseGoals(text);
    if (parsed.length) {
      state.answers.goals = [...new Set([...(state.answers.goals || []), ...parsed])];
      state.answers.goalsNote = "";
    } else if (text) {
      state.answers.goalsNote = text;
    }
    saveProgress();
    advance();
    return;
  }
  advance();
}

/** Zona: CP con cinco dígitos; si el catálogo no lo resuelve, corrección o alternativa. */
async function confirmZone(text) {
  const cp = parseCp(text);
  if (!cp) {
    state.qError = isValidCp(text) ? "Confirma el código postal tocando «Sí, así es»." : "Dame el código postal con sus cinco dígitos.";
    render();
    return;
  }
  state.qError = "";
  render();
  let hit = null;
  try {
    hit = await api("GET", `/v1/cp/${cp}`, undefined, null);
  } catch (e) {
    if (e?.status === 404) {
      state.qError = "Ese código postal no está en el catálogo oficial. Revísalo o elige tu estado y municipio.";
      render();
      return;
    }
    // Sin servidor (o sin red): alternativa honesta, sin inventar lugares.
    state.qError = "No pude consultar el catálogo ahora. Elige tu estado y municipio.";
    openAltZone();
    return;
  }
  state.answers.zone = { cp, municipio: hit.municipio, estado: hit.estado };
  saveProgress();
  echoThen(zoneEchoCp(cp, hit.municipio, hit.estado));
}

/** «No sé mi código postal»: estado + municipio, sólo aquí. */
function openAltZone() {
  state.submode = "altzone";
  state.draft = "";
  state.qError = "";
  askCurrent("Elige tu estado y después tu municipio o alcaldía.");
}

async function confirmAltZone(estado, municipio) {
  const selected = ZONAS_MX.find((e) => e.label === estado);
  if (!selected || !municipio || !selected.municipios.includes(municipio)) {
    state.qError = "Elige estado y municipio.";
    render();
    return;
  }
  state.answers.zone = { cp: "", municipio, estado };
  saveProgress();
  echoThen(zoneEchoAlt(municipio, estado));
}

/** Clientes: turno abierto, público deseado, «no sé» con ejemplos, canales aparte. */
function confirmCustomers(text) {
  if (state.submode === "examples") {
    const picked = state.examplePicks.map((s) => s);
    const custom = text && !needsHelp(text) ? text : "";
    const combined = [...picked, custom].filter(Boolean).join(", ");
    if (!combined) { state.qError = "Toca los ejemplos que te sirvan o escribe el tuyo."; render(); return; }
    state.answers.customersText = combined;
    state.answers.customersDesired = false;
    saveProgress();
    state.submode = null;
    echoThen(customersEcho(combined));
    return;
  }
  if (state.submode === "desired") {
    if (!text) { state.qError = "Cuéntame a quién te gustaría llegar, o sáltalo con «Continuar»."; render(); return; }
    state.answers.customersText = text;
    state.answers.customersDesired = true;
    saveProgress();
    state.submode = null;
    echoThen(customersEcho(text, true));
    return;
  }
  if (!text) { state.qError = "Cuéntame quiénes son tus clientes, o continúa sin dato."; render(); return; }
  const channel = channelOnly(text);
  if (channel) {
    // WhatsApp y Facebook son canales, no tipos de cliente: CoDIA aclara.
    state.answers.customersText = text;
    saveProgress();
    state.submode = "channel";
    state.draft = "";
    askCurrent(`¿Quién te compra por ${channel}? Por ejemplo: vecinos, negocios, familias.`);
    return;
  }
  if (notSelling(text)) {
    state.answers.customersText = text;
    state.answers.customersDesired = true;
    saveProgress();
    state.submode = "desired";
    state.draft = "";
    askCurrent(`${DESIRED_QUESTION} Dilo como te gustaría que llegaran.`);
    return;
  }
  if (needsHelp(text)) {
    state.submode = "examples";
    state.examples = customerExamples(state.answers.what);
    state.examplePicks = [];
    state.draft = "";
    askCurrent("No pasa nada. Te doy ideas parecidas a lo que ofreces: toca las que te sirvan o escribe otra.");
    return;
  }
  state.answers.customersText = text;
  state.answers.customersDesired = false;
  saveProgress();
  echoThen(customersEcho(text));
}

function confirmEcho() {
  // «Sí, así es»: el turno quedó confirmado.
  state.phase = "answering";
  advance();
}

function correctEcho() {
  stopPrompt();
  // «Corregir»: vuelve el campo con lo dicho, editable.
  state.phase = "answering";
  const q = WIZARD_QUESTIONS[state.qIndex];
  if (q.id === "customers") state.draft = state.answers.customersText || "";
  else state.draft = draftFor(q);
  render();
}

function back() {
  stopPrompt();
  state.qError = "";
  if (state.screen === "proposal") {
    state.screen = "q";
    state.qIndex = WIZARD_QUESTIONS.length - 1;
    state.phase = "answering";
    render();
    return;
  }
  if (state.screen === "building") { state.screen = "proposal"; render(); return; }
  if (state.screen === "breath") {
    // Salir de la pausa cancela la voz y la transición automática; respuestas intactas.
    state.screen = "q";
    state.phase = "answering";
    render();
    return;
  }
  if (state.qIndex > 0) {
    state.qIndex--;
    state.phase = "answering";
    state.draft = draftFor(WIZARD_QUESTIONS[state.qIndex]);
    state.submode = null;
    state.examplePicks = [];
    render();
    return;
  }
  // Primera pregunta: no hay pantalla previa; el núcleo queda en reposo.
  state.phase = "answering";
  render();
}

function draftFor(q) {
  const a = state.answers;
  if (q.id === "what") return a.what || "";
  if (q.id === "slogan") return a.sloganText || "";
  if (q.id === "name") return a.name || "";
  if (q.id === "zone") return a.zone?.cp || "";
  if (q.id === "customers") return a.customersText || "";
  if (q.id === "goals") return a.goalsNote || "";
  return "";
}

// ---------- Resumen ----------

function startBuilding() {
  codiaStop();
  state.screen = "building";
  render();
  say(CLOSING, null).catch(() => {});
  setTimeout(() => {
    buildProposalScreen();
  }, 900);
}

async function buildProposalScreen() {
  // Si el equipo ya decidió este giro antes, la decisión se reutiliza aquí.
  const what = String(state.answers.what || "").trim();
  if (what && !state.resolvedWhat) {
    try {
      const d = await api("GET", `/v1/giro-resoluciones?giro=${encodeURIComponent(what)}`, undefined, null);
      if (d && (d.category_id || d.new_label)) state.queueDecision = { categoryId: d.category_id, subcategoryId: d.subcategory_id, new_label: d.new_label };
    } catch {}
  }
  state.proposal = buildProposal(state.answers, state.resolvedWhat, state.queueDecision);
  state.screen = "proposal";
  state.showChoices = false;
  state.editing = null;
  state.editError = "";
  render();
}

function pickSuggestion(s) {
  state.resolvedWhat = { categoryId: s.categoryId, subcategoryId: s.subcategoryId || null };
  state.showChoices = false;
  state.proposal = buildProposal(state.answers, state.resolvedWhat, state.queueDecision);
  saveProgress();
  render();
}

// ---------- Resumen: edición en el mismo lugar ----------
// Nada de «Cambiar algo»: cada dato editable abre su campo en la fila y listo.

function startEdit(field) {
  state.editing = field;
  state.editError = "";
  state.zoneAlt = false;
  const a = state.answers;
  state.editDraft = field === "name" ? a.name || "" : field === "what" ? a.what || "" : field === "slogan" ? a.sloganText || "" : a.zone?.cp || "";
  if (field === "zone") {
    state.editEstado = ZONAS_MX.find((e) => e.label === a.zone?.estado || e.id === a.zone?.estado)?.id || "";
    state.editMunicipio = a.zone?.municipio || "";
  }
  render();
  const input = document.querySelector(".dz-edit input, .dz-edit select");
  if (input) input.focus();
}

function cancelEdit() {
  state.editing = null;
  state.editError = "";
  state.zoneAlt = false;
  render();
}

function finishEdit() {
  state.editing = null;
  state.editError = "";
  state.zoneAlt = false;
  state.proposal = buildProposal(state.answers, state.resolvedWhat, state.queueDecision);
  saveProgress();
  render();
}

async function refreshQueueDecision() {
  const what = String(state.answers.what || "").trim();
  if (what) {
    try {
      const d = await api("GET", `/v1/giro-resoluciones?giro=${encodeURIComponent(what)}`, undefined, null);
      if (d && (d.category_id || d.new_label)) state.queueDecision = { categoryId: d.category_id, subcategoryId: d.subcategory_id, new_label: d.new_label };
      else state.queueDecision = null;
    } catch {}
  }
  if (state.screen !== "proposal") return;
  state.proposal = buildProposal(state.answers, state.resolvedWhat, state.queueDecision);
  render();
}

function applyEdit() {
  const field = state.editing;
  const text = String(state.editDraft || "").trim();
  if (field === "name") {
    if (text.length < 2) { state.editError = "Escribe el nombre de tu negocio."; render(); return; }
    state.answers.name = text;
    finishEdit();
    return;
  }
  if (field === "what") {
    if (text.length < 2) { state.editError = MIN_CHARS_REPLY; render(); return; }
    if (prohibitedMatch(text)) { state.editError = PROHIBITED_REPLY; render(); return; }
    state.answers.what = text;
    // El giro declarado cambió: la sugerencia anterior ya no aplica. Se vuelve a
    // consultar la cola del equipo y, si no hay coincidencia clara, quedará pendiente.
    state.resolvedWhat = null;
    state.queueDecision = null;
    finishEdit();
    refreshQueueDecision();
    return;
  }
  if (field === "slogan") {
    state.answers.sloganText = text;
    state.answers.sloganSource = text ? "user" : "";
    finishEdit();
    return;
  }
  if (field === "zone") {
    saveZoneEdit();
  }
}

async function saveZoneEdit() {
  if (state.zoneAlt) {
    const selected = ZONAS_MX.find((e) => e.id === state.editEstado);
    const municipio = state.editMunicipio || "";
    if (!selected || !municipio || !selected.municipios.includes(municipio)) { state.editError = "Elige estado y municipio."; render(); return; }
    state.answers.zone = { cp: "", municipio, estado: selected.label };
    finishEdit();
    return;
  }
  const cp = parseCp(state.editDraft);
  if (!cp) { state.editError = "Dame el código postal con sus cinco dígitos."; render(); return; }
  state.editError = "";
  render();
  let hit = null;
  try {
    hit = await api("GET", `/v1/cp/${cp}`, undefined, null);
  } catch (e) {
    state.editError = e?.status === 404 ? "Ese código postal no está en el catálogo oficial. Revísalo." : "No pude consultar el catálogo ahora. Inténtalo de nuevo.";
    render();
    return;
  }
  state.answers.zone = { cp, municipio: hit.municipio, estado: hit.estado };
  finishEdit();
}

// ---------- Contacto del alta demo ----------

function needsNewAccount() {
  if (!state.config?.dev_signup) return false;
  if (readStudioAccount()) return false;
  const attempt = loadAttempt();
  return !attempt.account;
}

function needsDemoContact() {
  return state.config?.payments_mode === "fixture" && needsNewAccount();
}

function contactReady() {
  if (!needsDemoContact()) return true;
  return validEmail(state.contact.email) && validPhoneMx(state.contact.phone);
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

function persistHandoff(draft, siteId, slug, account) {
  try { localStorage.removeItem(PROGRESS_KEY); localStorage.removeItem("ism.descubre.progress.v1"); } catch {}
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
}

/** Dueño de la tienda recién creada: entra directo a editar (sin guía). */
function editUrl(siteId) {
  return `/facil?site=${encodeURIComponent(siteId)}&guia=0&editar=1`;
}

function markFacilPublished(url) {
  try {
    const raw = JSON.parse(localStorage.getItem(FACIL_DRAFT_KEY) || "null");
    if (raw) localStorage.setItem(FACIL_DRAFT_KEY, JSON.stringify({ ...raw, published: true, publishedUrl: url }));
  } catch {}
}

async function publishStore() {
  const c = state.created;
  if (!c || c.publishing || !c.account?.token) return;
  c.publishing = true;
  c.error = "";
  render();
  try {
    await api("POST", `/v1/sites/${c.siteId}/publish`, {}, c.account.token);
    c.published = true;
    c.publishedUrl = `${location.origin}/s/${encodeURIComponent(c.slug)}/`;
    markFacilPublished(c.publishedUrl);
    say(state.config?.browser_demo ? "Tu tienda de prueba está disponible en este navegador." : "¡Listo! Tu tienda ya está publicada. Compártela con quien quieras.", null).catch(() => {});
  } catch (err) {
    c.error = "No pude publicar ahora. Inténtalo de nuevo cuando quieras.";
  }
  c.publishing = false;
  render();
}

async function createMyPage() {
  if (state.creating) return;
  if (!contactReady()) {
    state.contactError = CONTACT_ERROR;
    render();
    return;
  }
  state.creating = true;
  state.createError = "";
  state.contactError = "";
  render();
  try {
    const draft = state.proposal.draft;
    const style = STYLE_OPTIONS.find((s) => s.id === draft.theme) || STYLE_OPTIONS[0];
    // Alta idempotente (B1): un reintento retoma el mismo intento, nunca crea otra tienda.
    const { siteId, slug, account } = await runCreateAttempt(loadAttempt(), {
      api,
      save: saveAttempt,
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
      // Cola de giros: sin clasificación clara, el giro declarado se registra asociado a la tienda.
      giroRequest: state.proposal.suggestion ? undefined : { giro: String(state.answers.what || "").trim() },
    });
    persistHandoff(draft, siteId, slug, account);
    state.creating = false;
    if (!siteId) {
      // Sin cuenta ni sitio (alta no configurada): el Modo Fácil sigue el alta.
      window.location.href = "/facil?guia=0&autostart=1";
      return;
    }
    state.created = { siteId, slug, account, draft, published: false, publishedUrl: null, publishing: false, error: "" };
    state.screen = "created";
    render();
    // Texto y voz de éxito: la vista queda abierta, sin redirección ni pasos extra.
    say(CREATED_TEXT, null).catch(() => {});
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
  if (state.screen === "building") return;

  const dots = h("div", { class: "dz-dots", "aria-hidden": "true" });
  WIZARD_QUESTIONS.forEach((q, i) => {
    if (i === BREATH_AFTER) dots.append(h("span", { class: `dz-dot pause${state.screen === "breath" ? " now" : ""}` }));
    const cls = state.screen === "proposal" || state.screen === "building" || state.screen === "created" || i < state.qIndex ? " done" : i === state.qIndex && state.screen === "q" ? " now" : "";
    dots.append(h("span", { class: `dz-dot${cls}` }));
  });
  host.append(dots);
  if (state.screen === "q") host.append(h("span", { class: "dz-count" }, `Pregunta ${state.qIndex + 1} de ${WIZARD_QUESTIONS.length}`));
  if (state.screen === "created") host.append(h("span", { class: "dz-count" }, "Tu tienda"));
  if (state.screen === "q" || state.screen === "breath") host.append(h("button", { class: "dz-again", type: "button", onclick: resetAll }, WIZARD_ENTRY.again));
}

// ---------- Piezas de UI ----------

function coreEl() {
  return visual.el;
}

function voiceControls(q) {
  const choices = q.options || state.submode === "examples" || (q.id === "name" && state.namePicks.length);
  const label = state.phase === "echo" ? "Escuchar respuesta"
    : choices ? "Escuchar pregunta y opciones" : "Escuchar pregunta";
  const hint = h("span", { class: "dz-voice-hint", role: "status" });
  const replay = h("button", { class: "dz-hear", type: "button", onclick: () => readPrompt().catch(() => {}) },
    h("span", { "aria-hidden": "true" }, "🔊"), label);
  const toggle = h("button", { class: "dz-silence", type: "button" });
  const sync = () => {
    replay.hidden = silent;
    hint.textContent = silent ? "La lectura de CoDIA está desactivada." : "Si no oyes a CoDIA, sube el volumen.";
    toggle.textContent = silent ? "Activar voz" : "Seguir sin voz";
  };
  toggle.addEventListener("click", () => {
    silent = !silent;
    try { sessionStorage.setItem(SILENT_KEY, silent ? "1" : "0"); } catch {}
    sync();
    if (silent) stopPrompt();
    else readPrompt().catch(() => {});
  });
  sync();
  return h("div", { class: "dz-voice-controls" }, hint, replay, toggle);
}

function micRow(input) {
  if (!voiceSupported()) return null;
  const mic = voiceButton(input, { disabledReason: "" });
  if (!mic) return null;
  mic.addEventListener("click", stopPrompt, { capture: true });
  // voiceButton() devuelve el elemento <button> (compatible con Modo Fácil).
  return h("div", { class: "dz-voice-row" }, mic);
}

/** Bocina independiente por opción: la escucha no cambia la selección. */
function hearButton(text) {
  if (silent) return null;
  const label = String(text || "").trim();
  return h("button", {
    class: "dz-hear-opt",
    type: "button",
    "aria-label": `Escuchar ${label}`,
    title: `Escuchar ${label}`,
    onclick: (e) => {
      e.preventDefault();
      e.stopPropagation();
      if (label) say(label, null).catch(() => {});
    },
  }, "🔊");
}

function multiChips(q, selection, onToggle) {
  return h("div", { class: "dz-chips" },
    (q.options || []).map((o) => h("button", {
      class: `dz-chip${selection.includes(o.id) ? " on" : ""}`,
      type: "button",
      "aria-pressed": String(selection.includes(o.id)),
      onclick: () => onToggle(o.id),
    }, o.label)),
  );
}

function suggestionChips(items, onPick) {
  return h(
    "div",
    { class: "dz-sug-list", role: "list" },
    items.map((s) =>
      h("div", { class: "dz-sug-wrap" },
        h("button", {
          class: "dz-sug",
          type: "button",
          role: "listitem",
          onclick: () => onPick(s),
        },
          s.label,
          s.categoryLabel ? h("span", { class: "dz-sug-sub" }, s.categoryLabel) : null,
        ),
        hearButton(s.label),
      ),
    ),
  );
}

// ---------- Pantalla de pregunta ----------

function renderQuestion() {
  const q = WIZARD_QUESTIONS[state.qIndex];
  const a = state.answers;
  const wrap = h("div", { class: "dz-qwrap", "data-phase": state.phase });

  wrap.append(h("div", { class: "dz-core-row" }, coreEl(), voiceControls(q)));
  const manual = state.submode === "altzone" && state.phase !== "echo";
  wrap.append(h("h2", { class: "dz-qtitle" }, manual ? "¿Dónde está tu negocio?" : q.title));
  if (state.phase === "echo") {
    wrap.append(renderEcho());
  } else {
    const help = q.options ? "Puedes elegir varias opciones o escribir tu respuesta." : q.help;
    if (!manual) wrap.append(h("p", { class: "dz-qhelp" }, state.submode ? state.followup : help));
    wrap.append(renderAnswer(q, a));
  }
  $("#dz-app").replaceChildren(wrap);
}

function renderEcho() {
  const box = h("div", { class: "dz-echo" });
  box.append(h("p", { class: "dz-echo-text" }, state.lastEcho || ""));
  // El texto del eco lo fija echoThen antes de renderizar; lo volcamos aquí:
  box.append(h("div", { class: "dz-echo-actions" },
    h("button", { class: "btn primary", type: "button", onclick: confirmEcho }, "Sí, así es"),
    h("button", { class: "btn ghost", type: "button", onclick: correctEcho }, "Corregir"),
  ));
  return box;
}

function renderAnswer(q, a) {
  const box = h("div", { class: "dz-answer" });

  // «Confirmar» se habilita en vivo (dictado, teclado o toque) sin re-render: el foco
  // y el cursor no se mueven. Regla: oferta y CP exigen texto; el resto es opcional.
  const confirmDisabled = () => (q.id === "what" || q.id === "zone") && !String(state.draft || "").trim() && !(q.id === "zone" && state.answers.zone);
  const syncConfirm = () => {
    const b = document.getElementById("dz-confirm");
    if (b) b.disabled = confirmDisabled();
  };

  if (q.id === "zone" && state.submode === "altzone") {
    box.append(renderAltZone());
    return box;
  }

  if (q.kind === "what" || q.kind === "slogan" || q.kind === "name" || q.id === "customers" || (q.id === "zone" && state.submode !== "altzone")) {
    const input = h("input", {
      class: "dz-input",
      type: "text",
      value: state.draft,
      placeholder: q.id === "zone" ? "Cinco dígitos, por ejemplo 06000" : q.id === "customers" ? state.submode === "desired" ? "A quién te gustaría llegar…" : "Quiénes te compran…"
        : q.id === "slogan" ? "Escribe tu eslogan (opcional)"
        : q.id === "name" ? "Escribe el nombre de tu negocio" : "Escribe lo que vendes u ofreces",
      "aria-label": q.title,
      inputmode: q.id === "zone" ? "numeric" : undefined,
      maxlength: q.id === "zone" ? 5 : 160,
      oninput: (e) => {
        state.draft = e.target.value;
        state.qError = "";
        syncConfirm();
        // al editar, la siguiente confirmación lee el texto corregido (el eco se genera al confirmar)
      },
      onkeydown: (e) => { if (e.key === "Enter") { e.preventDefault(); confirmTranscription(); } },
    });
    box.append(input);
    box.append(micRow(input));

    if (q.id === "customers" && state.submode === "examples") {
      box.append(h("p", { class: "dz-sug-title" }, "Toca uno o varios, o escribe otro:"));
      box.append(h("div", { class: "dz-sug-list" },
        state.examples.map((ex) =>
          h("div", { class: "dz-sug-wrap" },
            h("button", {
              class: `dz-sug${state.examplePicks.includes(ex) ? " on" : ""}`,
              type: "button",
              "aria-pressed": state.examplePicks.includes(ex) ? "true" : "false",
              onclick: () => {
                const i = state.examplePicks.indexOf(ex);
                if (i >= 0) state.examplePicks.splice(i, 1);
                else state.examplePicks.push(ex);
                render();
              },
            }, ex),
          ),
        ),
      ));
    }
    if (q.id === "slogan") {
      box.append(h("div", { class: "dz-resume" },
        h("button", {
          class: "btn ghost",
          type: "button",
          onclick: () => {
            const sug = sloganProposal(state.answers.what);
            state.draft = sug;
            state.answers.sloganText = sug;
            state.answers.sloganSource = "codia";
            saveProgress();
            echoThen(sloganEcho(sug));
          },
        }, "Sugiéreme uno"),
      ));
    }
    if (q.id === "name") {
      box.append(h("div", { class: "dz-resume" },
        h("button", {
          class: "btn ghost",
          type: "button",
          onclick: () => { state.namePicks = nameProposals(state.answers); render(); },
        }, q.magic || "Ponle nombre por mí"),
      ));
      if (state.namePicks.length) {
        box.append(h("div", { class: "dz-sug-list" },
          state.namePicks.map((n) =>
            h("div", { class: "dz-sug-wrap" },
              h("button", {
                class: "dz-sug",
                type: "button",
                onclick: () => { state.draft = n; state.namePicks = []; syncConfirm(); render(); },
              }, n, h("span", { class: "dz-sug-sub" }, "Toca para usarlo")),
            ),
          ),
        ));
      }
    }
    // Nota tenue y legible: la persona verifica la transcripción.
    box.append(h("p", { class: "dz-transcribe-note" }, TRANSCRIBE_NOTE));
    if (q.id === "zone") {
      box.append(h("button", {
        class: "btn ghost dz-altzone",
        type: "button",
        onclick: openAltZone,
      }, "No sé mi código postal"));
    }
  } else if (q.kind === "payments") {
    box.append(multiChips(q, a.payments || [], (id) => {
      const list = [...(a.payments || [])];
      if (id === "ninguna") {
        a.payments = list.includes("ninguna") ? [] : ["ninguna"];
      } else {
        const i = list.indexOf(id);
        if (i >= 0) list.splice(i, 1);
        else list.push(id);
        a.payments = list.filter((x) => x !== "ninguna");
      }
      state.draft = "";
      saveProgress();
      render();
    }));
    const input = h("input", {
      class: "dz-input",
      type: "text",
      value: state.draft,
      placeholder: "O escribe cómo te pagan…",
      "aria-label": q.title,
      oninput: (e) => { state.draft = e.target.value; state.qError = ""; },
      onkeydown: (e) => { if (e.key === "Enter") { e.preventDefault(); confirmTranscription(); } },
    });
    box.append(input);
    box.append(micRow(input));
    box.append(h("p", { class: "dz-transcribe-note" }, TRANSCRIBE_NOTE));
  } else if (q.kind === "multi") {
    box.append(multiChips(q, a[q.id] || [], (id) => {
      const list = a[q.id] || [];
      const i = list.indexOf(id);
      if (i >= 0) list.splice(i, 1); else list.push(id);
      a[q.id] = list;
      saveProgress();
      render();
    }));
    // Además de tocar/teclear una opción, se puede escribir o dictar el objetivo.
    const input = h("input", {
      class: "dz-input",
      type: "text",
      value: state.draft,
      placeholder: q.id === "goals" ? "O escribe o dicta lo que quieres lograr…" : "O escribe tu respuesta…",
      "aria-label": q.title,
      oninput: (e) => { state.draft = e.target.value; state.qError = ""; },
      onkeydown: (e) => { if (e.key === "Enter") { e.preventDefault(); confirmTranscription(); } },
    });
    box.append(input);
    box.append(micRow(input));
    box.append(h("p", { class: "dz-transcribe-note" }, TRANSCRIBE_NOTE));
    box.append(h("p", { class: "dz-skip" }, "Si algo no aplica, sigue nomás."));
  }

  if (state.qError) box.append(h("p", { class: "dz-qerror" }, state.qError));

  box.append(h("nav", { class: "dz-nav" },
    state.qIndex > 0 || state.screen !== "q" ? h("button", { class: "btn ghost", type: "button", onclick: back }, "Atrás") : h("span", {}),
    h("button", {
      class: "btn primary",
      type: "button",
      id: "dz-confirm",
      onclick: confirmTranscription,
      disabled: confirmDisabled(),
    }, q.id === "what" || q.id === "slogan" || q.id === "customers" || q.id === "payments" ? "Confirmar" : "Continuar"),
  ));
  return box;
}

function renderAltZone() {
  const box = h("div", { class: "dz-altzone-box" },
    h("p", { class: "dz-qhelp" }, "Elige tu estado y después tu municipio o alcaldía."),
    renderZoneSelects("altEstado", "altMunicipio"),
  );
  if (state.qError) box.append(h("p", { class: "dz-qerror" }, state.qError));
  box.append(h("nav", { class: "dz-nav" },
    h("button", { class: "btn ghost", type: "button", onclick: () => { stopPrompt(); state.submode = null; state.phase = "answering"; state.qError = ""; render(); } }, "Atrás"),
    h("button", {
      class: "btn primary",
      type: "button",
      onclick: () => confirmAltZone(ZONAS_MX.find(e => e.id === state.altEstado)?.label, state.altMunicipio),
    }, "Continuar"),
  ));
  return box;
}

// ---------- Pausa amable (avanza sola) ----------

let breathTimer = 0;

function renderBreath() {
  const box = h("section", { class: "dz-breath" },
    h("div", { class: "dz-core-row" }, coreEl()),
    h("p", { class: "dz-breath-line" }, BREATH_LINES[0]),
    h("p", { class: "dz-breath-line" }, BREATH_LINES[1]),
    h("p", { class: "dz-breath-line" }, BREATH_LINES[2]),
  );
  $("#dz-app").replaceChildren(box);

  clearTimeout(breathTimer);
  const advanceOnce = () => {
    clearTimeout(breathTimer);
    if (state.screen !== "breath" || state.breathDone) return;
    state.breathDone = true;
    state.qIndex++;
    saveProgress();
    state.screen = "q";
    state.draft = "";
    state.submode = null;
    askCurrent();
  };
  // La pausa también se puede saltar si la reproducción queda pendiente.
  box.append(h("button", { type: "button", class: "btn ghost", onclick: advanceOnce }, "Continuar"));
  say(BREATH_LINES.join(". ") + ".", "breath").then((played) => {
    if (state.screen !== "breath" || state.breathDone) return;
    breathTimer = setTimeout(advanceOnce, played ? 700 : BREATH_FALLBACK_MS);
  });
}

function cancelBreath() {
  clearTimeout(breathTimer);
}

// ---------- Armado y resumen ----------

function renderBuilding() {
  const box = h("section", { class: "dz-building" },
    h("h1", {}, CLOSING),
    h("div", { class: "dz-spinner" }),
  );
  $("#dz-app").replaceChildren(box);
}

// El previsual de CoDIA reutiliza el del Modo Fácil sin tocar sus archivos: aquí
// se corrige sólo la indicación vieja de «Paso 3», que ya no existe en este recorrido.
function codiaPreviewHtml(draft) {
  return renderLocalPreviewHtml(draft).replace(
    "Agrega tu primer producto en el Paso 3 y aparecerá aquí al instante.",
    "Agrega tu primer producto desde «Editar tienda» y aparecerá aquí al instante.",
  );
}

function renderProposal() {
  const p = state.proposal;
  const frame = h("iframe", { title: "Vista previa de tu página", srcdoc: codiaPreviewHtml(p.draft) });

  const editButton = (field, label) => h("button", {
    class: "dz-mini-link",
    type: "button",
    onclick: () => startEdit(field),
  }, label);

  const rows = p.summary.map((row) => {
    const cell = h("div", { class: "dz-plan-row" });
    cell.append(h("span", { class: "dz-plan-k" }, row.k));
    // El valor principal siempre se ve; las líneas («Hoy usas…») van debajo.
    // Antes las líneas reemplazaban a «Cobra con CoDi vía Pey».
    if (row.v) cell.append(h("span", { class: "dz-plan-v" }, row.v));
    if (row.lines?.length) cell.append(h("div", { class: "dz-plan-lines" }, row.lines.map((l) => h("span", {}, l))));
    if (row.note) cell.append(h("span", { class: `dz-tag${row.pending ? " pending" : ""}` }, row.note));
    if (row.k === "Eslogan") {
      cell.append(state.editing === "slogan"
        ? renderEditBox("slogan", { maxlength: 140, "aria-label": "Editar eslogan" })
        : editButton("slogan", "Editar eslogan"));
    }
    if (row.k === "Tu página se llama") {
      cell.append(state.editing === "name"
        ? renderEditBox("name", { maxlength: 80, "aria-label": "Editar nombre" })
        : editButton("name", "Editar nombre"));
    }
    if (row.k === "Lo tuyo es") {
      cell.append(state.editing === "what"
        ? renderEditBox("what", { maxlength: 160, "aria-label": "Editar lo que ofreces" })
        : editButton("what", "Editar giro declarado"));
    }
    if (row.help) cell.append(h("span", { class: "dz-plan-help" }, row.help));
    if (row.entregaLocal) cell.append(h("span", { class: "dz-plan-extra" }, row.entregaLocal));
    if (row.payoutNote) cell.append(h("span", { class: "dz-plan-help" }, row.payoutNote));
    if (row.k === "Ubicación") {
      cell.append(state.editing === "zone"
        ? renderEditBox("zone", { inputmode: "numeric", maxlength: 5, "aria-label": "Editar código postal" })
        : editButton("zone", "Editar ubicación"));
    }
    if (row.k === "Giro en ISyMarket") {
      cell.append(h("button", { class: "dz-mini-link", type: "button", onclick: () => { state.showChoices = !state.showChoices; render(); } }, "Editar clasificación"));
      if (row.pending) cell.append(h("span", { class: "dz-plan-help" }, "Tu giro queda declarado con tus palabras y el equipo de ISyMarket lo revisará para asignarle su lugar."));
    }
    return cell;
  });

  const plan = h("section", { class: "dz-plan" },
    rows,
    state.showChoices
      ? h("div", { class: "dz-plan-choices" },
          h("p", { class: "dz-sug-title" }, SUGGEST_CHIPS_TITLE),
          suggestionChips(allCategoryChoices(), pickSuggestion),
        )
      : null,
    h("p", { class: "dz-plan-note" }, PROPOSAL_NOTE),
    renderContactBlock(),
    h("div", { class: "dz-plan-ctas" },
      h("button", {
        class: "btn primary big",
        id: "dz-create",
        type: "button",
        disabled: state.creating || !contactReady(),
        onclick: createMyPage,
      }, state.creating ? (needsNewAccount() ? "Creando tu cuenta…" : "Creando tu página…") : needsNewAccount() ? CREATE_ACCOUNT_CTA : CREATE_CTA),
    ),
    state.contactError ? h("p", { class: "dz-plan-error" }, state.contactError) : null,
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
      h("p", { class: "mini" }, "Así se ve en el celular. El catálogo empieza vacío: lo llenas en el editor."),
    ),
  );
  $("#dz-app").replaceChildren(box);
}

function renderEditBox(field, attrs = {}) {
  const box = h("div", { class: "dz-edit" });
  if (field === "zone" && state.zoneAlt) {
    box.append(renderZoneSelects("editEstado", "editMunicipio"));
  } else {
    box.append(h("input", {
      class: "dz-input",
      type: "text",
      value: state.editDraft,
      ...attrs,
      oninput: (e) => { state.editDraft = e.target.value; state.editError = ""; },
      onkeydown: (e) => { if (e.key === "Enter") { e.preventDefault(); applyEdit(); } },
    }));
  }
  if (field === "zone") {
    box.append(h("button", {
      class: "dz-mini-link",
      type: "button",
      onclick: () => { state.zoneAlt = !state.zoneAlt; state.editError = ""; render(); },
    }, state.zoneAlt ? "Usar código postal" : "No sé mi código postal"));
  }
  box.append(h("div", { class: "dz-edit-actions" },
    h("button", { class: "btn", type: "button", onclick: applyEdit }, "Listo"),
    h("button", { class: "btn ghost", type: "button", onclick: cancelEdit }, "Cancelar"),
  ));
  if (state.editError) box.append(h("p", { class: "dz-qerror" }, state.editError));
  return box;
}

// Listas en la página para que el navegador no cierre un menú emergente al
// cambiar el foco. La pregunta y el resumen comparten el mismo selector.
function renderZoneSelects(stateKey, townKey) {
  const normalize = text => text.trim().toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  const states = [...ZONAS_MX].sort((a, b) => a.label.localeCompare(b.label, "es-MX"));
  const towns = () => states.find(e => e.id === state[stateKey])?.municipios || [];

  function list(label, key, items, onChange) {
    const search = h("input", {
      type: "search", class: "dz-input", "aria-label": "Buscar " + label.toLowerCase(),
      placeholder: "Buscar…", autocomplete: "off",
    });
    const select = h("select", { class: "dz-input", size: 4, "aria-label": label });
    function fill() {
      const term = normalize(search.value);
      const matches = items().filter(item => normalize(item.label).includes(term));
      select.replaceChildren(
        h("option", { value: "", hidden: true }, "Elige una opción"),
        ...matches.map(item => h("option", { value: item.id }, item.label)),
      );
      if (!matches.length) select.append(h("option", { disabled: true },
        search.disabled ? "Elige primero el estado" : "Sin coincidencias"));
      const prev = state[key] || "";
      select.value = prev;
      if (prev && !select.value) {
        state[key] = "";
        onChange?.();
      }
    }
    const update = () => {
      if (state[key] === select.value) return;
      state[key] = select.value;
      onChange?.();
    };
    select.addEventListener("change", update);
    search.addEventListener("input", fill);
    search.addEventListener("keydown", e => {
      if (e.key !== "Enter" && e.key !== "ArrowDown") return;
      e.preventDefault();
      const first = select.querySelector("option:not([hidden]):not([disabled])");
      if (!first) return;
      select.value = first.value;
      update();
      select.focus();
    });
    return {
      el: h("div", { class: "dz-zone-field" }, h("strong", {}, label), search, select),
      reset(disabled = false) {
        search.disabled = select.disabled = disabled;
        search.value = "";
        fill();
      },
    };
  }
  const town = list("Municipio o alcaldía", townKey, () => towns().map(m => ({ id: m, label: m })));
  const region = list("Estado", stateKey, () => states, () => {
    state[townKey] = "";
    town.reset(!state[stateKey]);
  });
  region.reset();
  town.reset(!state[stateKey]);
  return h("div", { class: "dz-zones" }, region.el, town.el);
}

/** Error visible por campo. Vacío mientras no haya nada escrito. */
function contactFieldError(field) {
  const value = field === "email" ? state.contact.email : state.contact.phone;
  if (!String(value || "").trim()) return "";
  if (field === "email") return validEmail(value) ? "" : "Escribe un correo válido, por ejemplo ana@negocio.mx.";
  return validPhoneMx(value) ? "" : "El teléfono debe tener diez dígitos nacionales.";
}

function renderContactBlock() {
  if (!needsDemoContact()) return null;
  const emailError = contactFieldError("email");
  const phoneError = contactFieldError("phone");
  const emailInput = h("input", {
    id: "dz-email",
    class: "dz-input",
    type: "email",
    inputmode: "email",
    autocomplete: "email",
    maxlength: 120,
    value: state.contact.email,
    "aria-label": "Correo electrónico",
    "aria-invalid": emailError ? "true" : "false",
    "aria-describedby": "dz-email-error",
    oninput: (e) => { state.contact.email = e.target.value; syncCreate(); },
  });
  const phoneInput = h("input", {
    id: "dz-phone",
    class: "dz-input dz-phone-input",
    type: "tel",
    inputmode: "numeric",
    autocomplete: "tel-national",
    value: state.contact.phone,
    "aria-label": "Teléfono de diez dígitos nacionales",
    "aria-invalid": phoneError ? "true" : "false",
    "aria-describedby": "dz-phone-error",
    // Sin maxlength ni recorte: se conserva el valor normalizado completo para poder
    // rechazar 9 u 11 dígitos aun pegados. +52 inicial se descuenta al normalizar.
    oninput: (e) => { state.contact.phone = phoneDigits(e.target.value); syncCreate(); },
  });
  return h("div", { class: "dz-contact" },
    h("p", { class: "dz-sug-title" }, "Para crear tu cuenta"),
    h("label", { class: "dz-field" }, h("span", {}, "Correo electrónico"), emailInput,
      h("span", { class: "dz-field-error", id: "dz-email-error", role: "alert", "aria-live": "polite" }, emailError)),
    h("label", { class: "dz-field" }, h("span", {}, "Teléfono"),
      h("div", { class: "dz-phone-row" }, h("span", { class: "dz-phone-prefix" }, "México +52"), phoneInput),
      h("span", { class: "dz-field-error", id: "dz-phone-error", role: "alert", "aria-live": "polite" }, phoneError)),
    h("p", { class: "dz-plan-help" }, state.config?.browser_demo ? "Usa datos ficticios. En esta demo solo se valida el formato." : CONTACT_HELP),
    state.contactError ? h("p", { class: "dz-plan-error", id: "dz-contact-error" }, state.contactError) : null,
  );
}

function syncCreate() {
  const b = document.getElementById("dz-create");
  if (!b) return;
  const ready = contactReady();
  b.disabled = state.creating || !ready;
  // Errores junto al campo, sin re-render: se actualizan texto y aria en vivo.
  for (const field of ["email", "phone"]) {
    const input = document.getElementById(`dz-${field}`);
    const help = document.getElementById(`dz-${field}-error`);
    const message = contactFieldError(field);
    if (input) input.setAttribute("aria-invalid", message ? "true" : "false");
    if (help) help.textContent = message;
  }
  if (ready) {
    state.contactError = "";
    const err = document.getElementById("dz-contact-error");
    if (err) err.textContent = "";
  }
}

// ---------- Tienda creada: vista con publicación explícita y acceso de dueño ----------

function renderCreated() {
  const c = state.created;
  const frame = h("iframe", { title: "Vista previa de tu tienda", srcdoc: codiaPreviewHtml(c.draft) });
  const viewUrl = c.publishedUrl || null;
  const actions = h("div", { class: "dz-created-actions" },
    viewUrl
      ? h("a", { class: "btn primary big", href: viewUrl, target: "_blank", rel: "noopener" }, "Ver mi tienda")
      : h("button", {
          class: "btn primary big",
          id: "dz-publish",
          type: "button",
          disabled: c.publishing || !c.account?.token,
          onclick: publishStore,
        }, c.publishing ? "Publicando…" : PUBLISH_CTA),
    h("a", { class: "btn ghost", href: editUrl(c.siteId) }, EDIT_CTA),
  );
  const box = h("section", { class: "dz-created" },
    h("div", { class: "dz-core-row" }, coreEl()),
    h("h2", {}, CREATED_TEXT),
    h("p", { class: "dz-qhelp" }, state.config?.browser_demo
      ? "En esta demo, tu tienda y su enlace solo funcionan en este navegador."
      : c.published ? "Tu tienda está publicada." : "Tu página quedó guardada en borrador. Ábrela, publícala o edítala cuando quieras."),
    actions,
    c.publishedUrl ? h("p", { class: "dz-created-url" }, h("a", { href: c.publishedUrl, target: "_blank", rel: "noopener" }, c.publishedUrl)) : null,
    h("p", { class: "dz-plan-note" }, c.published
      ? "Los cambios que hagas después se guardan como borrador antes de publicarse."
      : "Puedes publicar sin fotos, sin catálogo y sin cobro configurado."),
    c.error ? h("p", { class: "dz-plan-error" }, c.error) : null,
    h("div", { class: "dz-created-preview" },
      h("div", { class: "dz-phone" }, frame),
      h("p", { class: "mini" }, "Así se ve en el celular. El catálogo empieza vacío: lo llenas en el editor."),
    ),
  );
  $("#dz-app").replaceChildren(box);
}

function render() {
  renderChrome();
  if (state.screen === "q") renderQuestion();
  else if (state.screen === "breath") renderBreath();
  else if (state.screen === "building") renderBuilding();
  else if (state.screen === "proposal") renderProposal();
  else if (state.screen === "created") renderCreated();
}

// ---------- Arranque ----------

window.addEventListener("pagehide", () => {
  stopPrompt();
  cancelBreath();
});

async function boot() {
  try { state.config = await api("GET", "/v1/config", undefined, null); } catch {}
  const restored = loadProgress();
  if (!restored) {
    // Entrada directa: la primera pregunta de CoDIA, sin pantalla previa.
    state.screen = "q";
    state.qIndex = 0;
  }
  if (state.screen === "q") askCurrent();
  else render();
}

boot();
