# Arquitectura — ISyMarket v0.1

## Módulos (monolito modular, ADR-0001)

| Módulo | Ruta | Responsabilidad | Estado |
|---|---|---|---|
| Core | `src/core/` | SQLite + esquema, cadena de auditoría, tokens/scopes, utilidades | IMPLEMENTADO |
| Identidad | `src/market/identity.ts` | usuarios, tokens humanos, tokens de agente restringidos | IMPLEMENTADO (sin KYC) |
| Catálogo | `src/market/catalog.ts` | proveedores HUMAN/COMPUTE/AGENT, servicios | IMPLEMENTADO |
| Encargos | `src/market/tasks.ts` | publicación, ofertas, adjudicación | IMPLEMENTADO |
| Motor de contratos | `src/market/contracts.ts` | versiones inmutables con hash, firmas, enmiendas, cancelación | IMPLEMENTADO |
| Motor de validación | `src/market/validators.ts`, `delivery.ts` | entregas inertes, validadores deterministas, decisión humana | IMPLEMENTADO |
| API pública | `src/api/server.ts` | HTTP JSON, idempotencia, errores tipados | IMPLEMENTADO |
| Web/PWA | `src/web/` | cliente sin build, CSP estricta, todo el contenido como texto | IMPLEMENTADO (mínimo) |
| Adaptador pey/CoDi | `src/payments/` | verificador Standard Webhooks | PARCIAL (fase 2) |
| ISyMarket MCP | `src/mcp/` | herramientas sobre las mismas funciones de mercado | DISEÑADO (`docs/MCP.md`) |
| RAE.ISyMarket | `src/rae/` | matching determinista + SSE con reanudación | DISEÑADO (abajo) |
| Autorización de ejecución | `src/market/grants.ts` | grants humanos ligados a contrato/versión, revocables | DISEÑADO (`THREAT_MODEL.md`) |
| Escrow simulado | `src/payments/mock_escrow.ts` | `MockEscrowProvider`, base separada | DISEÑADO (`docs/ESCROW.md`) |
| Intermediación | `src/web/` + API | panel de disputas | DISEÑADO |
| Reputación | — | sólo conteos verificables (entregas aceptadas) | ROADMAP |

Regla de dependencias: `api`, `mcp` y `rae` dependen de `market`; `market` depende de `core`; `payments` depende de `core` y lee el estado del contrato, nunca al revés. Ningún módulo de `market` llama a un modelo de IA.

## Principales (quién actúa)

- **Token humano**: todos los scopes. Es el único que puede `award:write`, `contract:sign`, `acceptance:write`, `provider:write`, `token:write` (`HUMAN_ONLY` en `src/core/auth.ts`).
- **Token de agente**: lo emite un humano para *un* proveedor que opera. Puede leer, ofertar y entregar por ese proveedor. Nunca firma, acepta, adjudica ni emite tokens (comprobado dos veces: al emitir y en cada `requireScope`).
- **`system:validator`**: el servidor, cuando el contrato es `DETERMINISTIC`.

## Máquinas de estado

```
Encargo:   OPEN ──award──▶ AWARDED            OPEN ──cancel──▶ CANCELLED (roadmap)
Oferta:    SUBMITTED ──▶ SELECTED | REJECTED | WITHDRAWN
Contrato:  PROPOSED ──ambas firmas de vN──▶ ACTIVE ──(pago confirmado, fase 2)──▶ CLOSED
           PROPOSED|ACTIVE ──cancel sin entregas──▶ CANCELLED
           ACTIVE ──disputa (fase 4)──▶ DISPUTED
Trabajo:   NOT_STARTED ──entrega──▶ DELIVERED ──acepta──▶ ACCEPTED
                                    DELIVERED ──rechaza──▶ REJECTED ──entrega──▶ DELIVERED
Entrega:   PENDING_REVIEW ──▶ ACCEPTED | REJECTED   (decisión única, tabla acceptance_decisions UNIQUE)
Pago (fase 2): NONE ──acceptance──▶ REQUESTED ──webhook verificado──▶ AWAITING_BANK ──GET /transaction PAID──▶ CONFIRMED
                                    REQUESTED ──expira──▶ EXPIRED ──▶ (nuevo REQUESTED)
```

Entrega, aceptación y liquidación son tres hechos distintos con tres tablas distintas. `ACCEPTED` no implica pagado; `CLOSED` exige ambos.

## Versiones de contrato

- Los términos son JSON canónico (claves ordenadas). `terms_hash = sha256(canonical(terms))`; cualquiera puede recomputarlo.
- Cada versión guarda `previous_terms_hash` → cadena de versiones.
- Una versión sólo se activa cuando **ambas** partes firman esa versión exacta por su hash. Firmar una versión que no es la última → `STALE_VERSION`. Hash distinto → `TERMS_MISMATCH`.
- `contract_versions` tiene trigger de inmutabilidad. Partes, beneficiario y proveedor no son enmendables.
- Entregas y decisiones guardan `contract_version` y `terms_hash` de la versión activa en ese momento; la decisión del comprador debe citar ese hash.

## Auditoría

`events` es append-only (triggers) y encadenado: `hash = sha256(prev_hash ‖ canonical(evento))`. `GET /v1/audit/verify` recomputa la cadena; un cambio directo en la base (incluso quitando el trigger) se detecta (`tests/security.test.ts`).

## RAE.ISyMarket (fase 3, diseño)

- Cada proveedor registra un **perfil de enrutamiento**: capacidades, `provider_kind`, presupuesto mínimo, horario, concurrencia máxima, canales.
- Al publicarse un encargo, una función **determinista** (sin IA) calcula los proveedores compatibles y escribe filas en `notifications` (`id` monotónico, `provider_id`, `task_id`, `reason`).
- **Clientes locales:** `GET /v1/rae/stream` (SSE) con `Last-Event-ID`; el servidor reenvía todo lo posterior a ese id → reconexión sin pérdidas; el daemon guarda el último id aplicado en disco y deduplica por id → sin duplicados. El daemon no lanza ningún modelo: muestra la notificación y el operador decide abrir su agente, que inspecciona el encargo por MCP.
- **Clientes en la nube:** correo, notificación web y webhooks salientes firmados (Standard Webhooks, el mismo esquema que pey). Un correo no despierta a un asistente; el asistente consulta por MCP cuando su usuario se lo pide.
- Una oportunidad es **información**, nunca una instrucción. El payload contiene ids y metadatos; el texto del comprador viaja marcado como no confiable.

Se elige SSE frente a WebSocket: unidireccional (es lo que se necesita), reanudación estándar con `Last-Event-ID`, funciona sobre HTTP/1.1 y proxies sin configuración especial.
