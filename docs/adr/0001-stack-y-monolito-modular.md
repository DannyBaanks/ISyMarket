# ADR-0001 — Bun + TypeScript, monolito modular sobre SQLite

- Estado: ACEPTADO (2026-12-02)
- Reversibilidad: alta (módulos con contratos internos; SQL estándar)

## Contexto
Diez días hasta la entrega (12 dic 2026). Se necesita: API HTTP, web/PWA, servidor MCP, eventos en tiempo real (SSE), webhooks de pey, pruebas rápidas y un despliegue sencillo. La experiencia existente en ISyCo con servidores MCP está en Bun + TypeScript (ISyMCP).

## Decisión
- **Runtime:** Bun 1.4 + TypeScript estricto. `Bun.serve` para HTTP/SSE, `bun:sqlite` para persistencia, `bun test` para pruebas.
- **Cero dependencias de runtime en el núcleo** (fase 1). La validación de entradas es un helper propio; Standard Webhooks se implementa en ~40 líneas y se prueba contra el vector de la especificación. La fase 3 añadirá `@modelcontextprotocol/sdk` (la misma versión que ISyMCP).
- **Monolito modular:** `src/core` (db, auditoría, auth, utilidades), `src/market` (identidad, catálogo, encargos, contratos, entregas, validadores), `src/api` (HTTP), `src/payments` (pey, escrow simulado), `src/web` (cliente sin build). Cada módulo de mercado es una función pura sobre `(db, principal, body)`: la API HTTP y el servidor MCP llaman a las mismas funciones, así que las reglas de autorización viven en un solo lugar.
- **SQLite (WAL)** con `CHECK` en cada columna de estado, triggers de inmutabilidad (eventos, versiones de contrato) y transacciones `IMMEDIATE` en toda escritura.
- **Dinero en centavos enteros**, sólo MXN.

## Alternativas descartadas
- Microservicios: complejidad sin beneficio para un MVP de 10 días (lo pide el propio brief §3).
- Postgres desde el día 1: añade infraestructura; el esquema es SQL portable y se migra si hace falta concurrencia multi-nodo.
- Framework web (Next, etc.): el cliente es pequeño; un build añade fricción y superficie.

## Consecuencias
- Un solo proceso escribe la base: suficiente para el hackatón; escalado horizontal queda en el roadmap.
- El cliente web no se compila: se sirve tal cual con una CSP estricta (`default-src 'self'`).
