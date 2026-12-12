# Hackatón México 2026 — estado y realineación

Según las [reglas oficiales, §§5, 10 y 11](https://hackatonmexico.com/reglas), postulación y entrega cierran el **15 de diciembre de 2026 a las 23:59 CDMX**. Resultados el **19 de diciembre**. Mantener la versión enviada disponible y estable hasta entonces.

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
| **P0** | Cobro CoDi/Pey real con credenciales reales | `DEMONSTRATED` (2026-12-07) | $0.01 cobrados con la cuenta demo de la Integradora (ruta `OWN_ACCOUNT`): QR real, pago en BBVA, **webhook firmado verificado**, transacción `01M99BBWD1J9Y5YAPVRQ113VWP`, recibo con SHA-256. Evidencia: `evidence/golive_20261207/`. Cobro para terceros: pendiente de alta productiva y §5.4 |
| **P1** | Edición por conversación + consultas CoDIA (ventas, pedidos, stock) | `DEMONSTRATED` | `POST /v1/assistant/converse` (Gemini `gemini-4-hydrogen` si hay `GEMINI_API_KEY` o parser determinista local) |
| **P1** | Preview embebido en AI Studio sin debilitar CSP en producción | `DEMONSTRATED` | `frame-ancestors` estricto `'self'` por defecto + `HEAD` 200 OK |
| **P2** | App móvil nativa, Assistant Gateway externo (WhatsApp/ChatGPT/Muse), alianza de inferencia | `NOT_DEMONSTRATED` | **Roadmap futuro** — fuera del alcance actual del repositorio |

## Requisitos obligatorios (acciones humanas)
- [ ] Integrante adulto como Integradora con cuenta en `pey.build` — HUMANO
- [ ] Comprobar que la cuenta propia tenga acceso productivo vigente para la demostración.
- [ ] Consulta a `legal@pey.mx`: autorización §5.4 de los términos del API (plataforma cuyos proveedores cobran en cuentas propias) (§7.7). Sin ella, sólo la Integradora puede cobrar — HUMANO
- [x] Código para generar mensajes de cobro CoDi (QR y push) y reaccionar al webhook — verificado en fixture
- [x] Ejecutar cobro real con credenciales reales — **HECHO el 2026-12-07** con la cuenta demo del operador: $0.01 MXN, confirmados por webhook firmado y transacción verificada (`evidence/golive_20261207/`). Cobrar a nombre de comercios de terceros sigue pendiente de alta productiva y autorización §5.4 — HUMANO
- [ ] Verificar postulación, integrantes vinculados y acuse de entrega antes del cierre (§§4, 5 y 10).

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

