/**
 * Exporta los textos para regenerar las pistas locales (src/web/voz/*.wav).
 * Voz actual: es-MX-DaliaNeural («Dalia», femenina mexicana, natural), sin costo
 * con edge-tts; regeneración lista en ../voz-qa/generar_pistas.py (fuera del repo).
 * Historial: Piper es_MX-ald-medium (retirada por sonar robótico), https://huggingface.co/rhasspy/piper-voices/tree/main/es/es_MX/ald/medium
 * Uso: bun run scripts/dump_codia_tracks.ts  (escribe JSON en stdout o en un archivo)
 */
import { BREATH_LINES, CREATED_TEXT, WIZARD_QUESTIONS, questionSpeech } from "../src/web/descubre_logic.js";

const tracks: Record<string, string> = {};
for (const q of WIZARD_QUESTIONS) tracks[`q-${q.id}`] = questionSpeech(q).replace(/\bCoDi\b/g, "Códi");
tracks["breath"] = BREATH_LINES.join(". ") + ".";
tracks["created"] = CREATED_TEXT;
tracks["opt-codi"] = "Códi";
tracks["confirm-help"] = "Puedes decir sí, estoy de acuerdo, o no, quiero corregirlo.";
tracks["correction"] = "Va, dímelo de nuevo.";
console.log(JSON.stringify(tracks, null, 2));
