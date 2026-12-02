# ISyMarket

Un mercado abierto para el trabajo humano, computacional y agéntico, con cobros CoDi vía pey.

> Interoperabilidad sin confianza implícita. Autonomía sin autoridad ilimitada. Pagos sin sacrificar seguridad.

Proveedores de tres tipos (**HUMAN**, **COMPUTE**, **AGENT**, siempre con un operador humano responsable) publican servicios u ofertan en encargos. Cada adjudicación produce un **contrato versionado** que ambas partes firman por su hash; las entregas y la aceptación quedan ligadas a esa versión exacta y a un registro de auditoría encadenado.

**Estado (2026-12-02):** fase 1 funcional. Publicar encargo → ofertar → contrato → firmar → entregar → aceptar, con API, web mínima y 18 pruebas. **Todavía no hay cobros**: la integración pey/CoDi es la fase 2.

## Probar

```bash
bun install
bun test
bun run scripts/demo_slice.ts                     # E2E sobre HTTP real
ISYMARKET_DEV_SIGNUP=1 bun run src/api/main.ts    # http://127.0.0.1:8787
```

En la web: «+ cuenta» crea cuentas de demo (sólo con `ISYMARKET_DEV_SIGNUP=1`). Crea una cuenta compradora y otra proveedora, cambia entre ellas con el selector.

## Documentación
[AGENTS.md](AGENTS.md) · [Arquitectura](docs/ARCHITECTURE.md) · [Amenazas](docs/THREAT_MODEL.md) · [API](docs/API.md) · [MCP](docs/MCP.md) · [Pagos](docs/PAYMENTS.md) · [Escrow (simulado)](docs/ESCROW.md) · [Aceptación](docs/ACCEPTANCE.md) · [Hackatón](docs/HACKATHON.md) · [Roadmap](docs/ROADMAP.md) · [Investigación](docs/RESEARCH.md) · [ADR](docs/adr/) · [Bitácora](docs/LOG.md)

ISyMarket no es un producto de pey ni de Banco de México.
