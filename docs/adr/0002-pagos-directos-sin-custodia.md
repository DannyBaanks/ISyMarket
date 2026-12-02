# ADR-0002 — Pagos CoDi directos al beneficiario, sin custodia

- Estado: PROPUESTO (pendiente de respuesta de legal@pey.mx y de acceso productivo)
- Reversibilidad: media (cambia el flujo de cobro, no el modelo de contratos)

## Contexto
El brief prohíbe custodiar fondos ajenos y usar cuentas personales como concentradoras. pey liquida "a tu cuenta bancaria" y su `POST /codi/qr` acepta `bankAccountId` de una cuenta registrada y `ACTIVE` bajo la API key (ver `docs/RESEARCH.md` §2).

## Decisión
1. El contrato fija `beneficiary` y `amount`; son **no enmendables** (se rechaza en `amendContract`).
2. Un cobro sólo se crea cuando `work_status = ACCEPTED` (modalidad del contrato `DIRECT_CODI_TO_BENEFICIARY_AFTER_ACCEPTANCE`).
3. El cobro es un `POST /codi/qr` (o `/codi/pn`) con `amount` fijo = importe del contrato, `expiration` ≥ 360 s, `bankAccountId` = cuenta del proveedor y `metadata` = `{contract_id, version, terms_hash}`. El dinero va del banco del comprador a la CLABE del proveedor; ISyMarket nunca lo recibe.
4. **Confirmación:** sólo un webhook `codi.qr.payment_received` con firma Standard Webhooks válida, deduplicado por `webhook-id`, y luego `GET /transaction/{transactionId}` con `status = PAID`, `amount` igual al contrato y `payableId` igual a nuestro QR. Hasta entonces el pago está `AWAITING_BANK`.
5. Una solicitud de cobro abierta por versión de contrato (restricción `UNIQUE`). Pagos adicionales al mismo QR se registran como anomalía, no como saldo.

## Preguntas abiertas (bloquean producción, no el desarrollo)
- ¿Puede la plataforma registrar CLABEs de proveedores (terceros) bajo su API key? Enviar a legal@pey.mx antes del 10 dic (/reglas §7.7).
- Si no: el proveedor usa su propia API key (onboarding pey propio) y ISyMarket sólo orquesta; o la demo A usa la cuenta de la Integradora como proveedor.

## Consecuencias
- No hay saldos, ni retiros, ni reembolsos reales dentro de ISyMarket. El escrow es exclusivamente simulado (ver `docs/ESCROW.md`).
