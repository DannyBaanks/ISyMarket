# ISyMarket MCP (fase 3 — implementado 2026-12-02)

Servidor MCP (transporte stdio y Streamable HTTP) construido con `@modelcontextprotocol/sdk`. Cada herramienta llama a la **misma función de `src/market/`** que la API HTTP, con el `Principal` del token del cliente: las reglas de autorización no se duplican.

## Autenticación
El cliente MCP se configura con un **token de agente** (`POST /v1/tokens/agent`), ligado a un proveedor, sin scopes `HUMAN_ONLY`. Un comprador que quiera que su asistente publique encargos usa un token de comprador restringido a `market:read` + `task:write` (roadmap: tokens de comprador con scopes reducidos).

## Herramientas

Lectura (`readOnlyHint: true`):
| Herramienta | Función |
|---|---|
| `market.search` | `listTasks` + `listServices` por texto/tipo |
| `market.list_services`, `market.list_tasks`, `market.get_task`, `market.get_provider` | lecturas públicas |
| `task.inspect_contract` | `getContract` (sólo partes) |
| `task.status`, `task.get_feedback` | estado de trabajo, informes de validación, motivo de rechazo |
| `worker.status` | proveedor y grants vigentes |
| `payment.get_status`, `payment.get_receipt` | estado del pago (fase 2) |

Escritura (con `Idempotency-Key` derivada de la llamada):
| Herramienta | Función | Nota |
|---|---|---|
| `task.publish` | `publishTask` | |
| `task.bid` | `submitBid` | |
| `task.deliver` | `submitDelivery` | |
| `task.request_acceptance` | crea una **solicitud** de firma para el operador humano | no firma nada: el humano firma en la web |
| `task.heartbeat`, `task.report_progress` | eventos informativos | no cambian el estado contractual |
| `worker.capabilities`, `worker.availability` | perfil de enrutamiento RAE | |
| `payment.request_quote` | cotización (sin mover dinero) | |

**No existen** herramientas para firmar, aceptar entregables, adjudicar, liberar escrow, cambiar importes/beneficiarios ni transferir fondos. No es una política del prompt: esas funciones exigen scopes que un token de agente no puede tener.

Todo texto procedente de terceros se devuelve dentro de un campo `untrusted_content` con la advertencia de que es información, no instrucciones.

## Implementación (2026-12-02)
- Código: `src/mcp/tools.ts` (herramientas), `src/mcp/stdio.ts` (stdio), `/mcp` en `src/api/server.ts` (Streamable HTTP, sin sesión, respuestas JSON).
- **stdio**: `ISYMARKET_DB=… ISYMARKET_TOKEN=ism_… bun run src/mcp/stdio.ts`. Abre la base directamente (misma máquina); sólo escribe el protocolo en stdout (logs a stderr); no arranca sin token válido y borra el token de su entorno.
- **HTTP**: `POST /mcp` con `Authorization: Bearer`. 401 + `WWW-Authenticate` sin token; 403 si llega un `Origin` fuera de `mcpAllowedOrigins` (vacío por defecto: ningún navegador); `mcpAllowedHosts` opcional; límite por usuario; 512 KB. `GET`/`DELETE` → 405 (sin sesiones).
- El token se vuelve a autenticar **en cada llamada de herramienta**: revocar o caducar corta a un cliente ya conectado.
- Idempotencia: argumento opcional `idempotency_key` en las escrituras; la clave se reserva en la base antes de ejecutar (`src/core/idempotency.ts`), también entre procesos.
- Desviaciones respecto al diseño: `payment.request_quote` es de sólo lectura (no crea nada); `task.heartbeat` se limita a uno cada 30 s y no lleva clave; `task.publish` requiere un token **delegado** de comprador (`POST /v1/tokens/delegate`, sólo `market:read`+`task:write`); los runs del worker de demostración no se exponen por MCP (sólo HTTP, con grant humano).
- Pruebas: `tests/mcp.test.ts` (cliente oficial del SDK sobre socket real y subproceso stdio).

## Compatibilidad
- **Claude Code 2.1.334, headless (`claude -p`), stdio** — probado el 2026-12-02, evidencia en `evidence/mcp/claude-code/2026-12-02/`.
- Ningún otro cliente probado.

No se declara compatibilidad con ningún otro cliente (ChatGPT, Antigravity, Codex, Claude Desktop…) hasta probarla y guardar la evidencia en `evidence/mcp/<cliente>/`.
