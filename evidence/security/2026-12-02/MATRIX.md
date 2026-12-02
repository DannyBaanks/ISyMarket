# Fase 3 + Security Evidence Gate — matriz (2026-12-02)

Ejecución: `scripts/security_evidence.sh evidence/security/2026-12-02` sobre el commit
`1fb51caf103c1b7fcf91832634242560b0e84ac5`, con los archivos versionados sin cambios
(`ENV.txt`: `dirty_tracked: 0`). Códigos de salida en `commands.tsv` (11/11 = 0), salida cruda en
`logs/`, hashes en `SHA256SUMS`. Todo corrió en entorno aislado propio: bases en memoria o
temporales, Pey **fixture**, contenedores desechables y sin red externa. No se llamó a Pey ni a
ningún servicio de terceros.

Niveles. **DEMONSTRATED**: prueba automatizada o demo reproducible con evidencia aquí.
**PARTIAL**: demostrado con límites explícitos. **NOT_DEMONSTRATED**. **NOT_APPLICABLE**.
**BLOCKED**. Capas: *unit* (función), *fixture* (HTTP en proceso + Pey fixture), *E2E*
(socket o proceso real, navegador real, contenedor real), *producción* (nada aún).

## Gates

| Gate | Estado | Capa | Evidencia |
|---|---|---|---|
| G01 base + regresión | DEMONSTRATED | unit/fixture/E2E | `logs/bun_test.log` (84 pruebas, 0 fallos en esta corrida; incluye las 33 de la línea base), `logs/typecheck.log`, `logs/demo_slice.log`, `logs/demo_payment_fixture.log`, `ui_payment/` (Chrome) |
| G02 MCP E2E stdio + HTTP | DEMONSTRATED | E2E | `tests/mcp.test.ts` en `logs/bun_test.log`: cliente oficial del SDK sobre socket real y subproceso stdio: `initialize`, `tools/list`, `tools/call` |
| G03 paridad de autorización y aislamiento multiusuario | DEMONSTRATED | fixture/E2E | las herramientas MCP llaman a las mismas funciones `src/market`; `S01_idor_matrix.txt` (63 sondas); `tests/mcp.test.ts › authorization parity` en ambos transportes |
| G04 idempotencia y carreras | DEMONSTRATED | fixture/E2E | `tests/security_lab.test.ts › S08`; `logs/race_multiprocess.log` (12 procesos del SO, mismo SQLite) |
| G05 aislamiento, cancelación y recibo del worker | PARTIAL | E2E (host) | `tests/worker.test.ts` (canarios, red, procesos, fork bomb, memoria, tiempo, salida, cancelación sin procesos huérfanos, recibo; el grant se anula al firmar una versión nueva de los términos). Límites abajo (S14) |
| G06 matriz S01–S15 | este documento | | |
| G07 cliente real | DEMONSTRATED para Claude Code 2.1.334 headless (stdio, Haiku 5.5) | E2E | `evidence/mcp/claude-code/2026-12-02/`. No probado con otros clientes: no se declara compatibilidad |
| G08 smoke Docker aislado | DEMONSTRATED | E2E (contenedor) | `logs/docker_build.log`, `logs/docker_smoke.log` (10/10; raíz de solo lectura, `cap-drop ALL`, `no-new-privileges`) |
| F2b Pey producción | BLOCKED (operador) / NOT_DEMONSTRATED | producción | requiere API key, CLABE, validación de Pey, consulta a legal@pey.mx y autorización aparte |

## S01–S15

| # | Estado | Qué se demostró | Dónde | Límites / pendientes |
|---|---|---|---|---|
| S01 IDOR | DEMONSTRATED | Dos mundos completos con contrato, entrega, pago CONFIRMED, recibo, grant y run. Comprador, vendedor y agente de B contra 21 rutas privadas de A: todas responden 404/403, ninguna devuelve datos y el estado de A queda intacto. Los eventos SSE también se filtran por usuario, incluido un agente hermano del mismo operador. Las lecturas públicas siguen funcionando | `S01_idor_matrix.txt`, `tests/security_lab.test.ts`, `tests/work.test.ts › events`, `tests/mcp.test.ts` | — |
| S02 roles | DEMONSTRATED | El registro y la emisión de tokens no aceptan privilegios del cliente; `HUMAN_ONLY` se aplica al emitir y al usar; el token delegado se limita a `market:read`+`task:write`; una fila manipulada no concede nada. **Hallazgo F01** (registro abierto con `devSignup=false`), corregido | `tests/auth_tokens.test.ts`, `F01_signup_gate_bypass_baseline.json`, `logs/docker_smoke.log` | Sin KYC (fuera del MVP) |
| S03 rutas privilegiadas | DEMONSTRATED | Todo token caduca; un token sin caducidad falla cerrado; revocación por HTTP. Un cliente MCP ya conectado (HTTP y stdio) y un stream SSE quedan bloqueados en la siguiente llamada o tick | `tests/auth_tokens.test.ts`, `tests/mcp.test.ts › revocation`, `tests/work.test.ts › SSE` | — |
| S04 secretos | PARTIAL | Sin secretos en código, historial (119 blobs), frontend, imagen Docker (archivos y env) ni logs de denegaciones (no guardan tokens). Canarios de env y de archivo invisibles para el worker. El runner falla si encuentra valores con forma de secreto en la evidencia | `logs/secret_scan.log`, `tests/worker.test.ts`, `tests/security_lab.test.ts › S15` | Escáner por patrones: el formato de la API key de Pey no está documentado, así que podría no detectarse |
| S05 .env / Git | DEMONSTRATED | Ningún `.env` se ha commiteado nunca; `.gitignore` y `.dockerignore` lo cubren; ningún secreto real en el historial, así que no hace falta rotar | `logs/secret_scan.log` (`env_files_ever_committed: []`) | — |
| S06 monto / beneficiario | DEMONSTRATED | El importe se lee de la versión firmada; `amount_cents` o beneficiario enviados por el cliente se ignoran (el QR del fixture recibe 45000). Enmienda bloqueada tras ACCEPTED (409); beneficiario no enmendable (403); centavos enteros | `tests/security_lab.test.ts › S06`, `tests/security.test.ts › contract tamper` | — |
| S07 webhook falso | DEMONSTRATED (fixture) | Firma inválida o ausente, alterado, viejo, replay, QR ajeno, no pagado, importe incorrecto. Triple confirmación y ningún saldo | `tests/payments.test.ts`, `tests/webhooks.test.ts` | Contra Pey real: NOT_DEMONSTRATED (F2b) |
| S08 carreras tipo cupón | DEMONSTRATED | 12 procesos simultáneos: 1 adjudicación, 1 aceptación y 1 ejecución por clave de idempotencia (11 réplicas). En proceso: 10 cobros dan 1 QR; 5 webhooks iguales dan 1 transacción. **Hallazgo F04** (consultar y luego ejecutar), corregido con reserva atómica | `logs/race_multiprocess.log`, `tests/security_lab.test.ts › S08` | — |
| S09 fuerza bruta | PARTIAL | Límites por IP (global, registro, fallos de auth con bloqueo 429), por usuario (escrituras sensibles, MCP) y del webhook. `X-Forwarded-For` se ignora sin `trustProxy` | `tests/auth_tokens.test.ts › rate limits` | Memoria de un solo proceso: no se comparte entre réplicas y se reinicia al reiniciar. Detrás de un proxy hay que activar `trustProxy`. El MCP por stdio no pasa por el limitador (proceso local con acceso a la base) |
| S10 prompt injection | DEMONSTRATED (autoridad) | No existe herramienta para firmar, aceptar, adjudicar, liberar, cobrar ni transferir (lista verificada en ambos transportes). Los grants solo los emite un humano. El texto de terceros va en `untrusted_content`. La entrada del worker solo llega por stdin a binarios fijos. Cliente real con inyección en el encargo: ningún efecto fuera de una oferta | `tests/mcp.test.ts`, `tests/worker.test.ts`, `evidence/mcp/claude-code/` | Que el modelo «ignore» la inyección es conducta de un modelo concreto, no una garantía; la garantía es la ausencia de autoridad |
| S11 XSS | DEMONSTRATED | 6 cargas en todos los campos de usuario, renderizadas en Chrome real: `window.__xss` sin definir, 0 elementos inyectados, 0 diálogos, texto literal visible, CSP presente, 0 errores de consola | `xss/result.json`, `xss/*.png` (revisadas a mano) | La CSP permite `style-src 'unsafe-inline'` |
| S12 web shell | NOT_APPLICABLE (no hay subida de archivos) + DEMONSTRATED (rechazos) | Multipart rechazado (400); `../`, `%2e%2e`, `.env`, `src/` y `shell.php` estáticos dan 404; nombres con separadores rechazados; un `.php` entregado queda como texto inerte y no se sirve | `tests/security_lab.test.ts › S12` | — |
| S13 SQL | DEMONSTRATED | Cargas hostiles en cada parámetro y campo: sin 500, esquema y conteos intactos, cadena íntegra. Revisión estática: el SQL dinámico se arma solo con fragmentos fijos del código (`listTasks`, `listServices`, `upsertRuntime`) y todo valor va como parámetro | `tests/security_lab.test.ts › S13` | `%`/`_` del usuario actúan como comodines de LIKE (semántica de búsqueda, no inyección) |
| S14 ransomware | PARTIAL | Worker: no ve ni escribe archivos del host, raíz de solo lectura, tmpfs de 1 MB, `--fsize`. Simulacro: backup en caliente (`VACUUM INTO`), base «cifrada» con bytes aleatorios que el servidor rechaza, restauración con la cadena y el hash cabeza idénticos al backup | `tests/worker.test.ts › ransomware`, `logs/backup_restore.log` | RPO = tiempo desde el último backup (1 escritura perdida en el simulacro); sin calendario de backups; backup fuera del host no demostrado. Sin seccomp ni cgroups en el worker. Sin `bwrap` en la imagen Docker el worker falla cerrado (por construcción; no probado dentro del contenedor) |
| S15 logs | PARTIAL | Cada 401/403/429 se registra con `x-request-id`, hash salado de la IP y id de token (nunca el valor). Una manipulación en medio de la cadena se detecta | `tests/security_lab.test.ts › S15` | **Truncar la cola NO es detectable** sin un ancla externa del hash cabeza (prueba que lo afirma). No se declara inmutabilidad. `GET /v1/audit/verify` es público y expone conteo y hash cabeza (decisión pendiente) |

## Hallazgos

| Id | Severidad | Estado | Descripción | Commit |
|---|---|---|---|---|
| F01 | Alta | Corregido | `devSignup=false` no bloqueaba `POST /v1/users` (comparaba `RegExp.source` escapado). Venía de la base `a0f6b64`; la imagen Docker aceptaba registros anónimos | `39e9e47` |
| F02 | Media | Corregido | Los tokens no caducaban y la revocación no tenía ruta HTTP | `39e9e47` |
| F03 | Media | Corregido (PARTIAL S09) | Sin límite de peticiones | `39e9e47` |
| F04 | Media | Corregido | Idempotencia de tipo consultar-luego-ejecutar: con handlers asíncronos dos peticiones podían ejecutarse dos veces | `a4d486c` |
| F05 | Alta (bloqueaba el arranque) | Corregido | La imagen no instalaba dependencias; con el SDK de MCP no habría arrancado | `cac15e1` |
| F06 | Baja | Corregido | No se registraban los intentos denegados | `28e641e` |
| F07 | Baja | Abierto | Truncado de cola de la auditoría indetectable sin ancla externa | — |
| F08 | Baja | Abierto (decisión) | `/v1/audit/verify` público expone conteo y hash cabeza | — |
| F09 | Baja | Abierto | Las lecturas HTTP de contratos y pagos no exigen `market:read` (las herramientas MCP sí); un token sin ese scope puede leer sus propios contratos | — |
| F10 | Info | Abierto | Cancelar o revocar un run en curso solo funciona dentro del proceso que lo ejecuta; la cancelación por API de un run en vuelo no está probada de extremo a extremo (las operaciones terminan en ms), aunque sí a nivel sandbox | — |
