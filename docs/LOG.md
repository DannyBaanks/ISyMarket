# Bitácora de decisiones, experimentos y limitaciones

Append-only. Lo más nuevo al final.

## 2026-12-02 — Fase 0 + Fase 1

**Decisiones**
- Stack Bun + TS, monolito modular, SQLite (ADR-0001).
- Pagos directos al beneficiario sin custodia (ADR-0002, propuesto).
- Orden de fases ajustado: pey (fase 2) antes que MCP/RAE/escrow, porque vale 30 % y es requisito de participación.
- Los tokens de agente no pueden tener scopes contractuales; se aplica al emitir y al usar.
- Fecha sin hora = 23:59:59 en CDMX (UTC−6).

**Fallos encontrados y corregidos**
- `return idempotent(...)` sin `await` dentro de `try`: el 409 de clave reutilizada escapaba como excepción en vez de respuesta. Lo detectó `security.test.ts › duplicate task`. Corregido con `return await`.
- La UI convertía la fecha del formulario a medianoche UTC (se veía un día antes en CDMX). Observado en captura de Chrome headless; corregido en servidor y cliente.

**Verificado**
- 18 pruebas (`bun test`), `tsc --noEmit` limpio.
- E2E sobre socket HTTP real: `evidence/phase1_slice/*.json`, 13 pasos, cadena de auditoría íntegra.
- Vector de referencia de Standard Webhooks reproducido bit a bit.
- UI en Chrome headless: renderiza; HTML en el título de un encargo se muestra como texto.

**Limitaciones**
- Sin KYC ni verificación de identidad; sign-up abierto sólo en modo dev.
- Sin rate limiting.
- La prueba de carrera es en un solo proceso; el caso multi-proceso es HYPOTHESIS.
- Entregables: sólo texto ≤256 KiB.
- La UI no tiene todavía pantallas de pago, MCP, notificaciones ni intermediación.
- No leídas: secciones 12–18 completas del reglamento, Documento de Premios, webhooks de push/payment-link, términos del API de pey.

## 2026-12-02 — Fase 2 (pagos pey/CoDi)

**Hallazgos que cambiaron el diseño** (fuentes en `docs/RESEARCH.md` §5)
- Términos del API de pey §3.3/§5.2(d)/§5.4: no se puede cobrar a favor de terceros sin autorización escrita; prohibida la cuenta concentradora. ⇒ rutas `OWN_ACCOUNT` y `PLATFORM_5_4` (con bandera de autorización); todo lo demás se rechaza.
- `payableId` no está documentado ⇒ la transacción se ata al QR con `GET /transaction/codi/qr/{IDC}`.
- El payload del webhook trae la CLABE del pagador ⇒ sólo se guarda el hash del cuerpo.
- `/docs/types/` devuelve 404.

**Decisiones**
- Un cobro abierto por contrato (índice único parcial). Respuesta perdida al crear ⇒ `UNKNOWN`, sin segundo QR.
- `payment:write` es `HUMAN_ONLY`.
- Modo `fixture` con pey en memoria para ensayar; la base queda fijada a un modo.
- Dependencias de desarrollo añadidas: `standardwebhooks` 1.3.0 (MIT, verificación cruzada), `playwright-core` (prueba de UI con el Chrome del sistema).

**Fallos encontrados y corregidos**
- La prueba esperaba 404 para un agente pidiendo cobro; la API da 403 (falta de scope se evalúa primero). Se corrigió la expectativa, no el código.
- La prueba de UI marcó un 404 en consola: faltaba favicon. Añadido `icon.svg`.
- Selector ambiguo en la prueba de UI («Pago confirmado» aparecía dos veces).

**Verificado**
- 33 pruebas, `tsc` limpio. E2E HTTP fixture PASS (19 pasos). UI en Chrome PASS sin errores de consola; capturas revisadas a mano.

**No demostrado**
- Ninguna llamada a `api.pey.mx` real. Cabeceras `webhook-timestamp`/`webhook-signature` asumidas por la spec (pey no las nombra).

### 2026-12-02 — Imagen Docker verificada

- `docker build -t isymarket:dev .` rc=0, imagen 284 MB.
- `docker run -p 127.0.0.1:18799:8787 isymarket:dev`: `GET /` 200, `GET /icon.svg` 200; arranca con `payments=off`, `dev_signup=false`; SQLite (WAL) creada en `/data` con dueño `bun`. El primer intento de conexión llega antes de que el servidor escuche (reset), el segundo responde.
- No demostrado: despliegue público, TLS, pagos activados dentro del contenedor.

## 2026-12-02 — Fase 3 + Security Evidence Gate (Compose de ChatGPT `isymarket-fase3-security-gate-20261202`)

**Discrepancias con el Compose, reportadas antes de implementar**
- Commits alcanzables en `a0f6b64`: 7 (el resumen anterior decía 8; el error era mío).
- Línea base reejecutada aquí: 33 pruebas y `tsc` limpio.
- Faltaban: caducidad de tokens, ruta de revocación, token restringido de comprador, rate limiting, funciones de trabajo para MCP, SSE, el SDK de MCP, registro de denegaciones.

**Hecho** (un commit por paso): `39e9e47` auth · `3b29fb6` trabajo + eventos/SSE · `a4d486c` MCP + idempotencia atómica · `1e32c99` worker · `28e641e` laboratorio S01–S15 + carreras multiproceso · `cac15e1` Docker + escáner de secretos + smoke · `f1f91de` XSS en Chrome · `57b46ec` cliente real · `9038767` runner + backup/restore · `4b7eda1` grant ligado al `terms_hash`.

**Hallazgos** (detalle en `evidence/security/2026-12-02/MATRIX.md`)
- F01 (alta): `devSignup=false` no bloqueaba el registro. `RegExp.source` escapa las barras (`^\/v1\/users$`), así que la comparación con `"^/v1/users$"` nunca era cierta. Venía de la fase 1; la evidencia negativa está en `evidence/security/2026-12-02/F01_signup_gate_bypass_baseline.json`.
- F04: idempotencia de tipo consultar-luego-ejecutar; con handlers asíncronos (cobro) podía ejecutarse dos veces. Ahora la clave se reserva en la base antes de ejecutar.
- F05: el Dockerfile no instalaba dependencias. Era inocuo sin dependencias de producción y fatal con el SDK de MCP.
- Abiertos: F07 (truncado de cola sin ancla externa).

**Fallos propios durante el trabajo**
- La prueba XSS no encontraba tarjetas: el mercado sólo lista encargos OPEN y el mío estaba adjudicado. Se añadió un segundo encargo abierto (fallo del script, no de la app).
- El escáner de la imagen se cortaba en 5000 archivos (`head`); ahora recorre sólo los árboles fuera del sistema operativo.
- El stream crudo del cliente real incluía la salida de los hooks locales de la máquina: no se guardó; sólo una transcripción redactada.

**No demostrado**
- Pey en producción (bloqueado por el operador).
- Seccomp/cgroups en el worker; worker dentro del contenedor (sin bwrap: falla cerrado).
- Límites de peticiones compartidos entre procesos.
- Backup fuera del host.
- Otros clientes MCP.
- Daemon local separado.

## 2026-12-02 — Fase 4: Docker sin perfiles relajados, evidencia y documentación

**Decisiones**
- `18d4126`: la imagen trae `python3`, `bubblewrap` y `vendor/`; bajo el perfil por defecto de Docker
  `bwrap` no crea espacios de nombres ⇒ publicar falla cerrado (`422 BUILD_FAILED`) y el arranque
  dice `sandbox=unavailable`. Para que anidara hacían falta tres relajaciones a la vez
  (`seccomp`, `apparmor` y `systempaths` `unconfined`) sobre el proceso que tiene base y secretos.
- `7477d1f`: se retiró esa ruta. **Constructor sidecar** (`builder/isymarket_builder.py`, stdlib) en
  su propio contenedor sin red, perfil por defecto, raíz de solo lectura, `cap-drop ALL`, pids 32;
  socket Unix en volumen compartido; `docker-compose.yml`. ADR-0003, `docs/DEPLOY.md`.
- `9e82a25`: el webbench de origen trae la rejilla de productos sin CSS; `isymarket_catalog.css` se
  incrusta desde el adaptador (la copia vendorizada sigue byte-idéntica: 161/161 sha256).

**Experimentos**
- `docker_smoke`: 19/19 con el perfil relajado (`18d4126`) → **23/23** con el sidecar (`7477d1f`),
  incluyendo `docker inspect` sin `unconfined`, sin egress y sin `PEY_*` en el constructor.
- `tests/builder.test.ts`: build por socket y por `bwrap` dan el mismo `build_sha256`.
- Corrida de seguridad Fase 4: `evidence/security/2026-12-02-phase4/` (commit `a1757a9`, 12/12 = 0,
  104 pruebas, S16–S19).

**Fallos propios**
- El materializador usaba un directorio fijo `/tmp/w`: inocuo en `bwrap` (tmpfs por trabajo) pero
  colisionaría con trabajos concurrentes en el sidecar. Ahora cada trabajo recibe `ISYMARKET_WORK`.
- La primera versión de la prueba esperaba `500` ante entrada basura; el materializador responde
  `{ok:false}` con salida 0. Se corrigió la prueba, no el comportamiento.

**Límites**
- Dentro del constructor los trabajos comparten contenedor (S18 PARTIAL).
- Los runs del worker de Fase 3 siguen necesitando `bwrap` en el host: en Docker fallan cerrado.

## 2026-12-02 — Fase 4, pasos 2 y 3: versiones de sitio, hosting y asistente (D2 reducido)

**Decisiones**
- `7ea6f05`: versiones inmutables (`site_versions` + archivos, triggers), preview con token
  (sólo hash, 24 h), `HostingProvider` (`local`, `netlify-mock` sin red), publicar = deploy y luego
  puntero en una transacción, rollback sólo a versiones que estuvieron en línea. Las bases previas
  copian su `site_files` a la versión 1 al abrirse (verificado con una base creada por `9e82a25`).
  No existe adaptador real de Netlify: el mock fija el contrato y prueba la atomicidad.
- `00e97b8`: asistente que **propone** (`POST /v1/sites/propose`); el servidor valida como entrada
  humana y no guarda nada. Proveedor Claude con el SDK oficial (`@anthropic-ai/sdk` 1.16),
  `claude-opus-5-5`, salida estructurada, esfuerzo `low` (extracción acotada), `fallbacks:
  "default"` ante rechazos; clave propia `ISYMARKET_LLM_API_KEY`. Modelo fixture determinista para
  pruebas y demo sin clave.
- `f3b9aa4`: onboarding en 3 pasos en «Mi negocio», versiones/preview/rollback en el panel.

**Experimentos**
- `tests/site_versions.test.ts` (6) y `tests/assistant.test.ts` (6): 116/116 en total.
- `scripts/ui_onboarding_check.ts` en Chrome: 16 comprobaciones, 0 errores de consola
  (`evidence/phase4_onboarding/`).

**Fallos propios**
- Prefijos `sv`/`sd` no encajaban con el patrón de ids de rutas (3 letras): `ver`/`dep`.
- La prueba del adaptador esperaba `x-api-key`; el SDK 1.16 manda la clave como
  `Authorization: Bearer`. Se verificó (sin imprimir valores) que es la clave explícita y no la
  ambiental; se corrigió la prueba.
- El script de UI escribía `localStorage` desde `addInitScript` también en el preview en sandbox
  (error de consola). Ahora se registra como comprobación: el preview no puede escribirlo.
- Bug previo del panel encontrado por la UI: el `pattern` del slug era inválido con el flag `v` de
  Chrome y la validación del navegador estaba apagada. Corregido.

**Límites**
- Asistente con Claude real: NOT_DEMONSTRATED (no hay clave; probado contra un servidor falso local).
- El título del panel muestra el nombre del borrador aunque la versión en línea sea otra.
- La captura del preview sale a media animación de entrada del tema.


## 2026-12-02 — Taller del agente

**Qué**: sesiones de agente sin interfaz sobre el borrador de un sitio (`src/agents/workbench.ts`,
servidor MCP `src/mcp/workbench_stdio.ts`, panel "Taller del agente" en `src/web/app.js`). Motores:
fixture, NVIDIA NIM y, sólo para el operador, los CLI oficiales de Codex y Claude Code con su propia
sesión. El modelo propone y genera vistas previas; publicar sigue siendo un botón humano.

**Experimentos**
- `bun test`: 125/125 (9 del taller, con un CLI falso que habla MCP real con el servidor del taller).
- En vivo contra el servidor demo: NIM (eslogan + pregunta frecuente, v1), Codex con login de ChatGPT
  (producto nuevo, 3 herramientas MCP, v2), Claude Code (pregunta frecuente, v3–v4). Nada publicado.
- Panel en Chrome headless: sin errores de consola (`data/demo-workbench/shot.ts`).

**Fallos propios**
- Codex no veía el servidor MCP: el CLI lo arranca en un directorio temporal vacío y `ISYMARKET_DB`
  relativo apuntaba a otra base. Ahora la ruta es absoluta (`c5fe91a`).
- Claude Code mandó edición y build juntos y generó una versión de más por precaución (la v3 sí tenía
  el cambio). El servidor MCP ahora ejecuta las llamadas en orden de llegada y lo dice en sus
  instrucciones (`b77cd83`).
- Panel: el cursor de eventos no se reiniciaba al lanzar otra sesión, y se pintaba un `false` junto
  al estado. Corregidos (`ebccadd`).

**Límites**
- Codex/Claude Code dependen de la sesión del operador y de los términos de cada proveedor: demo, no
  producción. Los resultados de herramientas de Claude Code llegan como texto, así que el panel no los
  marca en rojo cuando son errores.

## 2026-12-02 · Rediseño de producto del panel

**Qué cambió.** El panel dejó de ser un formulario administrativo: sistema de diseño con tokens
(claro/oscuro, tipografía editorial Fraunces + Inter), cabecera con marca, banner de modo de cobro
siempre visible, y la página del negocio reorganizada en pestañas (Catálogo, Textos y estilo,
Versiones, Taller del agente, Caja y pedidos) con una vitrina 3D (three.js) del catálogo real que se
actualiza al editar. Catálogo editable por filas con barra de guardado, confirmaciones para publicar y
volver atrás, línea de tiempo de versiones y taller del agente como conversación con acciones.

**Reglas que se mantuvieron.** Todo texto del servidor entra como texto (nunca innerHTML); los iconos
son máscaras CSS para no meter `<svg>/<img>` en `#view` (el check de XSS cuenta ambos); la vitrina
dibuja nombres de producto como píxeles en un canvas, nunca como HTML. Respaldo CSS siempre presente
si no hay WebGL, ahorro de datos o poca memoria; `prefers-reduced-motion` da un solo cuadro estático.

**Dependencias fijadas, sin CDN.** `three@0.187.0` (MIT), Fraunces e Inter 5.3.0 (OFL-1.1): se
empaquetan con `bun run scripts/build_web.ts` (`--check` falla si `src/web` difiere de una build
limpia). Procedencia, licencias y SHA-256 en `vendor/web-assets/`.

**Arreglo de paso.** La tienda pública leía el borrador vivo (nombres/eslóganes sin publicar); ahora
los textos salen de la versión publicada. Decisión abierta: productos y precios aún se leen del
catálogo vivo, porque tocan la lógica de pedidos.

**Evidencia.** `evidence/ui_redesign/{before,after,after_nowebgl}` (8 pantallas, escritorio y móvil,
0 errores de consola). Checks de UI (xss, onboarding, store, payment) actualizados a la nueva UI y en verde.

## 2026-12-02 · Hitos M0–M4: CatalogEngine, AccountingEngine, Licensed Asset Resolver y Taller extendido

**M0 (e4e66f2).** Tienda pública (`publicCatalog`) y pedidos online (`createOnlineOrder`) leen exclusivamente el
snapshot publicado (`site_versions`), nunca el borrador vivo. Órdenes guardan `site_version_id`, moneda MXN y totales
inmutables; `expected_version_id` desactualizado responde `409 VERSION_MISMATCH`. Pruebas de `workbench.test.ts`
herméticas frente a `XDG_CONFIG_HOME`.

**M1 (c249bb1).** `CatalogEngine` (`src/commerce/catalog_engine.ts`): separación producto global (`catalog_products`,
GTIN-8/12/13/14 con ceros preservados y checksum GS1, o NULL para artesanales) vs oferta por negocio
(`merchant_offers`, SKU por tenant), inventario transaccional anti-sobreventa (`inventory_movements` append-only) e
importación CSV con mapeo, previsualización, excepciones y commit idempotente. `AccountingEngine`
(`src/commerce/accounting.ts`): libro operativo local append-only en minor units MXN con doble partida balanceada,
reversas compensatorias, separación estricta vendido / cobrado confirmado / cobrado simulado / por cobrar, protección
ante costos desconocidos (`gross_profit_cents: null`), conciliación y export CSV anti-formula-injection.

**M2 (c80ba1c).** `src/commerce/assets.ts`: pipeline `ProductMatcher` + `RightsGate` separado (`ALLOWED`/`REVIEW`/`BLOCKED`)
+ `AssetRegistry` multitenant. Política conservadora (NC/UNKNOWN/expirado/revocado bloqueados; OFF en `REVIEW`;
aprobación humana nunca sustituye derechos; rollback bloquea resurrección de activos revocados con `409 ASSET_BLOCKED`).
Seguridad de ingesta: anti-SSRF/IP privada/allowlist, magic bytes PNG/JPEG/WebP, rechazo de SVG activo y sanitización
`UNTRUSTED_DATA`.

**M3 (a52e273).** Herramientas tipadas del Taller (`catalog.*`, `assets.*`, `accounting.*`) en `src/agents/workbench.ts`
con audit trail en `events`, sin SQL/shell/publicación/mutación contable directa, y prueba E2E completa CSV → orden →
pago fixture → resumen reconciliado.

**M4.** Pestaña «Libro y derechos» + importador CSV con previsualización en `src/web/app.js`; corrección de
`normalizePackaging` descubierta al revisar las capturas reales. Suite completa: 143/143 pass, `tsc --noEmit` limpio,
`ui_xss_check` PASS, capturas desktop/móvil/no-WebGL (`flat:sin WebGL`) y reporte con SHA-256 en
`evidence/m4_catalog_accounting_assets/`. Pey real sigue `BLOCKED`; proveedores externos de imágenes en vivo siguen
`NOT_DEMONSTRATED` (fixtures ≠ permisos reales).

## 2026-12-02 · Rediseño: segunda pasada (tienda, vitrina, teclado, costo)

Tienda pública sobre los tokens del panel y sin emojis en los botones de pago; etiquetas de la vitrina
siempre legibles (cada producto mira a la cámara); filas del catálogo en una columna en móvil, con
descripción/imagen plegadas; chevrons en los `<details>`. Bug visto en captura: un `0` suelto junto a
«Publicar esta versión» (`v.deploys && …` con 0 deploys) — corregido. Nuevo
`scripts/ui_a11y_cost_check.ts`: foco visible en el recorrido con Tab, flechas entre pestañas, el diálogo
de publicar abre con foco en «Cancelar» y cierra con Escape, sin desbordamiento horizontal a 390 px,
three.js no se carga en Mercado, `data-mode` = `3d` / `3d:estático` (movimiento reducido). Decisión ADR 0004.
Evidencia: `evidence/ui_redesign/{after_v2,after_v2_nowebgl,after_v2_reduced,a11y_cost}` + `SHA256SUMS.after_v2.txt`.

## 2026-12-03 · Cierre de auditoría del Editor y orquestador

Commit 7122f37: revocación/cancelación durante FLUX, bindings inline de footer/FAQ,
visibilidad por dispositivo, CTA, historial desde iframe, cola y descarte de respuestas
obsoletas, auditoría estructural ligada a bytes/hashes del build con bloqueantes.
Chromium encontró además que CSP bloqueaba el puente inline y la barra tapaba texto:
puente externo propio y controles en franja reservada. Cache de builds incluye versión
explícita del compilador. Suite: 173 pass, 0 fail; TypeScript limpio. Guía: GUIA.md.
Evidencia y límites: evidence/audit_fixes_20261203/RESULT.md; no pagos ni publicaciones reales.

## 2026-12-07 · Primer cobro CoDi real vía Pey (live, $0.01)

Flujo completo contra `api.pey.mx` con la cuenta demo de la Integradora (ruta
`OWN_ACCOUNT`): tienda publicada por acto humano, pedido público de $0.01, QR CoDi
real (`POST /codi/qr`), pago aprobado en BBVA y confirmación por el camino de
producción — webhook `codi.qr.payment_received` con firma Standard Webhooks
verificada con el `whsec_` del portal (`PROCESSED · order CONFIRMED`), liquidación
verificada consultando la transacción (`01M99BBWD1J9Y5YAPVRQ113VWP`, CODI, 1 centavo).
Pedido `PAID`, recibo con SHA-256, cadena de auditoría ok (19 eventos) y conciliación
en cero (`ar_mismatch_cents: 0`).

También quedó registrado el lado honesto del flujo: el 2026-12-05 pey rechazó los
cobros con la clave sin CoDi habilitado (los intentos quedaron `FAILED` y el pedido
`OPEN`); el primer QR real venció sin pagar y quedó `EXPIRED`; el segundo se emitió
sobre el mismo pedido (T25 en vivo) y fue el pagado. El vigilante de sondeo (10 s) solo
presenció la confirmación que el webhook ya había hecho. Evidencia completa:
`evidence/golive_20261207/` (README y HACKATHON actualizados con el matiz: cobrar
para comercios de terceros sigue pendiente de acceso productivo y autorización §5.4).
El webhook público corrió por el túnel HTTPS del operador; la clave y el secreto
vivieron solo en variables de entorno fuera del repo.

## 2026-12-08 — Ajustes de inventario con aprobación humana vinculada (COMPOSE 002)

**Decisiones**
- La vista previa (`7828929`) no era aprobación. Ahora un agente **propone** (`inventory_adjustment_proposals`) y un humano **decide** enviando el `params_hash` que revisó. El hash cubre sku, delta, motivo, nota, stock y revisión vistos, stock resultante, proponente, creación y caducidad.
- Parámetros congelados por trigger desde la inserción; decisiones finales (no se reabren ni se borran).
- Aprobar ejecuta el movimiento en la misma transacción, con clave `iap:<id>` y `expected_stock/expected_revision`. Si el stock se movió: `409 INVENTORY_STALE` y la propuesta sigue PENDING (el humano la rechaza y pide otra).
- Cerrado un atajo: un token de agente con `site:write` podía llamar `POST /inventory/adjust` y saltarse la aprobación. Ahora `403 HUMAN_APPROVAL_REQUIRED`.
- Recibo canónico (`isymarket.inventory-receipt/v1`) con `receipt_hash`; `GET …/receipt` lo recalcula y lo cruza con el movimiento.

**Verificado**
- `bun test`: 242 pass (3 nuevas en `tests/inventory_approval.test.ts`), `tsc --noEmit` limpio, `scripts/ui_xss_check.ts` PASS.
- DEMONSTRATED: `scripts/ui_inventory_approval_e2e.ts` (servidor real + MCP HTTP + Chrome headless) PASS; evidencia en `evidence/codia-compose002/inventory_approval/` con `SHA256SUMS`.

**Limitaciones**
- Propuestas sólo de `RESTOCK`/`ADJUSTMENT`; `REFUND` sigue siendo una operación humana directa.

**Cerrado después (mismo día)**
- La tarjeta muestra `current_stock` junto al stock que vio el agente; si difieren (`stale`), avisa y no ofrece «Aprobar» (el servidor lo sigue rechazando con `INVENTORY_STALE`). Informativo: no entra en `params_hash`.
- `expireDueProposals` guarda EXPIRED (actor `system`, evento `inventory.adjustment_expired`) al arrancar y cada 10 min.
- G1: el fallo «Taller del agente» era un selector obsoleto del script (corregido en `cb1c8b2`); ver `evidence/codia-compose002/G1_NOTE.md`.


## 2026-12-11 — F11, F12 y scripts de verificación

**Fallos encontrados y corregidos**
- F11: `GET /v1/worker-runs/:id` no pedía scope. Un token de agente del proveedor limitado a `bid:write` leía el run (200). Ahora exige `market:read` (403); el scope se comprueba después de la búsqueda, así que un extraño sigue viendo 404. Las sesiones de agente ya exigían `site:write`.
- F12: los límites de tasa vivían en un `Map` por proceso. Con varios procesos sobre la misma base (topología confirmada en F10), un ataque de fuerza bruta multiplicaba su presupuesto. `signup`, `authFail`, `sensitive`, `shop`, `webhook` y `mcp` viven ahora en la tabla `rate_buckets` con un upsert atómico. `global` sigue siendo por proceso: es freno de inundación, no presupuesto de seguridad.
- `secret_scan`: los 16 aciertos «no sintéticos» eran decimales de un shader de three.js, placeholders `Ej. …` y una CLABE de demo. La regex ya no toma dígitos tras un punto ni dentro de identificadores.
- `docker_smoke` B esperaba 422 sin sandbox. Desde `726a480` publicar usa el compilador de documento en proceso (no ejecuta código del comerciante). B ahora verifica publish 201, CSP sandbox y escape en ese camino, que antes no se probaba en Docker.

**Verificado**
- `bun test`: 334 pass, 0 fail; `tsc --noEmit` limpio. Control negativo de F12: sin pasar la base al limitador, 2 de 4 pruebas fallan.
- F12 con dos procesos `bun` reales: 2×400 incrementos simultáneos, contador final exacto.
- `secret_scan`: 86 aciertos, 0 reales, rc=0; una CLABE aislada se sigue detectando.
- `docker_smoke` sobre la imagen de esta rama: verdict PASS, rc=0.

**Limitaciones**
- Una base es un host: varios hosts siguen necesitando un almacén en red para los límites.
- Abiertos: F07 (ancla externa del hash de auditoría) y seccomp/cgroups para el worker.

**Cerrado después (mismo día, CI del PR #30)**
- CI falló en la prueba de dos procesos de F12. Se reprodujo en local y tenía tres causas:
  - `openDb` fijaba `busy_timeout` después de `PRAGMA journal_mode = WAL`, así que dos aperturas simultáneas daban `SQLITE_BUSY_RECOVERY` (1 de 30).
  - `migrate` hacía `DROP INDEX order_payment_one_open` en cada arranque. Eso exigía el lock de escritura y abría una ventana sin el índice único de pagos abiertos hasta que SCHEMA lo recreaba.
  - Con fsync bajo carga, 400 commits FULL tardaban 20 s y el otro proceso agotaba sus 5 s de espera.
- Arreglos:
  - `busy_timeout` va primero.
  - El índice solo se borra si tiene la definición vieja (con CONFIRMED).
  - El limitador usa una conexión propia con `synchronous = NORMAL` y 250 ms de espera.
  - Ante `SQLITE_BUSY`, el limitador cuenta en local (límite por proceso), nunca da 500 ni deja de limitar.
- Verificado:
  - 100 rondas de dos procesos × 400 con carga 8: 0 fallos y el conteo exacto (`filas + fallbacks = 800`).
  - Controles negativos: abrir la base con el `db.ts` anterior mientras otro proceso retiene el lock falla a los 5 s; sin pasar la base al limitador, fallan las pruebas de presupuesto compartido.
  - Suite: 336 pass, 0 fail.

## 2026-12-11 — F07: ancla externa del hash cabeza de auditoría

**Problema**
- Quien podía escribir la base quitaba el trigger `events_no_delete`, borraba los últimos eventos y la cadena más corta seguía verificando (`security_lab` lo afirmaba).

**Hecho**
- `src/core/anchor.ts`: recibos Ed25519 de la cabeza (`isymarket.audit-head/v1`: `seq`, `head`, `at`, `key_id`, con separación de dominio). La clave vive en un archivo 0600, nunca en la base. Si dos procesos la crean a la vez, se quedan con la misma.
- Bitácora de anclas append-only (`O_APPEND` + fsync): se escribe al arrancar, cada 60 s y al apagar (SIGTERM/SIGINT). Al arrancar se contrasta con la base y avisa con `AUDIT ANCHOR MISMATCH`.
- `GET /v1/audit/verify` devuelve `chain_ok`, `anchors` y `receipt`; `ok` incluye las anclas. Nuevas rutas: `GET /v1/audit/key` (pública) y `POST /v1/audit/receipts/verify`.
- `scripts/audit_anchor_check.ts`: revisión offline en solo lectura (base + clave pública + anclas + recibos).

**Fallo propio durante el trabajo**
- En la primera prueba con el servidor real, apagar antes del tick de 60 s dejaba el último evento sin anclar, y tras truncar, `verify` decía `ok=true`. El recibo guardado sí lo detectaba. Arreglado anclando al apagar.

**Verificado**
- `bun test`: 344 pass, 0 fail (8 nuevas en `tests/f07_audit_anchor.test.ts`); `tsc` limpio.
- Truncado detectado por recibo y por bitácora mientras la cadena sola sigue `ok`. Truncar y añadir, y reusar `seq`, dan `REWRITTEN`. Recibos falsificados, de otra clave o malformados se rechazan.
- Servidor real: arrancar, alta, SIGTERM, truncar y rearrancar dan `AUDIT ANCHOR MISMATCH`, `ok=false` con `chain_ok=true`, y el script offline sale con rc=1.

**Limitaciones**
- Los eventos posteriores al último ancla o recibo no quedan cubiertos (hasta un intervalo ante SIGKILL).
- Quien tenga la base y la clave puede firmar recibos nuevos, pero no hacer coincidir los que ya guardan terceros.
- La bitácora por defecto va en el mismo disco que la base; `DEPLOY.md` pide moverla o copiarla fuera.

## 2026-12-11 — Worker: seccomp y cgroup por run

**Problema**
- El worker corría bajo bwrap + prlimit sin filtro de syscalls ni cgroup (PARTIAL en T18). Dentro de bwrap, un programa podía crear un user namespace anidado (`unshare(CLONE_NEWUSER)` devolvía 0) y usar `ptrace`, keyrings, `bpf`, `io_uring`, etc.: superficie de kernel que una transformación de texto no necesita. Sin cgroup no había tope de CPU.

**Cambio**
- `src/worker/seccomp.ts`: filtro BPF clásico generado en TS (lista de denegación, EPERM; `clone3` ⇒ ENOSYS para que libc use `clone`, cuyas banderas se inspeccionan y se niegan las `CLONE_NEW*`; arquitectura ajena o ABI x32 ⇒ kill). Sólo x86_64; otra arquitectura falla cerrado.
- `src/worker/sandbox.ts`: `bwrap --seccomp 3`; cada run recibe su programa en un archivo anónimo (creado exclusivo, borrado al instante, escrito con pwrite), así no queda nada en disco. Cgroup por run con `systemd-run --user --scope --collect` (`MemoryMax`, `MemorySwapMax=0`, `TasksMax=8`, `CPUQuota=50%`), modo `ISYMARKET_WORKER_CGROUP=auto|required|off`.
- `src/worker/runs.ts`: perfil `bwrap-unshare-all+seccomp+prlimit/v2`; el hash del perfil incluye el del programa seccomp; el recibo añade `sandbox.cgroup`.

**Verificado**
- `tests/worker_seccomp_cgroup.test.ts` (8): 11 syscalls hostiles dan EPERM con filtro; control sin filtro: `unshare(CLONE_NEWUSER)` y `PTRACE_TRACEME` funcionan y el resto falla por argumentos, no por EPERM. Syscall x32 mata el proceso (control: sin filtro sigue). Scope con las propiedades esperadas mientras corre y `not-found` al terminar. Bucle de CPU de 1.5 s: con cgroup < 0.7 de un núcleo; control sin cgroup > 0.8 (sólo con máquina libre). `required` sin gestor de usuario se niega; `auto` corre sin cgroup y lo dice.
- `bun test`: 352 pass, 0 fail; `tsc --noEmit` limpio.

**Limitaciones**
- seccomp sólo x86_64. El cgroup depende de systemd --user (en CI puede no haberlo: esas pruebas se saltan y `auto` corre sin cgroup). La imagen Docker sigue sin bwrap (falla cerrado).
- Visto en CI, previo a este cambio y ajeno al filtro: en el runner `/usr/bin/sort` es uutils (Rust) y abre un hilo; con `NPROC=1` falla con EAGAIN. La operación `sort_lines` no funcionaba en hosts con uutils coreutils. Cerrado en la entrada siguiente.

## 2026-12-11 — Worker: `sort_lines` con uutils (TasksMax del cgroup en vez de NPROC=1)

**Problema**
- `sort` de uutils (Rust; el del runner de CI) lee en un segundo hilo. Con `NPROC=1` el hilo no se crea (EAGAIN) y `sort_lines` fallaba.

**Cambio**
- Dentro de un cgroup, `runSandboxed` sube `NPROC` a `CGROUP_TASKS_MAX` (8); el tope lo pone también `pids.max` (`TasksMax=8`). Sin cgroup sigue `NPROC=1`.

**Verificado** (`tests/worker_seccomp_cgroup.test.ts`)
- Control sin cgroup: python no puede crear ni un hilo (0), el mismo modo de fallo que uutils `sort`.
- Con cgroup: crea hilos y se queda por debajo de 8; `sort_lines` ordena 5000 líneas (en CI con uutils, que es la regresión real).
- Fork bomb con cgroup y el padre vivo: `TasksCurrent` máximo observado entre 3 y 8, muerte por tiempo (`TIMEOUT`) y scope `not-found` después. La prueba vieja de bomba fija `cgroup: off` porque prueba `NPROC=1`.
- Suite: 354 pass, 3 fail con carga ~10 (timeouts, `site_versions` pasa sola en 0.4 s; ver fallo isymem 3122).

