# Aceptación — completar en el repo destino

Proyecto: ISyMarket (API + worker en sandbox)
Commit de baseline: el clon local tras el autosync, después de `bun install`
Origen: Linux (POSIX) → Destino: Windows nativo (`win32`, Bun 1.4.4)
Procedencia de plantillas: `CrossPlatform-Parity/templates/PARITY_ACCEPTANCE.md`

## Resultado real

`bun test` → **170 pass, 7 skip, 18 fail** (195 tests, 28 ficheros).
Los 18 fallos no son del producto portado: dependen de capacidades que el host
Windows no tiene.

| Capacidad | Callsite | Garantía requerida | Estado | Próximo paso |
| --- | --- | --- | --- | --- |
| Sandbox de procesos (`bwrap`) | `src/worker/sandbox.ts:93` | Aislamiento por namespaces | **UNAVAILABLE** | Adaptador Win32 (AppContainer / Job Object / containers) |
| Navegador headless (Chromium) | tests de Studio | Render y edición | **UNAVAILABLE** | Instalar Chromium/Playwright en el host |
| CLI oficial de Codex/Claude | tests de `codex`/`claude-code` | Camino soportado | **UNAVAILABLE** | Requiere las CLIs instaladas |
| API HTTP/lógica de contratos | `src/api/*` | Equivalencia de flujos | **DEMONSTRATED** | 170 tests en verde |

Evidencia: `ENOENT: no such file or directory, uv_spawn '/usr/bin/bwrap'`
(log `win-tests/pytest-ISyMarket.log`).

Decisión: se declara, no se emula. Sustituir `bwrap` por "ejecutar sin
sandbox" degradaría la garantía de aislamiento del worker, así que esos tests se
marcan como bloqueados hasta que exista el adaptador Windows
(`AppContainer`/Job Object) que respete el mismo contrato: sin red, sin
filesystem del host, sin variables de entorno, con límites.

Veredicto: **PARTIAL** — la lógica de negocio se comporta igual; el aislamiento
de procesos y el navegador son capacidades pendientes del adaptador Windows.