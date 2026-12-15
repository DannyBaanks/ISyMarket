// ISyMarket — voz de CoDIA + visual del núcleo de píxeles.
//
// Dos proveedores de voz, sin servicios externos y sin alta:
//  1. Pistas locales (src/web/voz/*.wav) para las preguntas fijas y la pausa,
//     generadas con las voces locales de Windows (ver docs/LOG). Se reproducen con
//     Web Audio, así que el núcleo de píxeles recibe la señal REAL (AnalyserNode).
//  2. Síntesis del navegador (speechSynthesis, es-MX) para textos dinámicos
//     (ecos, confirmaciones) y como respaldo. El navegador no entrega el audio
//     sintetizado a Web Audio: el núcleo sigue el RITMO de los eventos de palabra
//     (start/boundary/end). Alcance reportado en la demo.
//
// Voces preferidas (configurables en localStorage «ism.codia.voice»): Dalia y
// Ximena (es-MX, naturales cuando el navegador las expone — Edge), Sabina/Paulina
// (locales de Windows) y cualquier es-MX/es como respaldo. El estilo «cheerful» de
// Dalia es propio de Azure Speech con llave: fuera de alcance sin alta; la cadencia
// amable se logra con puntuación y pausas del texto.
//
// Invariantes: texto siempre por textContent/value, nunca innerHTML. El micrófono
// nunca se usa para medir la voz de CoDIA.

const REC = typeof window !== "undefined"
  ? (typeof window.SpeechRecognition === "function" ? window.SpeechRecognition
    : typeof window.webkitSpeechRecognition === "function" ? window.webkitSpeechRecognition
    : null)
  : null;

export function voiceSupported() {
  return !!REC;
}

const VOICE_PREFS = [
  "dalia", "ximena", "sabina", "paulina", "sabina", "mónica", "monica", "elvira",
];

function speechVoices() {
  try {
    return typeof window !== "undefined" && "speechSynthesis" in window ? window.speechSynthesis.getVoices() || [] : [];
  } catch {
    return [];
  }
}

function scoreVoice(v) {
  const name = String(v.name || "").toLowerCase();
  const lang = String(v.lang || "").toLowerCase();
  let score = 0;
  if (lang.startsWith("es-mx") || lang === "es_mx") score += 100;
  else if (lang.startsWith("es")) score += 40;
  if (VOICE_PREFS.some((p) => name.includes(p))) score += 50;
  if (name.includes("natural") || name.includes("online")) score += 10;
  if (name.includes("female") || name.includes("mujer")) score += 5;
  return score;
}

/** La voz es-MX femenina cálida disponible, o null. Respeta la elección guardada. */
export function pickCodiaVoice() {
  const cfg = codiaVoiceConfig();
  const voices = speechVoices().filter((v) => /es/i.test(String(v.lang || "")));
  if (!voices.length) return null;
  if (cfg.voiceName) {
    const chosen = voices.find((v) => v.name === cfg.voiceName);
    if (chosen) return chosen;
  }
  return voices.slice().sort((a, b) => scoreVoice(b) - scoreVoice(a))[0] || null;
}

export function listCodiaVoices() {
  return speechVoices()
    .filter((v) => /es/i.test(String(v.lang || "")))
    .map((v) => ({ name: v.name, lang: v.lang }));
}

const CONFIG_KEY = "ism.codia.voice";

export function codiaVoiceConfig() {
  try {
    const raw = JSON.parse(localStorage.getItem(CONFIG_KEY) || "{}");
    return {
      provider: raw.provider === "wav" || raw.provider === "speech" ? raw.provider : "auto",
      voiceName: typeof raw.voiceName === "string" ? raw.voiceName : "",
    };
  } catch {
    return { provider: "auto", voiceName: "" };
  }
}

export function setCodiaVoiceConfig(patch) {
  try {
    localStorage.setItem(CONFIG_KEY, JSON.stringify({ ...codiaVoiceConfig(), ...patch }));
  } catch {}
}

// ---------- Pistas locales (preguntas fijas y pausa) ----------

const trackCache = new Map(); // id -> true | false

/** ¿Existe la pista local de este turno? (HEAD una sola vez, luego caché) */
export async function codiaTrack(id) {
  const url = new URL(`./voz/${id}.wav`, import.meta.url).href;
  if (trackCache.has(id)) return trackCache.get(id) ? url : null;
  try {
    const res = await fetch(url, { method: "HEAD" });
    const ok = res.ok;
    trackCache.set(id, ok);
    return ok ? url : null;
  } catch {
    trackCache.set(id, false);
    return null;
  }
}

// ---------- AudioContext compartido (se crea con un gesto del usuario) ----------

let audioCtx = null;
function ctx() {
  if (!audioCtx) {
    const AC = typeof window !== "undefined" ? window.AudioContext || window.webkitAudioContext : null;
    if (!AC) return null;
    audioCtx = new AC();
  }
  return audioCtx;
}

/** Intenta reanudar el contexto (requiere gesto). Devuelve true si está activo. */
export async function unlockAudio() {
  const c = ctx();
  if (!c) return false;
  if (c.state === "suspended") {
    // Autoplay can leave resume() pending until a gesture. CoDIA still needs to
    // show the answer field when the browser blocks playback.
    let timeout;
    const waitMs = navigator.userActivation?.hasBeenActive === false ? 500 : 2500;
    try {
      await Promise.race([c.resume(), new Promise((resolve) => { timeout = setTimeout(resolve, waitMs); })]);
    } catch {} finally {
      clearTimeout(timeout);
    }
  }
  return c.state === "running";
}

export function audioReady() {
  return audioCtx ? audioCtx.state === "running" : false;
}

// ---------- Hablar ----------

/**
 * CoDIA dice `text`.
 *  - Con pista local (`track`): Web Audio + AnalyserNode -> onLevel con la señal real.
 *  - Sin pista: speechSynthesis -> onLevel con el ritmo de eventos de palabra.
 * onState("speaking"|"rest") marca los estados del núcleo. resolve al terminar.
 * stop() cancela de inmediato (salir de la pantalla, Atrás, «Empezar de nuevo»).
 */
export function codiaSay(text, { track = null, voice = null, onLevel = () => {}, onState = () => {} } = {}) {
  if (track) {
    return sayWithWav(text, track, { onLevel, onState });
  }
  return sayWithSpeech(text, { voice, onLevel, onState });
}

function sayWithWav(text, url, { onLevel, onState }) {
  return new Promise((resolve) => {
    const c = ctx();
    if (!c) { onState("rest"); resolve(false); return; }
    let finished = false;
    let src = null;
    let raf = 0;
    const finish = (played) => {
      if (finished) return;
      finished = true;
      cancelAnimationFrame(raf);
      try { if (src) src.stop(); } catch {}
      onLevel(0);
      onState("rest");
      resolve(played);
    };
    currentStop = finish;
    (async () => {
      try {
        if (!(await unlockAudio())) { finish(false); return; }
        if (finished) return;
        const res = await fetch(url);
        if (!res.ok) { finish(false); return; }
        const buf = await c.decodeAudioData(await res.arrayBuffer());
        if (finished) return;
        src = c.createBufferSource();
        src.buffer = buf;
        const analyser = c.createAnalyser();
        analyser.fftSize = 256;
        src.connect(analyser);
        analyser.connect(c.destination);
        const data = new Uint8Array(analyser.frequencyBinCount);
        const tick = () => {
          if (finished) return;
          analyser.getByteFrequencyData(data);
          let sum = 0;
          for (let i = 0; i < data.length; i++) sum += data[i];
          onLevel(Math.min(1, (sum / data.length) / 96)); // señal real normalizada
          raf = requestAnimationFrame(tick);
        };
        src.onended = () => finish(true);
        src.start();
        onState("speaking");
        tick();
      } catch {
        finish(false);
      }
    })();
  });
}

function sayWithSpeech(text, { voice, onLevel, onState }) {
  return new Promise((resolve) => {
    if (typeof window === "undefined" || !("speechSynthesis" in window)) { onState("rest"); resolve(false); return; }
    let finished = false;
    let raf = 0;
    let level = 0;
    let lastWordAt = 0;
    let timeout;
    const finish = (played) => {
      if (finished) return;
      finished = true;
      cancelAnimationFrame(raf);
      clearTimeout(timeout);
      try { window.speechSynthesis.cancel(); } catch {}
      onLevel(0);
      onState("rest");
      resolve(played);
    };
    const decay = () => {
      if (finished) return;
      // El navegador no entrega el audio sintetizado: la amplitud sigue el ritmo de
      // palabras (impulso en cada boundary, decaimiento suave hasta el siguiente).
      const since = performance.now() - lastWordAt;
      const target = since < 90 ? 0.9 : Math.max(0.12, 0.9 - since / 450);
      level += (target - level) * 0.16;
      onLevel(Math.min(1, level));
      raf = requestAnimationFrame(decay);
    };
    const u = new SpeechSynthesisUtterance(text);
    u.lang = "es-MX";
    const v = voice || pickCodiaVoice();
    if (v) u.voice = v;
    u.rate = 1.0;
    u.pitch = 1.05;
    u.onstart = () => {
      clearTimeout(timeout);
      timeout = setTimeout(() => finish(false), Math.max(7000, text.length * 170));
      onState("speaking");
      lastWordAt = performance.now();
      decay();
    };
    u.onboundary = () => { lastWordAt = performance.now(); };
    u.onend = () => finish(true);
    u.onerror = () => finish(false);
    timeout = setTimeout(() => finish(false), 1500);
    try { window.speechSynthesis.cancel(); window.speechSynthesis.speak(u); } catch { finish(false); }
    currentStop = () => finish(false);
  });
}

let currentStop = null;
/** Cancela lo que CoDIA esté diciendo (salir de pantalla, Atrás, reinicio). */
export function codiaStop() {
  if (currentStop) { const s = currentStop; currentStop = null; s(); }
  if (typeof window !== "undefined" && "speechSynthesis" in window) {
    try { window.speechSynthesis.cancel(); } catch {}
  }
}

// ---------- Núcleo de píxeles: reposo distinto a hablando ----------

/**
 * Núcleo oscuro rodeado de píxeles claros que aparecen, crecen o se atenúan
 * siguiendo la voz de CoDIA. En reposo respira apenas; al hablar la energía
 * sigue la señal (o el ritmo) de la voz. Respeta prefers-reduced-motion:
 * sin animación continua, el estado se marca con brillo estático.
 */
export function codiaVisual({ size = 230 } = {}) {
  const el = document.createElement("canvas");
  el.className = "codia-core";
  el.width = size * 2; // nitidez en pantallas retina
  el.height = size * 2;
  el.style.width = `${size}px`;
  el.style.height = `${size}px`;
  el.setAttribute("role", "img");
  el.setAttribute("aria-label", "Voz de CoDIA");

  const g = el.getContext("2d");
  const W = size * 2;
  const cx = W / 2;
  const cy = W / 2;
  const coreR = size * 0.30;
  const ringR = size * 0.46;
  const N = 110;
  const pixels = [];
  let seed = 7;
  const rnd = () => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  };
  for (let i = 0; i < N; i++) {
    const angle = (i / N) * Math.PI * 2 + rnd() * 0.5;
    const dist = ringR * (0.82 + rnd() * 0.55);
    pixels.push({
      angle,
      dist,
      phase: rnd() * Math.PI * 2,
      speed: 0.6 + rnd() * 1.4,
      size: 2.4 + rnd() * 4.2,
      tone: rnd(),
    });
  }

  let state = "rest";
  let level = 0;
  let smooth = 0;
  let raf = 0;
  let running = false;
  const reduced = typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;

  function draw(t) {
    g.clearRect(0, 0, W, W);
    // Núcleo oscuro
    const grd = g.createRadialGradient(cx, cy, coreR * 0.2, cx, cy, coreR * 1.25);
    grd.addColorStop(0, "#0b120f");
    grd.addColorStop(0.82, "#0b120f");
    grd.addColorStop(1, "rgba(11, 18, 15, 0)");
    g.fillStyle = grd;
    g.beginPath();
    g.arc(cx, cy, coreR * 1.25, 0, Math.PI * 2);
    g.fill();
    // Halo del núcleo cuando habla
    if (smooth > 0.05) {
      g.strokeStyle = `rgba(71, 229, 154, ${0.12 + smooth * 0.5})`;
      g.lineWidth = 2.4;
      g.beginPath();
      g.arc(cx, cy, coreR * (1.18 + smooth * 0.12), 0, Math.PI * 2);
      g.stroke();
    }
    // Píxeles claros alrededor
    for (const p of pixels) {
      const breathe = 0.5 + 0.5 * Math.sin(p.phase + (t / 1000) * p.speed);
      // En reposo: brillo tenue y lento. Al hablar: la señal manda.
      const energy = state === "speaking"
        ? Math.min(1, smooth * 1.25 * (0.35 + 0.65 * breathe))
        : breathe * 0.16;
      const a = Math.max(0, Math.min(1, energy)) * (p.tone > 0.75 ? 0.95 : 0.65);
      if (a <= 0.02) continue;
      const r = p.size * (0.6 + energy * 0.9);
      const x = cx + Math.cos(p.angle) * p.dist * (0.94 + energy * 0.14);
      const y = cy + Math.sin(p.angle) * p.dist * (0.94 + energy * 0.14);
      g.fillStyle = p.tone > 0.55 ? `rgba(246, 242, 234, ${a})` : `rgba(71, 229, 154, ${a})`;
      g.beginPath();
      g.arc(x, y, r, 0, Math.PI * 2);
      g.fill();
    }
  }

  function loop(t) {
    smooth += (level - smooth) * 0.2;
    draw(t);
    raf = requestAnimationFrame(loop);
  }

  function start() {
    if (running || reduced) return;
    running = true;
    raf = requestAnimationFrame(loop);
  }
  function stopAnim() {
    if (!running) return;
    running = false;
    cancelAnimationFrame(raf);
  }

  draw(0);
  if (reduced) {
    // Movimiento reducido: un cuadro estático; el estado se marca con opacidad.
    el.dataset.state = "rest";
  } else {
    start();
  }

  return {
    el,
    setLevel(v) { level = Math.max(0, Math.min(1, Number(v) || 0)); },
    setState(next) {
      state = next === "speaking" ? "speaking" : "rest";
      el.dataset.state = state;
      if (reduced) draw(0);
    },
    stop() { stopAnim(); },
  };
}

// ---------- Captura por voz (mantener la API existente) ----------

/**
 * Onda simple (usada por el Modo Fácil): barras que laten mientras alguien habla.
 * En el recorrido de CoDIA se usa el núcleo de píxeles ({@link codiaVisual}).
 */
export function voiceWave({ bars = 9 } = {}) {
  const el = document.createElement("div");
  el.className = "dz-wave";
  el.setAttribute("aria-hidden", "true");
  for (let i = 0; i < bars; i++) {
    const b = document.createElement("i");
    b.style.setProperty("--i", String(i));
    el.append(b);
  }
  return {
    el,
    setLive(on) { el.classList.toggle("live", !!on); },
    stop() {},
  };
}

/**
 * Botón «Hablar» que dicta a un input/textarea y dispara "input" al terminar.
 * Devuelve null si el navegador no soporta reconocimiento de voz.
 * El reconocimiento sólo arranca con un toque explícito (permiso) y nunca
 * mientras CoDIA esté hablando: quien escucha es la persona, no el micrófono.
 */
export function voiceButton(target, { lang = "es-MX", append = false, wave, disabledReason = "", live = null } = {}) {
  if (!REC || !target) return null;
  let rec = null;
  const btn = document.createElement("button");
  btn.type = "button";
  btn.className = "im-voice";
  const setLabel = (listening) => {
    btn.classList.toggle("on", listening);
    btn.setAttribute("aria-pressed", listening ? "true" : "false");
    btn.textContent = listening ? "Detener" : "Hablar";
    btn.setAttribute("aria-label", listening ? "Detener dictado" : "Hablar para dictar la respuesta");
  };
  setLabel(false);
  if (disabledReason) {
    btn.disabled = true;
    btn.title = disabledReason;
  }
  btn.addEventListener("click", () => {
    if (rec) {
      try { rec.stop(); } catch { btn.cancel(); }
      return;
    }
    rec = new REC();
    rec.lang = lang;
    const current = rec;
    const initial = String(target.value || "").trim();
    rec.interimResults = !!live;
    rec.maxAlternatives = 1;
    rec.continuous = false;
    rec.onresult = (e) => {
      if (current !== rec) return;
      const results = Array.from(e.results ?? []);
      const said = results.map((r) => r[0])
        .map((alt) => String(alt?.transcript ?? "").trim())
        .filter(Boolean)
        .join(" ");
      if (!said) return;
      target.value = append ? `${initial} ${said}`.trim() : said;
      target.dispatchEvent(new Event("input", { bubbles: true }));
      live?.result?.(said, results.every((r) => r.isFinal));
    };
    const end = (error) => {
      if (current !== rec) return;
      rec = null;
      setLabel(false);
      wave?.setLive(false);
      live?.end?.(error);
    };
    rec.onend = () => end();
    rec.onerror = (event) => end(event.error || "network");
    setLabel(true);
    wave?.setLive(true);
    try { live?.start?.(); rec.start(); } catch { end("unavailable"); }
  });
  btn.cancel = () => {
    const current = rec;
    rec = null;
    setLabel(false);
    wave?.setLive(false);
    try { current?.abort(); } catch {}
  };
  // El elemento viaja con un ayuda para habilitarlo tras el turno de voz de CoDIA
  // (compatibilidad: quien lo usaba como botón plano sigue funcionando).
  btn.setEnabled = (on) => {
    btn.disabled = !on;
    if (on) btn.removeAttribute("title");
    else if (disabledReason) btn.title = disabledReason;
  };
  return btn;
}
