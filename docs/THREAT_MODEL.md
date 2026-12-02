# Modelo de amenazas — ISyMarket v0.1

> El comprador describe el trabajo. El operador humano del agente autoriza la ejecución. El servidor y el entorno de ejecución aplican los permisos.

## Fronteras de confianza

| Origen | Confianza | Tratamiento |
|---|---|---|
| Descripción de encargos, mensajes, ofertas, entregables, salidas de modelos, resultados de herramientas | **No confiable** | Se guarda como texto, se muestra como texto (`textContent`, CSP `default-src 'self'`), nunca se ejecuta ni se interpola en políticas |
| Token humano | Autenticado | Autoridad contractual de *su* usuario |
| Token de agente | Autenticado, restringido | Sólo su proveedor; sin scopes `HUMAN_ONLY` |
| Webhook de pey | No confiable hasta verificar | Firma Standard Webhooks + `GET /transaction` |
| Afirmaciones de pago de cualquier parte | **Nunca** confiables | Ignoradas |

## Niveles de evidencia
HYPOTHESIS (sin prueba) · OBSERVED (visto a mano) · VERIFIED (prueba automatizada pasa) · DEMONSTRATED (demo reproducible extremo a extremo con evidencia guardada).
Ninguna propiedad se marca DEMONSTRATED sólo porque existe el código.

## Amenazas y estado (2026-12-02)

| # | Amenaza | Control | Evidencia |
|---|---|---|---|
| T1 | Acceso cruzado entre usuarios a contratos/entregas | `partyRole` en cada lectura/escritura; 404 sin filtrar existencia | VERIFIED `security.test.ts › isolation` |
| T2 | Suplantación de proveedor (ofertar/entregar por otro) | `actsForProvider`; tokens de agente ligados a un único proveedor | VERIFIED `› impersonation`, `› agent tokens` |
| T3 | Modificación unilateral del contrato | versiones inmutables (trigger), firma por hash, activación sólo con ambas firmas | VERIFIED `› contract tamper` |
| T4 | Alteración de importe o beneficiario | beneficiario/partes no enmendables; importe sólo vía nueva versión firmada por ambos | VERIFIED `› contract tamper` |
| T5 | Doble adjudicación por carrera | `UPDATE … WHERE status='OPEN'` en transacción IMMEDIATE | VERIFIED `› race` (en proceso; multi-proceso: HYPOTHESIS) |
| T6 | Encargos duplicados por reintento | `Idempotency-Key` por usuario con hash de petición | VERIFIED `› duplicate task` |
| T7 | Agente firma, acepta o adjudica | `HUMAN_ONLY` al emitir y al usar | VERIFIED `› agent tokens` |
| T8 | Proveedor aprueba su propio trabajo | sólo BUYER decide; DETERMINISTIC lo decide el servidor | VERIFIED `slice.test.ts › DETERMINISTIC` |
| T9 | Proveedor cambia las pruebas de aceptación | validadores dentro de los términos firmados | VERIFIED (por construcción + `› contract tamper`) |
| T10 | Comprador oferta en su propio encargo | comprobación operador ≠ comprador | VERIFIED `› self-dealing` |
| T11 | Entregable malicioso (XSS, path traversal, prompt injection) | contenido inerte, nombre sin separadores, UI con `textContent` | VERIFIED `› deliverables are inert`; XSS en UI: OBSERVED (Chrome headless) |
| T12 | Manipulación del registro de auditoría | triggers + cadena de hashes | VERIFIED `› audit chain` |
| T13 | Tokens robados/revocados | sólo hash en base; revocación inmediata | VERIFIED `› agent tokens` (revocación) |
| T14 | Webhook falso o alterado | Standard Webhooks, tolerancia 5 min, comparación en tiempo constante | VERIFIED `webhooks.test.ts` (vector de la spec) |
| T15 | Repetición de webhooks | dedupe por `webhook-id` + PK de `transaction_id` (el mismo evento con otro `webhook-id` tampoco cuenta doble) | VERIFIED `payments.test.ts › webhook replay` |
| T16 | Confirmación de pago falsa (cliente/agente dice "ya pagué") | sólo webhook firmado + `GET /transaction` PAID + transacción listada bajo nuestro QR; ninguna ruta acepta estados del cliente | VERIFIED `› forged…`, `› correctly signed webhook still cannot…`, `› no route lets a party…` (con pey fixture; contra pey real: NOT_DEMONSTRATED) |
| T17 | Prompt injection contra evaluador IA | el evaluador sólo produce un informe; ninguna herramienta suya cambia estado | HYPOTHESIS (fase 3/4) |
| T18 | Ejecución en la máquina del proveedor sin consentimiento | grants humanos ligados a `contract_id`+`terms_hash`, expiración, revocación; RAE nunca lanza agentes | HYPOTHESIS (fase 3) |
| T19 | Doble liberación de escrow simulado | idempotencia + invariante contable | HYPOTHESIS (fase 4) |
| T20a | Mezcla de registros de pago reales y fixture | base fijada a un modo (`settings.payments_mode`), columna `live`, banner por modo | VERIFIED `› real and fixture records cannot share a database` |
| T20 | Mezcla de fondos reales y simulados (escrow) | base de datos separada, ids `sim_`, sin rutas compartidas | HYPOTHESIS (fase 4) |
| T24 | Cobro a favor de terceros (prohibido por pey §3.3) / cuenta concentradora | `payoutRoute`: sólo titular de la cuenta o modelo §5.4 autorizado con cuenta propia ACTIVE | VERIFIED `› payment gates` |
| T25 | Segundo QR por reintento tras respuesta perdida (doble cobro) | estado `UNKNOWN` bloquea otro QR hasta expirar; adopción por metadata | VERIFIED `› pey failures` |
| T26 | Pago doble o de importe distinto al mismo QR | `EXTRA` + `payment_anomalies`, una sola `SETTLEMENT` por solicitud (índice único) | VERIFIED `› webhook replay…`, `› wrong amount` |
| T27 | Retención de datos bancarios del pagador | sólo hash del cuerpo del webhook | VERIFIED `› webhook stores only a hash` |
| T21 | Identidad falsa (no hay KYC) | fuera del MVP; sign-up sólo con `ISYMARKET_DEV_SIGNUP=1` | RIESGO ABIERTO |
| T22 | Abuso/spam de encargos | sin rate limiting todavía | RIESGO ABIERTO |
| T23 | Secretos de pey filtrados | sólo variables de entorno; `pey_live_check` no imprime la key; la imagen Docker no los incluye | OBSERVED (revisión de código); sin prueba automatizada |

## Autorización de ejecución (fase 3, diseño)

Aceptar un encargo comercialmente ≠ autorizar acceso al sistema. Un **grant** es una fila separada:
`{grant_id, contract_id, terms_hash, operator_user_id, worker_id, capabilities[], workspace, network: none|allowlist, cpu/mem/disk/time limits, expires_at, revoked_at}`.
- Lo crea sólo el operador humano del proveedor, en la web (scope `HUMAN_ONLY`).
- Queda inválido si cambia la versión activa del contrato (hash distinto) o vence.
- El worker de demostración lo consulta antes de cada paso; el aislamiento (workspace por encargo, sin red, sin credenciales personales, límites de cgroup) lo aplica el runtime, no el modelo.
- No existe ninguna herramienta pública de ejecución arbitraria.
