# Pagos reales: pey / CoDi (fase 2)

Decisión: ADR-0002 (directo al beneficiario, sin custodia). Hechos del API: `docs/RESEARCH.md` §2.

## Estado actual (2026-12-02)
- IMPLEMENTADO y VERIFICADO: verificación de firmas Standard Webhooks (`src/payments/standard_webhooks.ts`, vector de la especificación).
- PENDIENTE: cliente pey, tabla `payment_requests`, endpoint de webhooks, reconciliación.
- BLOQUEADO POR HUMANO: acceso productivo de pey (persona moral o física con actividad empresarial + CLABE + validación; /reglas §8.2). No hay sandbox.

## Flujo
1. Contrato con `work_status = ACCEPTED` ⇒ el comprador pulsa «Pagar con CoDi».
2. El servidor inserta `payment_requests(contract_id, version, amount_cents, status='CREATING')` (UNIQUE por versión) **antes** de llamar a pey.
3. `POST https://api.pey.mx/codi/qr` con `amount` = importe del contrato en pesos, `concept` ≤40 caracteres, `expiration: 900`, `numRef` (7 dígitos derivados de la solicitud), `bankAccountId` del beneficiario, `metadata: {contract_id, version, terms_hash}`. Guarda `id` (IDC) y `qrString` ⇒ `REQUESTED`.
4. El comprador escanea con su app bancaria. ISyMarket muestra «esperando confirmación del banco», nunca «pagado».
5. `POST /v1/webhooks/pey`: lee el cuerpo **crudo**, verifica firma, rechaza `webhook-id` repetido (tabla `webhook_receipts` UNIQUE), localiza la solicitud por `codiQrId`.
6. `GET /transaction/{transactionId}`: exige `status = PAID`, `paymentMethod = CODI`, `payableType = API_CODI_QR`, `payableId` = IDC, `amountBreakdown.base` = importe. Sólo entonces `CONFIRMED` y el contrato pasa a `CLOSED`.
7. Pagos adicionales al mismo QR (pey lo permite hasta que expira) ⇒ `payment_anomalies`, visible en el panel; nunca un saldo.
8. Si se pierde la respuesta del paso 3: la solicitud queda `CREATING`; un reintento consulta `GET /transaction/api-key` buscando la `metadata` antes de crear otro QR. (pey no documenta idempotencia de peticiones.)

## Secretos
`PEY_API_KEY`, `PEY_WEBHOOK_SECRET` sólo como variables de entorno del servidor. Nunca en el repo, logs, ISyMem, respuestas MCP ni el cliente web (/reglas §8.6). Ningún modelo pide ni ve credenciales bancarias.

## Pruebas
- Unitarias con webhooks sintéticos firmados localmente: firma inválida, repetición, monto distinto, `status = PENDING`, QR desconocido, pago doble.
- Real: un cobro de $0.01–$1.00 MXN en producción **sólo con autorización explícita del operador**, registrado en `evidence/payments/`.
