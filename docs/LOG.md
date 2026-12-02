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
