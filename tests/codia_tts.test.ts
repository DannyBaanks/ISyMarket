import { expect, test } from "bun:test";
import { harness } from "./helpers";
import { codiaSynthesize, fixtureWav, MAX_TTS_CHARS, TTS_OFF, ttsAllow } from "../src/api/codia_tts";

/*
 * Fase 1 de #27 — endpoint de voz Dalia para el eco y los seguimientos.
 *
 * Se prueba lo que no necesita red ni Python: el modo off (503 honesto para
 * que el navegador siga hablando como hasta ahora), el fixture determinista,
 * la validación del texto y el límite por IP. El modo edge se verifica en la
 * demo en vivo (ISYMARKET_TTS=edge); meter la red de Microsoft en bun test
 * haría la suite frágil y lenta.
 */

const post = (app: ReturnType<typeof harness>["app"], text: unknown) =>
  app(new Request("http://t/v1/codia/tts", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ text }) }));

test("off: 503 explícito — el navegador sigue con la síntesis de siempre", async () => {
  const h = harness(undefined, {});
  const res = await post(h.app, "Tacos al pastor");
  expect(res.status).toBe(503);
  expect((await res.json()).error.code).toBe("TTS_UNAVAILABLE");
  expect(await codiaSynthesize(undefined, "hola")).toBeNull();
  expect(await codiaSynthesize(TTS_OFF, "hola")).toBeNull();
});

test("fixture: WAV silente válido, estable entre llamadas; nada de red", async () => {
  const h = harness(undefined, { tts: { mode: "fixture" } });
  const text = "Tacos al pastor. ¿Estás de acuerdo con esto?";
  const res = await post(h.app, text);
  expect(res.status).toBe(200);
  expect(res.headers.get("content-type")).toBe("audio/wav");
  const bytes = new Uint8Array(await res.arrayBuffer());
  expect(Array.from(bytes.slice(0, 4))).toEqual([82, 73, 70, 70]); // "RIFF"
  expect(bytes).toEqual(fixtureWav());
  const again = new Uint8Array(await (await post(h.app, text)).arrayBuffer());
  expect(again).toEqual(bytes); // determinista: misma voz-contrato en cada corrida
});

test("validación: el eco corto o enorme no llega a ningún sintetizador", async () => {
  const h = harness(undefined, { tts: { mode: "fixture" } });
  expect((await post(h.app, "")).status).toBe(400);
  expect((await post(h.app, "a")).status).toBe(400);
  const huge = (await post(h.app, "x".repeat(MAX_TTS_CHARS + 1))).status;
  expect(huge).toBe(400);
});

test("límite por IP: 30 por minuto para el mismo visitante, otro IP sigue bien", () => {
  const ip = "10.9.8.7";
  for (let i = 0; i < 30; i++) expect(ttsAllow(ip)).toBe(true);
  expect(ttsAllow(ip)).toBe(false);
  expect(ttsAllow("10.9.8.8")).toBe(true);
});
