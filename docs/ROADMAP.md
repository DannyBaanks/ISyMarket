# Roadmap

Cada fase termina con algo comprobable (pruebas + evidencia en `evidence/`) antes de ampliar el alcance.
Orden ajustado al reglamento: el 30 % de la nota es el uso de CoDi/pey, así que la fase 2 va antes que todo lo demás.

| Fase | Contenido | Estado (2026-12-02) |
|---|---|---|
| 0 | Investigación, ADR, arquitectura, amenazas, contratos API/MCP | HECHO |
| 1 | Identidad, proveedores, servicios, encargos, ofertas, contratos versionados, entregas, aceptación, web mínima | HECHO — 18 pruebas, E2E HTTP PASS |
| 2 | Cliente pey, `payment_requests`, webhooks con dedupe, reconciliación `GET /transaction`, recibos, pantalla de cobro con QR | HECHO en fixture (33 pruebas, E2E HTTP y UI PASS); **cobro real pendiente de acceso pey + autorización** |
| 2b | Despliegue público HTTPS para el webhook, `pey_live_check`, primer cobro real ≤ $1 | SIGUIENTE (humano: credenciales) |
| 3 | MCP (stdio + HTTP), perfiles RAE, SSE con `Last-Event-ID`, daemon local, grants de ejecución, worker aislado de demo | HECHO salvo daemon local (el servidor stdio cubre el uso local) — MCP E2E en ambos transportes; cliente real Claude Code; matriz S01–S15 en `evidence/security/2026-12-02/` |
| 4 | MockEscrowProvider (base separada), panel de intermediación, disputas, evaluador IA sin autoridad, pruebas de invariantes | |
| 5 | E2E de las 3 demos, auditoría de seguridad, despliegue público, video, descripción, instrucciones | |

## Registrado, fuera del MVP
Proveedores híbridos; reputación (sólo conteos verificables al inicio); KYC; rate limiting; adjuntos binarios con almacenamiento de objetos; Postgres/multi-nodo; tokens de comprador con scopes reducidos; notificaciones por correo; push web; i18n.

## Explícitamente fuera (brief §19)
Custodia real, préstamos, criptomonedas, tokens propios, transferencias arbitrarias, ejecución remota sin autorización, blockchain, dependencia obligatoria de ISyCo.
