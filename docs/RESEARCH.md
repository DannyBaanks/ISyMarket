# Investigación inicial (Fase 0) — 2026-12-02

Fuentes leídas el 2026-12-02. Todo lo que no aparece aquí con fuente se trata como **no documentado**.
Snapshot del OpenAPI de Pey: `docs/pey-openapi.snapshot.json`
(sha256 `568e0255f334cbf8e4830324b2301e7c0d37158d90cf3a7bb8d839dd0f345c5a`, 148 508 bytes).

## 1. Hackatón México 2026 (reglas)

| Hecho | Fuente |
|---|---|
| Postulación cierra **10 dic 2026 23:59** (CDMX) | hackatonmexico.com/reglas §5.4 |
| Entrega cierra **12 dic 2026 23:59**, sin entregas tardías | /reglas §10 |
| Resultados **14 dic 2026** | /reglas §11, portada |
| Periodo de construcción desde el 14 nov 2026; la integración con pey y la parte sustancial deben construirse en ese periodo | /reglas §2, §6.5, §9.1 |
| **Obligatorio:** integrar el API de pey de forma funcional y demostrable: generar al menos un mensaje de cobro CoDi (QR, push o link) y reaccionar a su resultado (p. ej. webhooks). Integración decorativa o simulada no cuenta | /reglas §6.2 |
| **Obligatorio:** funcionar en el ambiente productivo | /reglas §6.3 |
| Acceso productivo: persona moral o persona física con actividad empresarial, razón social y CLABE a su nombre, validación de pey; sin garantía de aprobación antes del cierre; por orden de llegada | /reglas §8.2 |
| Cobrar dinero real es opcional y bajo responsabilidad del equipo | /reglas §6.4 |
| Credenciales: de un integrante adulto (Integradora), nunca en repos públicos ni en código cliente | /reglas §8.1, §8.6 |
| Prohibido competir con el API (revender acceso, construir infraestructura de mensajes de cobro CoDi). Permitidos POS, e-commerce, sistemas de gestión que integren el API | /reglas §7.4 |
| Nombre no puede sugerir producto oficial de pey o Banxico | /reglas §6.8 |
| Entregables: descripción ≤500 palabras, **demo pública**, **video ≤3 min** con un cobro CoDi completo, repo opcional, declaración de componentes previos/terceros, instrucciones de prueba ≤1000 palabras, lista de integrantes | /reglas §10.1 |
| Criterios: Uso de CoDi y API de pey 30 %, Impacto 25 %, Ejecución técnica 15 %, Experiencia/diseño 15 %, Originalidad 15 % | /reglas §11.2 |
| Propiedad intelectual: del equipo; licencia de difusión no exclusiva a organizadores (excluye código) | /reglas §12 |
| Dudas de zona gris a legal@pey.mx antes del cierre de postulación; la respuesta escrita es vinculante | /reglas §7.7 |

No leído: secciones 12 (final) a 18 de /reglas (sólo resumen automático), Documento de Premios.

## 2. API de pey

| Hecho | Fuente |
|---|---|
| Producción `https://api.pey.mx`; **no hay sandbox** ("Pruebas: Próximamente") | docs.pey.mx, openapi.json |
| Auth: `Authorization: Bearer <api-key>`; la key se liga a una cuenta de cobro `codi` y/o `stripe` | openapi.json `securitySchemes`, /docs/tutorials/getting-started/create-an-api-key/ |
| `POST /codi/qr`: `amount` (req, 0 = monto libre), `concept` ≤40, `expiration` s (0 = nunca; si se fija ≥360), `numRef` `^[0-9]{1,7}$`, `generateImage`, `bankAccountId` (cuenta con `codiStatus: ACTIVE`; si se omite, va a la cuenta CoDi de la API key), `metadata` (≤50 pares escalares). Respuesta 201: `id` (IDC de Banxico), `qrString`, `qrImage` | openapi.json |
| `POST /codi/pn` (push al celular): `amount` (0 < x ≤ 1 000 000), `phoneNumber` 10 dígitos, `expiration` ≥360, `bankAccountId`, `metadata`. Respuesta: `transactionId` (ULID), `codiId` | openapi.json |
| `POST /bank-account`: `alias`, `name`, `clabe` (18 díg.), `entity` BUSINESS/PERSON, `taxId`. `codiStatus` PENDING → PROCESSING → ACTIVE/ERROR; activación **hasta 5 días hábiles** | openapi.json |
| `GET /transaction/{id}`: `status` **PENDING / PAID**, `amount`, `amountBreakdown{base,tip,fee}`, `paymentMethod` CARD/CODI, `payableType` PAYMENT_LINK/API_CODI_QR/API_CODI_PN, `payableId`, `datePaid`, `metadata` | openapi.json |
| `GET /transaction/codi/qr/{id}` (paginado, `nextToken`), `GET /transaction/api-key`, `GET /transaction/bank-account/{id}` | openapi.json |
| Payment links: `POST /payment-link/create` (`amount`, `successUrl`, `backUrl` https, `clientReferenceId`, `metadata`, `isMultiplePayments`) | openapi.json |
| Webhooks firmados con **Standard Webhooks** (`webhook-id`, `webhook-signature: v1,…`); `webhook-id` sirve como clave de idempotencia; un webhook por API key; secreto `whsec_…` rotable | /docs/webhooks/introduction/, /docs/tutorials/getting-started/set-up-webhooks/ |
| Evento `codi.qr.payment_received`: `amount`, `apiKeyId`, `bankAccountId`, `codiQrId`, `concept`, `datePaid`, `metadata`, `numRef`, `transactionId`. **Un QR puede pagarse más de una vez hasta que expira** | /docs/webhooks/codi/qr/ |
| Errores `{error:{message,type,requestId}}`; 429 `CALL_LIMIT_REACHED` | openapi.json |

**No documentado** (no presuponer): idempotencia de peticiones; política de reintentos de webhooks; tolerancia de timestamp; cuotas de rate limit; reglas sobre registrar CLABEs de terceros bajo una API key; custodia o dispersión a terceros; montos máximos de QR.
No leído todavía: /docs/webhooks/codi/pn/, /docs/webhooks/payment-link/status-update/, /docs/webhooks/bank-account/updated/, /docs/types/, términos del API (pey.mx/legal/terminos-api).

## 3. Ecosistema ISyCo

| Componente | Estado / uso en ISyMarket |
|---|---|
| ISyMCP (`~/Development/ISyCo Git/ISyMCP`, Bun + TS, `@modelcontextprotocol/sdk` 1.32.2, zod) | Referencia de stack y del SDK MCP para la fase 3. No se importa código: ISyMarket no depende del ecosistema privado |
| ISyMem (`isymem`) | Memoria de desarrollo de los agentes, no runtime del producto |
| REA/RAE | En ISyCo, REA es un MCP de ingeniería inversa; no hay un motor de eventos "RAE" reutilizable. RAE.ISyMarket se implementa desde cero (SSE + reglas) |

## 4. Consecuencias de diseño

1. **Ruta crítica humana:** el acceso productivo a pey exige validación de una persona moral o persona física con actividad empresarial y no está garantizado antes del 12 dic. Pedirlo ya.
2. **Sin sandbox:** toda prueba real es en producción (montos de $0.01 MXN según la documentación). Requiere autorización explícita del operador por cada cobro real.
3. **No custodia:** `bankAccountId` permite que el cobro llegue directo a la CLABE del proveedor. Si registrar CLABEs de terceros bajo la API key de la plataforma está permitido es una **pregunta abierta para legal@pey.mx** (§7.7). Plan B: en la demo, el proveedor cobrado es la propia cuenta de la Integradora.
4. **Confirmación de pago = webhook verificado + consulta `GET /transaction/{id}` con `status: PAID`**, nunca la palabra de un cliente, trabajador o agente.
5. **QR multi-pago:** un QR puede pagarse varias veces; hay que fijar `amount`, poner `expiration`, y tratar pagos extra como anomalía auditable.

## 5. Lecturas adicionales (2026-12-02, fase 2)

| Hecho | Fuente |
|---|---|
| Webhook push: `type: "codi.pn.payment_received"`, campos `amount`, `apiKeyId`, `bankAccountId`, `concept`, `datePaid`, `metadata`, `numRef`, `transactionId`. Payload plano, sin `data` | docs.pey.mx/docs/webhooks/codi/pn/ |
| Webhook QR: cada pago del mismo QR envía su propio evento con `transactionId` distinto | /docs/webhooks/codi/qr/ |
| `metadata` del webhook incluye datos del pagador (`clabe`, `bankCode`, `trackingKey`) y nuestra metadata bajo `externalMetadata` | ejemplos en /docs/webhooks/codi/qr/ y /pn/ |
| `bank.account.updated`: sólo al pasar a `ACTIVE`; campos `bankAccountId`, `name`, `ownerType`, `ownerId`, `taxId`, `codiStatus`, `clabe`, `entity` | /docs/webhooks/bank-account/updated/ |
| `GET /transaction/:id`: 404 si no existe o es de otra API key; «un QR CoDi no es una transacción» | /docs/api/get-transaction/ |
| Ejemplo oficial de verificación responde 200 si es válido y 500 si no | /docs/webhooks/introduction/ |
| **Términos del API** (13 oct 2026): Koshi es proveedor tecnológico, no custodia fondos (§2.3, §2.4); prohibido cobrar a favor de cuentas de terceros salvo autorización escrita bajo §5.4 (§3.3); prohibido actuar como intermediario/agregador/dispersor (§5.2(d)); §5.4 permite plataformas cuyos comercios se registran, validan y cobran en cuentas propias, prohibida la cuenta concentradora; §3.8 proveedor tecnológico con credenciales de la Integradora | pey.mx/legal/terminos-api (cláusulas ≥12.3 y anexos sólo en resumen) |
| No documentado: nombres de `webhook-timestamp`/`webhook-signature` en pey, reintentos, `payableId` | — |
| `/docs/types/` devuelve 404 | — |

## 6. Observado contra api.pey.mx real (2026-12-02, sin credenciales)
- `GET /transaction/api-key` con `Authorization: Bearer <key inválida>` → **403**, cuerpo sin `error.type` de pey (probablemente el authorizer del gateway). OBSERVED con `scripts/pey_live_check.ts`.
- `POST /codi/qr` sin cabecera `Authorization` → **401**. OBSERVED con curl.
- Consecuencia: `HttpPeyClient` clasifica 401/403 como `REJECTED` (cobro `FAILED`, reintentable), no como resultado incierto.
