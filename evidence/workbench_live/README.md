# Taller del agente — evidencia en vivo (2026-12-02)

Código: HEAD ebccadd (+ docs de este commit). Servidor demo `127.0.0.1:8795`,
base `data/demo-workbench/` (no versionada). Ningún secreto en estos archivos (búsqueda de
`ism_`, `nvapi-`, `sk-`, `Bearer `: 0 coincidencias).

| Archivo | Qué es |
|---|---|
| `bun_test.txt` | suite completa (rc=0) |
| `sessions.json` | todas las sesiones del servidor demo con sus eventos: nim, codex ×3, claude-code, fixture ×3 |
| `ui_result.json`, `shot_*.png` | `scripts/ui_workbench_shot.ts` en Chrome headless: errores de consola y el log del panel |

Las dos sesiones `codex` con 0 herramientas son la evidencia negativa de antes del arreglo
`c5fe91a` (ruta relativa de la base: el servidor MCP del CLI abría otra base). Se conservan.
Ninguna sesión publicó: todos los sitios siguen en `DRAFT`.
