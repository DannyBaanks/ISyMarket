# Hackatón México 2026 — estado y realineación

Fechas (CDMX): postulación **10 dic 23:59** · entrega **12 dic 23:59** · resultados **14 dic**. Actualizado: 3 dic 2026.

## Tesis de producto (ISyMarket × Pey)
- **Nombre de presentación:** **ISyMarket** (no sugiere afiliación oficial con Pey ni con Banxico, §6.8).
- **Relación con Pey:** ISyMarket **no sustituye ni revende a Pey** (§7.4). Digitaliza al comerciante sin conocimientos técnicos (catálogo, inventario, contabilidad, tienda publicada) para generar más motivos y volumen real de cobros mediante Pey/CoDi sin custodia de fondos.
- **Capas conceptuales:**
  1. **ISyMarket Framework:** núcleo reutilizable (`Commerce Engine`, `Document Engine` / `DocumentIR`, `Component SDK`, `Catalog Engine`, `Accounting Engine`, `RightsGate`, `PaymentAdapter` con Pey prioritario, `Agent SDK`/MCP y autoridad humana `HUMAN_ONLY`).
  2. **Modo Fácil + Asistente Conversacional (CoDIA interno):** flujo guiado sin tecnicismos (`/facil`) con guía paso a paso interactiva y edición por conversación con confirmación humana explícita.
  3. **Integración Pey/CoDi:** cobro directo QR/push + verificación de webhook + recibo y conciliación contable.

## Estado honesto de avance (P0 / P1 / P2)

| Prioridad | Capacidad | Estado | Evidencia / Bloqueo |
|---|---|---|---|
| **P0** | Flujo guiado `/facil` (guía paso a paso con tooltips + progreso) | `DEMONSTRATED` | `tests/facil_logic.test.ts` + verificación en navegador |
| **P0** | Sincronización real `/facil` → `DocumentIR`, `CatalogEngine`, `RightsGate` | `DEMONSTRATED` | `POST /v1/sites/:id/document/patch`, `tests/conversation_and_preview.test.ts` |
| **P0** | Cobro CoDi/Pey QR + push + webhook + contabilidad (fixture) | `DEMONSTRATED` | `tests/commerce.test.ts`, `tests/conversation_and_preview.test.ts` |
| **P0** | Cobro CoDi/Pey productivo con credenciales reales (§6.2, §6.3) | `BLOCKED` | Requiere alta humana en `pey.build`, CLABE y autorización §5.4 |
| **P1** | Edición por conversación + consultas CoDIA (ventas, pedidos, stock) | `DEMONSTRATED` | `POST /v1/assistant/converse` (Gemini `gemini-4-hydrogen` si hay `GEMINI_API_KEY` o parser determinista local) |
| **P1** | Preview embebido en AI Studio sin debilitar CSP en producción | `DEMONSTRATED` | `frame-ancestors` estricto `'self'` por defecto + `HEAD` 200 OK |
| **P2** | App móvil nativa, Assistant Gateway externo (WhatsApp/ChatGPT/Muse), alianza de inferencia | `NOT_DEMONSTRATED` | **Roadmap futuro** — fuera del alcance actual del repositorio |

## Requisitos obligatorios (acciones humanas)
- [ ] Integrante adulto como Integradora con cuenta en `pey.build` — HUMANO
- [ ] **Solicitar acceso productivo pey ya** (persona moral o física con actividad empresarial, CLABE a su nombre) — HUMANO, ruta crítica
- [ ] Consulta a `legal@pey.mx`: autorización §5.4 de los términos del API (plataforma cuyos proveedores cobran en cuentas propias) (§7.7). Sin ella, sólo la Integradora puede cobrar — HUMANO
- [x] Código para generar mensajes de cobro CoDi (QR y push) y reaccionar al webhook — verificado en fixture
- [ ] Ejecutar cobro real en producción con credenciales reales (§6.2, §6.3) — **BLOCKED** hasta tener acceso pey + autorización explícita del operador
- [ ] Postular el proyecto antes del 10 dic con integrantes vinculados (§4.3, §5.4) — HUMANO

## Entregables (§10.1)
- [ ] Nombre + descripción ≤500 palabras, explicando el uso del API de pey
- [ ] Demo pública (URL sin invitación; credenciales de prueba si hay login)
- [ ] Video ≤3 min con un cobro CoDi completo y reacción del sistema
- [ ] Repositorio (opcional; si es privado, acceso de lectura a la cuenta indicada)
- [ ] Declaración de componentes previos y de terceros: ninguno de ISyCo se importa; dependencias: Bun, TypeScript, `@modelcontextprotocol/sdk`, `@google/genai` (MIT/Apache)
- [ ] Instrucciones de prueba ≤1000 palabras
- [ ] Lista final de integrantes

## Pesos de evaluación
CoDi/API de pey 30 % · Impacto 25 % · Ejecución técnica 15 % · Experiencia y diseño 15 % · Originalidad 15 %.
⇒ La demo de cobro real vale más que cualquier extra.

## Riesgos
- Aprobación productiva no garantizada a tiempo (§8.2). Sin ella el proyecto no cumple §6.3.
- Política de §7.4 (no competir con el API): ISyMarket es un framework y creador de tiendas que integra el API; no revende acceso ni genera mensajes CoDi para terceros fuera de sus propios pedidos/contratos.
- Nombre: «ISyMarket» no sugiere un producto de pey ni de Banxico (§6.8).

