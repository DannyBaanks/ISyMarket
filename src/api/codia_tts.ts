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
//   - edge: genera MP3 con edge-tts (python, ya presente) vía stdin — el texto
//     nunca forma parte de un comando — y lo guarda en disco (una síntesis por
//     texto). El texto del eco es la respuesta de la PROPIA persona al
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
// Proceso con argumentos FIJOS; el texto entra únicamente por stdin. El texto
// del usuario jamás se interpola en un comando (regla del worker, aplicada aquí).

const EDGE_PY = [
  "import asyncio, sys, io",
  "import edge_tts",
  "async def main():",
  "    text = sys.stdin.buffer.read().decode('utf-8')",
  "    if not text: sys.exit(1)",
  "    com = edge_tts.Communicate(text, 'es-MX-DaliaNeural', rate='+0%', pitch='+0Hz', volume='+0%')",
  "    out = io.BytesIO()",
  "    async for chunk in com.stream():",
  "        if chunk['type'] == 'audio': out.write(chunk['data'])",
  "    data = out.getvalue()",
  "    if not data: sys.exit(1)",
  "    sys.stdout.buffer.write(data)",
  "asyncio.run(main())",
].join("\n");

const DEFAULT_CACHE_DIR = join(tmpdir(), "isymarket-codia-tts");

// Una síntesis a la vez: edge-tts tarda 1-3 s; sin esto, el eco de dos turns
// seguidos dispararía python en paralelo sin ganancia alguna.
let chain: Promise<unknown> = Promise.resolve();
function queue<T>(fn: () => Promise<T>): Promise<T> {
  const p = chain.then(fn, fn);
  chain = p.catch(() => {});
  return p;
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
  const hit = cachedHit();
  if (hit) return hit;
  return queue(async () => {
    const again = cachedHit(); // otra petición igual pudo sintetizarlo mientras esperábamos
    if (again) return again;
    let out: ArrayBuffer;
    try {
      const proc = Bun.spawn([cfg.python ?? "python", "-c", EDGE_PY], { stdin: "pipe", stdout: "pipe", stderr: "pipe" });
      proc.stdin.write(text);
      await proc.stdin.end();
      out = await new Response(proc.stdout).arrayBuffer();
      const code = await proc.exited;
      if (code !== 0 || !out.byteLength) return null;
    } catch {
      return null;
    }
    try {
      mkdirSync(dir, { recursive: true });
      writeFileSync(file, Buffer.from(out));
    } catch {} // caché perdida no es error: el audio ya se entrega
    return { bytes: new Uint8Array(out), contentType: "audio/mpeg", cache: "miss" };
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
