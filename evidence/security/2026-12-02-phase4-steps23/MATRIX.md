# Fase 4, pasos 2–3 — corrida de seguridad (2026-12-02)

`scripts/security_evidence.sh evidence/security/2026-12-02-phase4-steps23` sobre el commit
`39e93231830ff50114f11c08bedd6903c1487c3b` (`dirty_tracked: 0`). **13/13 comandos = 0**
(`commands.tsv`), `logs/bun_test.log` 116 pruebas / 0 fallos, `logs/docker_smoke.log` 23/23
(constructor sidecar, nada `unconfined`, imagen reconstruida con `@anthropic-ai/sdk`). Pey
**fixture**, asistente **fixture** (sin IA, sin red). Las corridas anteriores (`../2026-12-02/`,
`../2026-12-02-phase4/`) se conservan intactas.

| Prop. | Estado | Evidencia |
|---|---|---|
| S16–S19 | sin cambio de nivel | ver `../2026-12-02-phase4/MATRIX.md`; re-ejecutadas aquí (`ui_store/`, `bun_test.log`) |
| S20 versiones, preview, rollback y asistente | DEMONSTRATED (fixture) | `ui_onboarding/result.json` (Chrome, 16 comprobaciones, 0 errores de consola): la propuesta no guarda nada, el comerciante crea el borrador, preview antes de publicar (público 404), v2 en preview con v1 en línea, rollback a v1, el preview en sandbox no puede escribir el `localStorage` del mercado. `tests/site_versions.test.ts`: inmutabilidad por trigger, token sólo con hash y caducidad, dos comercios aislados (404 en todo), fallo del proveedor ⇒ nada cambia. `tests/assistant.test.ts`: salidas hostiles del modelo ⇒ 422, agente propone pero no publica, adaptador Claude contra servidor falso local |
| Asistente con Claude real | NOT_DEMONSTRATED | sin clave; no se llamó a la API |
| Adaptador real de Netlify | NOT_IMPLEMENTED | sólo `netlify-mock` |
