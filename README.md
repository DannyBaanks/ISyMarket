# ISyMarket

Un mercado abierto para el trabajo humano, computacional y agéntico, con cobros CoDi vía pey.

> Interoperabilidad sin confianza implícita. Autonomía sin autoridad ilimitada. Pagos sin sacrificar seguridad.

Proveedores de tres tipos (**HUMAN**, **COMPUTE**, **AGENT**, siempre con un operador humano responsable) publican servicios u ofertan en encargos. Cada adjudicación produce un **contrato versionado** que ambas partes firman por su hash; las entregas y la aceptación quedan ligadas a esa versión exacta y a un registro de auditoría encadenado.

## Studio: crear y editar tiendas con agentes

ISyMarket incluye un Studio conversacional para crear tiendas sobre un documento editable
(DocumentIR), elegir plantillas y frameworks, organizar bloques y preparar una vista previa.
El editor permite edición de texto, estilos, visibilidad por dispositivo y deshacer/rehacer.
Los agentes trabajan sobre el borrador; la publicación queda en manos del comerciante.

El orquestador ejecuta tres etapas deterministas: arquitectura, preparación de imágenes y
validación estructural del build. Su recibo identifica versión y hashes; **no sustituye una
revisión visual humana**. Los backends disponibles dependen de la configuración del operador:
fixture, NVIDIA NIM y las integraciones locales con Codex, Claude Code y AGY.

**Estado verificado el 2026-12-03:** 173 pruebas pasan, incluyendo navegador Chromium,
aislamiento entre tiendas, edición e historial, contratos y pagos simulados. TypeScript limpio.
Los cobros CoDi están verificados con un proveedor **fixture**: **todavía no se ha demostrado
un cobro productivo con pey**. Este repositorio permite revisar y reproducir la demo; no es
una certificación de operación financiera en producción.

[Guía del editor](GUIA.md) · [Evidencia de auditoría y correcciones](evidence/audit_fixes_20261203/RESULT.md)

## Probar

```bash
bun install
bun test
bun run scripts/demo_slice.ts                     # E2E sobre HTTP real
ISYMARKET_DEV_SIGNUP=1 ISYMARKET_AGENT_FIXTURE=1 bun run src/api/main.ts
# Studio: http://127.0.0.1:8787/studio · panel clásico: http://127.0.0.1:8787
# Cobros desactivados; agente fixture sin claves externas
ISYMARKET_DEV_SIGNUP=1 PEY_MODE=fixture PEY_ACCOUNT_OWNER_HANDLE=ana ISYMARKET_DB=data/fixture.sqlite bun run src/api/main.ts  # cobros sintéticos rotulados
bun run scripts/demo_payment_fixture.ts           # E2E de cobro sobre HTTP real
bun run scripts/ui_payment_check.ts               # cobro en la UI con Chrome
```

Requisitos: Bun; las pruebas de navegador usan Google Chrome en `/usr/bin/google-chrome`.
Las pruebas del worker/build local necesitan `bwrap`. Las claves externas se configuran
mediante variables de entorno propias; no se incluyen en el repositorio. Los backends CLI
son integraciones locales para el operador con su propia sesión.

En el panel clásico: «+ cuenta» crea cuentas de demo (sólo con `ISYMARKET_DEV_SIGNUP=1`). Crea una cuenta compradora y otra proveedora, cambia entre ellas con el selector.

## Documentación
[AGENTS.md](AGENTS.md) · [Arquitectura](docs/ARCHITECTURE.md) · [Amenazas](docs/THREAT_MODEL.md) · [API](docs/API.md) · [MCP](docs/MCP.md) · [Pagos](docs/PAYMENTS.md) · [Escrow (simulado)](docs/ESCROW.md) · [Aceptación](docs/ACCEPTANCE.md) · [Hackatón](docs/HACKATHON.md) · [Roadmap](docs/ROADMAP.md) · [Investigación](docs/RESEARCH.md) · [ADR](docs/adr/) · [Bitácora](docs/LOG.md)

ISyMarket no es un producto de pey ni de Banco de México.

## Alcance de la publicación

Se publica el código y su historial de commits. `data/`, bases SQLite, archivos `.env`,
credenciales y dependencias instaladas se excluyen con `.gitignore`. Las capturas de evidencia
muestran escenarios de prueba; una confirmación simulada no representa un cobro real.

El proyecto conserva `UNLICENSED` en su manifiesto; las dependencias y recursos de terceros
mantienen sus propias licencias y atribuciones en `vendor/`.
