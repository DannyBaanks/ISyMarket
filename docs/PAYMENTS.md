# Pagos reales: pey / CoDi (fase 2)

Decisión: ADR-0002. Hechos del API y de los términos: `docs/RESEARCH.md` §2 y §5.

## Estado (2026-12-02)

| Pieza | Estado |
|---|---|
| Cliente HTTP pey (`src/payments/pey_client.ts`): `POST /codi/qr`, `POST /codi/pn`, `GET /transaction/{id}`, `GET /transaction/codi/qr/{IDC}` | IMPLEMENTADO; **nunca ejecutado contra producción** (sin credenciales) |
| Flujo de cobro, webhooks, conciliación, recibos (`src/payments/payments.ts`) | VERIFIED con pey fixture (33 pruebas) |
| Verificador Standard Webhooks | VERIFIED contra el vector de la spec y contra la librería oficial `standardwebhooks` 1.3.0 en ambas direcciones |
| E2E HTTP en fixture (`scripts/demo_payment_fixture.ts`) | PASS, evidencia en `evidence/phase2_payment_fixture/` |
| UI de cobro en Chrome (`scripts/ui_payment_check.ts`) | PASS, capturas en `evidence/phase2_ui/` |
| Cobro real en producción | [2026-12-07, QR por $0.01 MXN](../evidence/golive_20261207/RESULTADO.md) en cuenta propia de la Integradora. Cobro real para otro comercio pendiente de demostración. |

## Rutas de cobro permitidas (términos del API de pey)
- §3.3: prohibido generar mensajes de cobro a favor de cuentas de terceros sin autorización previa y por escrito.
- §5.2(d): prohibido actuar como intermediario, agregador o dispersor.
- §5.4: el modelo de plataforma se permite si cada comercio se registra y valida y cobra en cuentas de su titularidad; prohibida la cuenta concentradora.

El servidor aplica esto en `payoutRoute`:
| Ruta | Condición | Destino del dinero |
|---|---|---|
| `OWN_ACCOUNT` | el beneficiario del contrato es el usuario `PEY_ACCOUNT_OWNER_HANDLE` (titular de la cuenta pey) | la cuenta CoDi ligada a la API key |
| `PLATFORM_5_4` | autorización escrita, cuenta `ACTIVE` y prueba vigente que liga nombre legal, RFC, tipo de entidad y huella de CLABE de Pey con el KYC verificado por el operador de la plataforma | `bankAccountId` exacto incluido en esa prueba |
| cualquier otra | — | **rechazado** `409 PAYOUT_NOT_ELIGIBLE` |

`ACTIVE` sólo demuestra que la cuenta puede recibir CoDi; nunca demuestra titularidad. En vivo,
`POST .../payout-account/refresh` consulta la cuenta completa a Pey y sólo marca `owner_verified`
cuando todos sus campos coinciden con `PEY_PROVIDER_KYC_JSON`. La base guarda una prueba SHA-256
ligada al proveedor, al `bankAccountId` y al KYC vigente, no la CLABE ni el RFC completos. Un ID de
cuenta introducido directamente queda sin verificar hasta superar la misma comparación. El modo
`fixture` conserva la simulación de §5.4 sin KYC porque nunca mueve dinero real.

Para la demo A del hackatón: el proveedor que cobra es la Integradora (ruta `OWN_ACCOUNT`).

## Flujo
1. Contrato `ACTIVE` con trabajo `ACCEPTED` → el comprador (token humano, scope `payment:write`) pide `QR` o `PN`.
2. Se inserta `payment_requests` en `CREATING` (índice único: un cobro abierto o confirmado por contrato) **antes** de llamar a pey. Si ya hay uno abierto, se devuelve ese: nunca un segundo QR.
3. `POST /codi/qr` con `amount` = importe del contrato, `concept` ≤ 40, `expiration` = 900 s (mín. 360), `numRef`, `generateImage: true`, `bankAccountId` sólo en ruta 5.4, `metadata` = `{payment_request_id, contract_id, contract_version, terms_hash}`.
   - 2xx → `REQUESTED`. 4xx → `FAILED` (se puede reintentar). Timeout o 5xx en la creación → `UNKNOWN`: bloquea otro QR hasta que expire, porque pey no documenta idempotencia y el primero pudo haberse creado.
4. `POST /v1/webhooks/pey` (cuerpo crudo): firma Standard Webhooks (tolerancia 5 min) → registro en `webhook_receipts` por `webhook-id` (sólo hash del cuerpo: el payload trae la CLABE del pagador y no la guardamos) → localizar la solicitud por `codiQrId` / `transactionId`, o por nuestra `metadata.payment_request_id` si estaba `UNKNOWN`.
5. Verificación con pey: `GET /transaction/{transactionId}` debe decir `PAID`, `CODI`, `payableType` correcto, MXN; para QR, la transacción debe aparecer en `GET /transaction/codi/qr/{IDC}` (no usamos `payableId`: no está documentado). Importe = `amountBreakdown.base` (o `amount`).
6. Resultado: `CONFIRMED` (+ contrato `CLOSED`), `PENDING` (→ `AWAITING_BANK`), `EXTRA` (segundo pago del mismo QR o importe distinto → `payment_anomalies`, nunca saldo), `REJECTED` (transacción inexistente o ajena → anomalía), `ALREADY` (ya contada).
7. Si pey no responde durante la verificación, el webhook contesta 500 y su recibo queda reintentable.
8. `POST /v1/payments/:id/refresh`: cualquiera de las partes pide al servidor que consulte a pey (webhook perdido). No acepta estados del cliente.
9. `GET /v1/payments/:id/receipt`: recibo canónico con `receipt_sha256`.

No existe ninguna ruta que marque un pago como hecho por declaración de una parte, un agente o un cliente (probado).

### Reintentos de contratos
Al reintentar tras el vencimiento, el servidor consulta a Pey con la referencia anterior disponible antes de poder generar otro cobro. Una liquidación exacta cierra el contrato, incluso si se perdió el webhook. Si la consulta falla, se devuelve `503 RECONCILIATION_PENDING` y se conserva el intento. Si sigue pendiente o sólo hay movimientos `EXTRA`, el intento vencido queda en `EXPIRED`. Se conserva el historial completo.

Un ingreso tardío de un intento vencido cuando ya hay otro abierto o confirmado queda en `EXTRA` con la anomalía `PAYMENT_AFTER_REPLACEMENT`. El operador debe conciliar esos ingresos con Pey antes de pedir otro pago. La aplicación no hace reembolsos automáticos.

## Pedidos de tienda y caja (Fase 4)
Las mismas reglas, aplicadas a `orders`/`order_payments` (`src/commerce/orders.ts`):
- El importe sale del servidor (precios de `site_products` copiados al pedido); el comprador no
  envía precios.
- Ruta de cobro: `payoutRoute` sobre el **dueño de la tienda**. Si no es el titular de la cuenta Pey
  (`PEY_ACCOUNT_OWNER_HANDLE`) ni tiene ruta §5.4 autorizada, no hay cobro (`409 PAYOUT_NOT_ELIGIBLE`).
- Métodos públicos: `QR` (`POST /codi/qr`) y `LINK` (tarjeta: `POST /payment-link/create`, sólo
  `OWN_ACCOUNT` y con URL pública https). `PN` (`POST /codi/pn`) requiere un comerciante autenticado
  con `payment:write` y se usa desde caja para enviar el push al celular del cliente; el token anónimo
  de un pedido no autoriza contactar un número.
- Pagado sólo con webhook firmado + `GET /transaction/{id}` `PAID` con importe exacto + (QR)
  transacción listada en `GET /transaction/codi/qr/{IDC}` o (LINK) `GET /payment-link/{id}` coherente.
  Webhook falso, importe distinto o segundo pago ⇒ nunca `PAID` (`tests/commerce.test.ts`).
- El mismo `POST /v1/webhooks/pey` atiende contratos y pedidos.

## Modos (`PEY_MODE`)
| Modo | Cliente | Uso |
|---|---|---|
| `off` (defecto) | — | `503 PAYMENTS_DISABLED` |
| `fixture` | `FixturePeyClient` en memoria, sigue la semántica documentada; QR rotulado «FIXTURE · NO ES COBRO REAL»; rutas `/v1/dev/fixture/payments/:id/pay` y `/v1/dev/fixture/orders/:id/pay` | ensayo y pruebas; nada se mueve |
| `live` | `HttpPeyClient` contra `https://api.pey.mx` | producción |

La base de datos queda **fijada** al primer modo que usa (`settings.payments_mode`): un servidor `live` no arranca sobre una base con registros `fixture` y viceversa. Cada fila lleva además `live` 0/1 y la UI muestra un banner por modo.

## Configuración en producción
```
PEY_MODE=live
PEY_API_KEY=…                 # sólo variable de entorno; nunca en repo, logs, ISyMem ni MCP
PEY_WEBHOOK_SECRET=whsec_…    # del portal pey, al registrar el webhook
PEY_ACCOUNT_OWNER_HANDLE=…    # handle ISyMarket de la Integradora (titular de la cuenta pey)
PEY_PLATFORM_AUTHORIZED_5_4=1 # sólo después de autorización escrita de pey/Koshi
PEY_PROVIDER_KYC_JSON='{"prv_…":{"legal_name":"…","tax_id":"…","entity":"PERSON","clabe":"…"}}'
PEY_QR_EXPIRATION_S=900
ISYMARKET_DB=/data/isymarket-live.sqlite   # base distinta de la de fixture
```
La entrada KYC se crea fuera del alcance del comerciante a partir de documentación verificada. Al
arrancar, la CLABE se valida y se reduce a SHA-256; el JSON completo permanece sólo en variables de
entorno. Cambiar cualquier campo invalida las pruebas guardadas hasta una nueva consulta a Pey.

1. `PEY_API_KEY=… bun run scripts/pey_live_check.ts`: **sólo lectura** (`GET /transaction/api-key`), confirma que la key autentica. No crea nada ni cobra.
2. Exponer `POST /v1/webhooks/pey` por HTTPS público (despliegue, o túnel `cloudflared` para la prueba) y registrar esa URL en el portal pey (un webhook por API key).
3. Registrar la cuenta y ejecutar `POST /v1/providers/:id/payout-account/refresh`; si falta un campo remoto o no coincide con el KYC, la ruta §5.4 falla cerrada.
4. Primer cobro real de $1.00 MXN o menos **sólo con autorización explícita del operador**, evidencia en `evidence/payments/`.

## No documentado por pey (riesgos)
Idempotencia de peticiones, política de reintentos de webhooks, nombres de cabeceras de firma (asumidos los de la spec Standard Webhooks; el ejemplo de pey sólo muestra `webhook-id` y `webhook-signature`), significado de `payableId`, cuotas de rate limit, montos máximos de QR. La página `/docs/types/` devuelve 404.
