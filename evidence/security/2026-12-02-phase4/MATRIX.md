# Fase 4 (sitios + comercio) — corrida de seguridad (2026-12-02)

Ejecución: `scripts/security_evidence.sh evidence/security/2026-12-02-phase4` sobre el commit
`a1757a9c7ddb76f1f2c6d59fbc466e75b89a0697` (`ENV.txt`: `dirty_tracked: 0`). Códigos de salida en
`commands.tsv` (**12/12 = 0**), salida cruda en `logs/`, capturas en `ui_store/`, `ui_payment/`,
`xss/`, hashes en `SHA256SUMS`. Bases en memoria o temporales, Pey **fixture**, contenedores
desechables. No se llamó a Pey ni a ningún tercero. La corrida de Fase 3
(`../2026-12-02/`, commit `1fb51ca`) se conserva intacta; esta no la reemplaza.

Niveles y capas: los mismos que `../2026-12-02/MATRIX.md`.

## Gates (re-ejecutados)

| Gate | Estado | Evidencia en esta corrida |
|---|---|---|
| G01 base + regresión | DEMONSTRATED | `logs/bun_test.log`: 104 pruebas, 0 fallos (12 archivos, incluye `commerce` y `builder`); `logs/typecheck.log`; demos; `ui_payment/` |
| G02–G04 MCP, autorización, carreras | DEMONSTRATED | `logs/bun_test.log`; `logs/race_multiprocess.log` (12 procesos) |
| G05 worker | PARTIAL | sin cambios respecto a Fase 3 |
| G08 smoke Docker | DEMONSTRATED | `logs/docker_smoke.log`: **23/23**. A: valores por defecto (registro rechazado, `sandbox=unavailable`). B: perfil por defecto sin constructor ⇒ publicar falla cerrado (422 `BUILD_FAILED`). C: **constructor sidecar** con perfil seccomp/AppArmor por defecto, `--network none`, raíz de solo lectura, `cap-drop ALL`, pids 32, sin `PEY_*`; la API (también perfil por defecto) publica por socket Unix: 201 + sha256, `/s/<slug>/` con CSP sandbox. **Ningún contenedor usa `unconfined`** (comprobado con `docker inspect`) |
| S04–S05 secretos | DEMONSTRATED | `logs/secret_scan.log` (repo + imagen) y pase de redacción del script |
| S11 XSS (panel) | DEMONSTRATED | `logs/ui_xss.log`, `xss/` |
| S01–S03, S06–S10, S12–S15 | sin cambio de nivel | cubiertos por `bun test` en esta corrida; justificación y límites en `../2026-12-02/MATRIX.md`. S12: sigue sin haber subida de archivos (las imágenes de producto son URL `https:` validadas) |

## S16–S19 (nuevas, Fase 4)

| Prop. | Estado | Capa | Evidencia y límites |
|---|---|---|---|
| S16 sitio del comerciante aislado del mercado | DEMONSTRATED | E2E (Chrome) | `logs/ui_store.log`, `ui_store/result.json`: `/s/<slug>/` servido con `Content-Security-Policy: sandbox …` sin `allow-same-origin` ⇒ origen opaco; el script del sitio **no** lee `localStorage` de ISyMarket (`site_opaque_origin: true`); 0 errores de consola; flujo sitio → tienda → pedido → QR → PAID 85 MXN. `tests/commerce.test.ts › store page routes serve … strict CSP` |
| S17 inyección por texto del comerciante | DEMONSTRATED | unit/fixture/E2E | entidades en HTML y `<\/` en JSON en línea (smoke C, `ui_store` título `<b>` mostrado como texto); `<!--` rechazado 400 en sitio y productos; `javascript:` en imágenes, CSS en el acento y slugs reservados rechazados (`tests/commerce.test.ts › site spec`) |
| S18 materializador confinado | PARTIAL | E2E (host + contenedor) | Local: bwrap (sin red, sin entorno, `/usr` y `vendor` de solo lectura, tmpfs, NPROC=1). Docker: sidecar sin red/secretos/base, perfil por defecto, rlimits por trabajo (AS 512 MiB, FSIZE 6 MiB que acota stdout, NOFILE 16, NPROC 1, 20 s con killpg). `tests/builder.test.ts`: build por socket == build bwrap (mismo sha256), trabajos concurrentes sin colisión, 413, entrada basura ⇒ `ok:false`, constructor caído ⇒ `BuildError`. **Límite**: dentro del sidecar los trabajos comparten contenedor (el directorio por trabajo no es frontera entre comerciantes); el materializador no ejecuta código del comerciante, sólo datos |
| S19 pedidos pagados sólo por Pey verificado | DEMONSTRATED | fixture | `tests/commerce.test.ts`: QR CoDi a la cuenta propia del comerciante → webhook firmado → consulta Pey `PAID` → pedido PAID; webhook falsificado, importe distinto y segundo pago nunca marcan pagado; tarjeta sólo por liga de pago Pey en la cuenta propia; caja (push CoDi) sólo tras confirmación; tienda cuyo dueño no es titular de la cuenta Pey no puede cobrar. **Producción**: NOT_DEMONSTRATED (sin API key ni autorización del operador) |
