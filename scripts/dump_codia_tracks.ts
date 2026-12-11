/**
 * Vuelca los textos exactos que CoDIA dice en las preguntas fijas y en la pausa,
 * para generar las pistas locales (src/web/voz/*.wav) con las voces de Windows.
 * Uso: bun run scripts/dump_codia_tracks.ts  (escribe JSON en stdout o en un archivo)
 */
import { BREATH_LINES, WIZARD_QUESTIONS, questionSpeech } from "../src/web/descubre_logic.js";

const tracks: Record<string, string> = {};
for (const q of WIZARD_QUESTIONS) tracks[`q-${q.id}`] = questionSpeech(q);
tracks["breath"] = BREATH_LINES.join(". ") + ".";
console.log(JSON.stringify(tracks, null, 2));
