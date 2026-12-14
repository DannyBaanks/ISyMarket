// ISyMarket — voz Dalia para los textos dinámicos de CoDIA (fase 1 de #27).
//
// El recorrido hablado («¿qué vendes?» → eco «¿es correcto?») reproducía las
// preguntas fijas desde pistas locales (src/web/voz/*.wav, generadas con
// es-MX-DaliaNeural) pero el eco y los seguimientos caían a speechSynthesis,
// que en la mayoría de las máquinas no tiene Dalia y suena con OTRA voz.
//
// Este módulo sintetiza esos textos dinámicos con la MISMA voz (es-MX-DaliaNeural,
// rate +0%, pitch +0Hz, volume +0% — idéntico a work/voz-qa/generar_pistas.py,
// la única fuente de verdad del sonido de CoDIA) y los cachea por texto:
//   - off (default): el endpoint responde 503 y el navegador habla como hasta
//     ahora. Apagado por defecto para no cambiar el comportamiento de nadie.
//   - fixture: WAV silente determinista para pruebas automatizadas (sin red).
//   - edge: genera MP3 con es-MX-DaliaNeural vía edge-tts en un proceso Python
//     PERMANENTE — una sola importación de edge_tts para todos los ecos, en
//     vez de arrancar python de cero (~2-4 s) por cada texto. El texto viaja
//     por stdin con longitud prefijada (4 bytes LE), jamás en un argumento o
//     comando, y cada síntesis se guarda en disco por sha256: los aciertos no
//     vuelven a tocar la red. El texto del eco es la respuesta de la PROPIA
//     persona al
//     recorrido; con edge viaja al servicio read-aloud gratuito de Microsoft,
//     igual que los textos públicos fijos viajaron al generar las pistas.
//     Actívalo explícito con ISYMARKET_TTS=edge cuando la persona acepte.

import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { tmpdir } from "node:os";
import { join } from "node:path";

export type CodiaTtsMode = "off" | "fixture" | "edge";
export interface CodiaTtsConfig {
  mode: CodiaTtsMode;
  /** Ejecutable de Python con edge-tts instalado (default: "python"). */
  python?: string;
  /** Carpeta de caché de los MP3 (default: tmpdir()/isymarket-codia-tts). */
  cacheDir?: string;
}

export const MAX_TTS_CHARS = 280;
/** Configuración neutral para cuando AppOptions.tts no llega. */
export const TTS_OFF: CodiaTtsConfig = { mode: "off" };

export function ttsConfigFromEnv(env: Record<string, string | undefined> = process.env): CodiaTtsConfig | undefined {
  const mode = (env.ISYMARKET_TTS ?? "off") as CodiaTtsMode;
  if (!["off", "fixture", "edge"].includes(mode)) throw new Error("ISYMARKET_TTS must be off, fixture or edge");
  if (mode === "off") return undefined;
  return { mode, python: env.ISYMARKET_TTS_PYTHON, cacheDir: env.ISYMARKET_TTS_CACHE };
}

// --- fixture: WAV PCM 16-bit mono 24 kHz con 0.25 s de silencio ---------------

/** Un WAV válido, silente y determinista: el «sonido» de prueba contractual. */
export function fixtureWav(): Uint8Array<ArrayBuffer> {
  const sampleRate = 24_000;
  const frames = 6_000; // 0.25 s
  const dataBytes = frames * 2;
  const buf = new Uint8Array(44 + dataBytes);
  const dv = new DataView(buf.buffer);
  const ascii = (off: number, s: string) => { for (let i = 0; i < s.length; i++) dv.setUint8(off + i, s.charCodeAt(i)); };
  ascii(0, "RIFF");
  dv.setUint32(4, 36 + dataBytes, true);
  ascii(8, "WAVE");
  ascii(12, "fmt ");
  dv.setUint32(16, 16, true); // PCM
  dv.setUint16(20, 1, true);
  dv.setUint16(22, 1, true); // mono
  dv.setUint32(24, sampleRate, true);
  dv.setUint32(28, sampleRate * 2, true);
  dv.setUint16(32, 2, true);
  dv.setUint16(34, 16, true);
  ascii(36, "data");
  dv.setUint32(40, dataBytes, true);
  return buf; // el silencio ya son ceros
}

// --- edge: es-MX-DaliaNeural vía edge-tts ------------------------------------
// Worker Python PERMANENTE: una sola importación de edge_tts para todos los
// ecos, en vez de arrancar python de cero (~2-4 s) por cada texto. Protocolo
// binario por mensaje, con argumentos del proceso FIJOS; el texto viaja por
// stdin con longitud prefijada y jamás se interpola en un comando (regla del
// worker, aplicada aquí):
//   petición  = 4 bytes LE (longitud) + texto UTF-8
//   respuesta = 4 bytes LE (longitud) + MP3
// EOF en stdin termina al worker con limpieza; si muere o se cuelga, la
// siguiente petición lo revive.

const WORKER_PY = [
  "import sys, struct, io, asyncio",
  "import edge_tts",
  "",
  "async def synth(text):",
  "    com = edge_tts.Communicate(text, 'es-MX-DaliaNeural', rate='+0%', pitch='+0Hz', volume='+0%')",
  "    out = io.BytesIO()",
  "    async for chunk in com.stream():",
  "        if chunk['type'] == 'audio': out.write(chunk['data'])",
  "    return out.getvalue()",
  "",
  "async def main():",
  "    while True:",
  "        head = sys.stdin.buffer.read(4)",
  "        if not head or len(head) < 4: return",
  "        (n,) = struct.unpack('<I', head)",
  "        raw = sys.stdin.buffer.read(n)",
  "        if len(raw) < n: return",
  "        data = await synth(raw.decode('utf-8'))",
  "        if not data: sys.exit(1)",
  "        sys.stdout.buffer.write(struct.pack('<I', len(data)))",
  "        sys.stdout.buffer.write(data)",
  "        sys.stdout.buffer.flush()",
  "",
  "asyncio.run(main())",
].join("\n");

const DEFAULT_CACHE_DIR = join(tmpdir(), "isymarket-codia-tts");
/** Tope por síntesis: un viaje atascado a la red de Edge no cuelga el eco entero. */
const WORKER_TIMEOUT_MS = 20_000;

// Una síntesis a la vez: el worker es serie por construcción y dos turns
// simultáneos no ganarían nada (además compartirían el mismo stdin).
let chain: Promise<unknown> = Promise.resolve();
function queue<T>(fn: () => Promise<T>): Promise<T> {
  const p = chain.then(fn, fn);
  chain = p.catch(() => {});
  return p;
}

// --- worker persistente --------------------------------------------------------

type Bytes = Uint8Array<ArrayBuffer>;

interface TtsWorker {
  proc: Bun.Subprocess<"pipe", "pipe", "inherit">;
  read: (n: number) => Promise<Bytes | null>;
}
let worker: TtsWorker | null = null;

function cat(a: Bytes, b: Bytes): Bytes {
  const c: Bytes = new Uint8Array(a.length + b.length);
  c.set(a);
  c.set(b, a.length);
  return c;
}

function spawnWorker(cfg: CodiaTtsConfig): TtsWorker | null {
  let proc: Bun.Subprocess<"pipe", "pipe", "inherit">;
  try {
    proc = Bun.spawn<"pipe", "pipe", "inherit">([cfg.python ?? "python", "-c", WORKER_PY], { stdin: "pipe", stdout: "pipe", stderr: "inherit" });
  } catch {
    return null; // python ausente: 503 y el navegador habla esa vez
  }
  const reader = new Response(proc.stdout).body!.getReader();
  let pending: Bytes = new Uint8Array(0);
  const read = async (n: number): Promise<Bytes | null> => {
    while (pending.length < n) {
      const { done, value } = await reader.read();
      if (done || !value || !value.length) return null; // el worker murió a media respuesta
      const chunk = value as Bytes;
      pending = pending.length ? cat(pending, chunk) : chunk;
    }
    const out = pending.slice(0, n); // copia; subarray seguiría compartiendo el buffer
    pending = pending.subarray(n);
    return out;
  };
  const forget = () => {
    if (worker?.proc === proc) worker = null;
  };
  proc.exited.then(forget, forget);
  return { proc, read };
}

function dropWorker(w: TtsWorker): void {
  if (worker?.proc === w.proc) worker = null;
  try { w.proc.kill(); } catch {} // protocolo desincronizado: mejor revivirlo limpio
}

const sleepNull = (ms: number) => new Promise<null>((resolve) => setTimeout(() => resolve(null), ms));

/** Una síntesis en el worker vivo; null => 503 y el navegador habla esa vez. */
async function synthOnce(cfg: CodiaTtsConfig, text: string): Promise<Bytes | null> {
  if (!worker) worker = spawnWorker(cfg);
  const w = worker;
  if (!w) return null;
  const payload = Buffer.from(text, "utf-8");
  const head = Buffer.alloc(4);
  head.writeUInt32LE(payload.length, 0);
  try {
    w.proc.stdin.write(head);
    w.proc.stdin.write(payload);
    const timed = async (): Promise<Bytes | null> => {
      const size = await w.read(4);
      if (!size) return null;
      const len = Buffer.from(size).readUInt32LE(0);
      const audio = await w.read(len);
      return audio && audio.length === len ? audio : null;
    };
    const bytes = await Promise.race([timed(), sleepNull(WORKER_TIMEOUT_MS)]);
    if (!bytes || !bytes.length) {
      dropWorker(w);
      return null;
    }
    return bytes;
  } catch {
    dropWorker(w);
    return null;
  }
}

/** Arranca el worker de antemano (modo edge): el primer eco no espera a Python. */
export function prewarmTts(cfg: CodiaTtsConfig | undefined): void {
  if (cfg?.mode === "edge" && !worker) worker = spawnWorker(cfg);
}

async function synthEdge(cfg: CodiaTtsConfig, text: string): Promise<CodiaAudio | null> {
  const key = createHash("sha256").update(`dalia-v1\n${text}`).digest("hex");
  const dir = cfg.cacheDir ?? DEFAULT_CACHE_DIR;
  const file = join(dir, `${key}.mp3`);
  const cachedHit = (): CodiaAudio | null => {
    try {
      return { bytes: new Uint8Array(readFileSync(file)), contentType: "audio/mpeg", cache: "hit" };
    } catch {
      return null;
    }
  };
  // Acierto de disco fuera de la cola: re-escuchar un eco no espera detrás
  // de una síntesis en curso.
  const hit = cachedHit();
  if (hit) return hit;
  return queue(async () => {
    const again = cachedHit(); // otra petición igual pudo sintetizarlo mientras esperábamos
    if (again) return again;
    const bytes = await synthOnce(cfg, text);
    if (!bytes) return null;
    try {
      mkdirSync(dir, { recursive: true });
      writeFileSync(file, bytes);
    } catch {} // caché perdida no es error: el audio ya se entrega
    return { bytes, contentType: "audio/mpeg", cache: "miss" };
  });
}

export interface CodiaAudio {
  bytes: Uint8Array<ArrayBuffer>;
  contentType: string;
  cache: "hit" | "miss" | "none";
}

/** Sintetiza `text` con la voz Dalia. null = no disponible (503 + fallback del navegador). */
export async function codiaSynthesize(cfg: CodiaTtsConfig | undefined, text: string): Promise<CodiaAudio | null> {
  const mode = cfg?.mode ?? "off";
  if (mode === "off") return null;
  if (mode === "fixture") return { bytes: fixtureWav(), contentType: "audio/wav", cache: "none" };
  return synthEdge(cfg!, text);
}

// --- límite por IP: el endpoint es anónimo y dispara un proceso externo --------

const RATE_WINDOW_MS = 60_000;
const RATE_MAX = 30;
const perIp = new Map<string, number[]>();

/** 30 peticiones por minuto y por IP: sobra para el recorrido y frena abusos. */
export function ttsAllow(ip: string): boolean {
  const now = Date.now();
  const kept = (perIp.get(ip) ?? []).filter((t) => now - t < RATE_WINDOW_MS);
  if (kept.length >= RATE_MAX) {
    perIp.set(ip, kept);
    return false;
  }
  kept.push(now);
  perIp.set(ip, kept);
  if (perIp.size > 500) for (const [k, v] of perIp) if (!v.some((t) => now - t < RATE_WINDOW_MS)) perIp.delete(k);
  return true;
}
