# ISyMarket MCP (fase 3 — diseño)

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

## Compatibilidad
No se declara compatibilidad con ningún cliente (Claude, ChatGPT, Antigravity, Codex…) hasta probarla y guardar la evidencia en `evidence/mcp/<cliente>/`.
