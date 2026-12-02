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
