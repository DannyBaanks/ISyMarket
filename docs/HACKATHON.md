# Hackatón México 2026 — checklist

Fechas (CDMX): postulación **10 dic 23:59** · entrega **12 dic 23:59** · resultados **14 dic**. Hoy: 2 dic.

## Requisitos obligatorios
- [ ] Integrante adulto como Integradora con cuenta en pey.build — HUMANO
- [ ] **Solicitar acceso productivo pey ya** (persona moral o física con actividad empresarial, CLABE a su nombre) — HUMANO, ruta crítica
- [ ] Pregunta a legal@pey.mx: autorización §5.4 de los términos del API (plataforma cuyos proveedores cobran en cuentas propias) (§7.7). Sin ella, sólo la Integradora puede cobrar — HUMANO
- [x] Código para generar mensajes de cobro CoDi (QR y push) y reaccionar al webhook — fase 2, verificado en fixture
- [ ] Ejecutarlo en producción con credenciales reales (§6.2, §6.3) — necesita acceso pey + autorización
- [ ] Postular el proyecto antes del 10 dic con integrantes vinculados (§4.3, §5.4) — HUMANO

## Entregables (§10.1)
- [ ] Nombre + descripción ≤500 palabras, explicando el uso del API de pey
- [ ] Demo pública (URL sin invitación; credenciales de prueba si hay login)
- [ ] Video ≤3 min con un cobro CoDi completo
- [ ] Repositorio (opcional; si es privado, acceso de lectura a la cuenta indicada)
- [ ] Declaración de componentes previos y de terceros: ninguno de ISyCo se importa; dependencias: Bun, TypeScript (MIT/Apache)
- [ ] Instrucciones de prueba ≤1000 palabras
- [ ] Lista final de integrantes

## Pesos de evaluación
CoDi/API de pey 30 % · Impacto 25 % · Ejecución técnica 15 % · Experiencia y diseño 15 % · Originalidad 15 %.
⇒ La demo A (cobro real) vale más que cualquier extra. Prioridad: fase 2 antes que MCP/RAE/escrow.

## Riesgos
- Aprobación productiva no garantizada a tiempo (§8.2). Sin ella el proyecto no cumple §6.3.
- Política de §7.4 (no competir con el API): ISyMarket es un marketplace que integra el API; no revende acceso ni genera mensajes CoDi para terceros fuera de sus propios contratos.
- Nombre: «ISyMarket» no sugiere un producto de pey ni de Banxico (§6.8).
