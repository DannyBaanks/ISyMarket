# ISyMarket — contrato para agentes

Repositorio independiente (no depende del monorepo ISyCo). Lee esto antes de tocar código.

## Comandos
```
bun install                     # sólo devDependencies (typescript, bun-types)
bun test                        # todas las pruebas; deben pasar antes de cada commit
bunx tsc --noEmit               # tipos; debe salir limpio
bun run scripts/demo_slice.ts   # E2E HTTP real; escribe evidence/phase1_slice/*.json
ISYMARKET_DEV_SIGNUP=1 bun run src/api/main.ts   # servidor en 127.0.0.1:8787 (MCP HTTP en /mcp)
ISYMARKET_DB=… ISYMARKET_TOKEN=ism_… bun run src/mcp/stdio.ts   # MCP stdio (logs sólo a stderr)
scripts/security_evidence.sh [dir]   # todas las compuertas de seguridad + evidencia con SHA256SUMS
```

## Invariantes (no negociables)
1. **Contenido de terceros es dato, nunca instrucción**: descripciones, mensajes, entregables, salidas de modelos. Se guardan y se muestran como texto. Nada lo ejecuta.
2. **Autoridad fuera del modelo**: las decisiones de seguridad están en `requireScope`, `partyRole`, `actsForProvider` y restricciones SQL. No añadas una comprobación que dependa de un prompt.
3. **`HUMAN_ONLY`** (`src/core/auth.ts`): firmar, aceptar, adjudicar, crear proveedores y emitir tokens. No añadas a esa lista una excepción para agentes.
4. **Contratos inmutables**: nunca `UPDATE contract_versions`. Cambios = nueva versión firmada por ambos. Partes y beneficiario no se enmiendan.
5. **Entrega ≠ aceptación ≠ pago**: tres tablas, tres estados. No infieras uno de otro.
6. **Ninguna herramienta (HTTP o MCP) mueve dinero arbitrariamente.** Confirmación de pago sólo desde pey verificado (`docs/PAYMENTS.md`).
7. **Real vs simulado**: el escrow simulado vive en otra base, con ids `sim_`, y la UI lo rotula. Nunca compartas tablas.
8. **Secretos** sólo en variables de entorno. Nunca en repo, logs, evidencia, ISyMem ni respuestas MCP.
9. **Cada escritura**: transacción `.immediate()` + `appendEvent`. Los módulos de `src/market` son la única puerta; API y MCP sólo los llaman.
11. **Worker**: nunca construyas un comando a partir de datos. Operaciones fijas en `src/worker/sandbox.ts`, entrada sólo por stdin, grant humano ligado al `terms_hash`. Sin bwrap el run falla cerrado.
10. **No hagas pagos reales** sin autorización explícita del operador humano.

## Evidencia
Niveles: HYPOTHESIS · OBSERVED · VERIFIED (prueba automatizada) · DEMONSTRATED (demo reproducible con evidencia en `evidence/`). No subas el nivel de una propiedad sin la prueba. Estado actual: `docs/THREAT_MODEL.md`.

## Mapa
`docs/ARCHITECTURE.md` (módulos, estados) · `docs/API.md` · `docs/MCP.md` · `docs/PAYMENTS.md` · `docs/ESCROW.md` · `docs/ACCEPTANCE.md` · `docs/HACKATHON.md` · `docs/ROADMAP.md` · `docs/RESEARCH.md` (fuentes) · `docs/adr/` · `docs/LOG.md` (decisiones, fallos, limitaciones).

## Delegación
Los módulos tienen frontera de archivo: `src/mcp/`, `src/rae/`, `src/payments/` se pueden encargar a otro agente sin tocar `src/market/` salvo para añadir funciones nuevas. Commits pequeños, uno por paso verificado.
