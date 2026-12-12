# Despliegue

## Docker Compose (recomendado)

```
docker compose up -d --build        # API en 127.0.0.1:8787 + constructor de sitios
docker compose logs api | head -1   # ... sandbox=unavailable builder=socket-ok
```

Dos servicios con la misma imagen (`Dockerfile`):

| Servicio | Comando | Red | Perfil | Volúmenes | Secretos |
|---|---|---|---|---|---|
| `api` | `bun run src/api/main.ts` | puerto 8787 sólo en loopback | seccomp/AppArmor por defecto, raíz de solo lectura, `cap-drop ALL`, `no-new-privileges`, pids 128 | `data:/data`, `builder-sock:/run/isymarket` | `PEY_*` desde el entorno |
| `builder` | `python3 -I -B builder/isymarket_builder.py` | **ninguna** (`network_mode: none`) | igual que `api`, pids 32, 768 MiB, 1 CPU, `/tmp` tmpfs 64 MiB | `builder-sock:/run/isymarket` | ninguno |

Ningún servicio usa `unconfined`. Publicar un sitio usa por defecto el compilador de documento, que
corre dentro de la API y no ejecuta código del comerciante: no necesita sandbox ni constructor. El
constructor por el socket `/run/isymarket/builder.sock` (`ISYMARKET_BUILDER_SOCKET`) es el camino
legacy (webbench), que se usa sólo para sitios sin documento cuando el socket existe o con
`ISYMARKET_LEGACY_WEBBENCH=1`; si en ese camino el constructor no responde, publicar devuelve
`422 BUILD_FAILED` y los archivos publicados antes no se tocan.

Para una demo local en Compose, activa `ISYMARKET_DEV_SIGNUP=1` y `PEY_MODE=fixture`.
Si el secreto está vacío, la API genera una clave temporal para las confirmaciones simuladas.
Usa el identificador del comerciante de prueba en `PEY_ACCOUNT_OWNER_HANDLE`.
La portada admite `ISYMARKET_DEMO_STORE_SLUG` para abrir una tienda publicada y
`ISYMARKET_VIDEO_URL` para el video opcional. Usa `ISYMARKET_VIDEO_EMBED=1` para
un reproductor integrado de YouTube o Vimeo. La demo de Pages funciona en el navegador
y se configura por separado en `scripts/pages_demo_shim.js`.

Otras variables: `ISYMARKET_HOSTING=local|netlify-mock` (por defecto `local`; `netlify-mock` es una
simulación sin red, sólo para pruebas) y el asistente de sitios `ISYMARKET_LLM=off|fixture|claude`
(por defecto `off`) con `ISYMARKET_LLM_API_KEY` y `ISYMARKET_LLM_MODEL` (por defecto
`claude-opus-5-5`). La clave del asistente es independiente de las de Pey; las variables
`ANTHROPIC_*` del entorno se ignoran a propósito. El constructor sidecar no necesita ninguna.

Taller del agente (desactivado si no defines ninguna): `ISYMARKET_AGENT_FIXTURE=1` (motor de
prueba), `ISYMARKET_NIM_API_KEY` (+ `ISYMARKET_NIM_MODEL`, `ISYMARKET_NIM_BASE_URL`) para NVIDIA NIM,
y sólo para demos del operador `ISYMARKET_AGENT_CODEX=1` / `ISYMARKET_AGENT_CLAUDE_CODE=1` (con
`ISYMARKET_CODEX_BIN`, `ISYMARKET_CLAUDE_CODE_BIN`, `*_MODEL`), que exigen
`ISYMARKET_OPERATOR_HANDLES=<handle,…>` y un `ISYMARKET_DB` en disco: esos CLI usan la sesión que el
operador abrió con su login oficial y no se instalan en la imagen.

Aislamiento del worker: cada run lleva un filtro seccomp (sólo x86_64; en otra arquitectura el worker
se niega a ejecutar). `ISYMARKET_WORKER_CGROUP=auto|required|off` (por defecto `auto`) mete cada run en
un scope transitorio de `systemd-run --user` con `MemoryMax`, `MemorySwapMax=0`, `TasksMax=8` y
`CPUQuota=50%`; `auto` sigue sin cgroup si no hay gestor de usuario, `required` se niega a ejecutar.
El recibo de cada run (`sandbox.cgroup`) dice si se aplicó.

Pon un proxy TLS delante (Caddy, nginx) y define `ISYMARKET_PUBLIC_URL=https://…` (necesario para
ligas de pago con tarjeta). Detrás de ese proxy define también `ISYMARKET_TRUST_PROXY=1`: sin él, todas
las peticiones llegan con la IP del proxy y los límites por IP se comparten entre todos los clientes
(30 intentos de token fallidos de cualquiera bloquean con 429 a todos, comerciantes incluidos). Con él,
la IP es la entrada **más a la derecha** de `X-Forwarded-For`, la que añade el proxy; lo de la
izquierda lo controla el cliente. No lo actives si no hay un proxy tuyo delante. Variables de Pey: `docs/PAYMENTS.md`. Secretos en `.env` (ignorado por
git y por `.dockerignore`), nunca en la imagen.

Ancla de auditoría (F07): al arrancar se crea, si no existe, la clave Ed25519 `audit-anchor.key` (modo 0600,
`ISYMARKET_AUDIT_KEY_FILE`). La cabeza de la cadena se escribe en `audit-anchors.jsonl`
(`ISYMARKET_AUDIT_ANCHOR_FILE`, `off` para desactivarlo) cada `ISYMARKET_AUDIT_ANCHOR_INTERVAL_S` segundos
(60 por defecto) y al apagar. Por defecto los dos van junto a la base. Pon la bitácora en otro almacenamiento, o
cópiala fuera del host: si vive en el mismo disco que la base, quien edite la base también la alcanza. Guarda una
copia de `GET /v1/audit/key` y de los recibos que devuelve `GET /v1/audit/verify`; con ellos,
`bun run scripts/audit_anchor_check.ts --db … --pubkey … --anchors … --receipt …` revisa la base sin el servidor.
Si una ancla deja de coincidir, el arranque escribe `AUDIT ANCHOR MISMATCH` y `verify` responde `ok: false`.

## Contenedor único

`docker run … isymarket:dev` sin constructor: el mercado, los pagos, el MCP y publicar sitios (compilador
de documento) funcionan. Los runs del worker y el webbench legacy fallan cerrado
(`sandbox=unavailable builder=local-bwrap` en el arranque), porque `bwrap` no puede crear espacios de
nombres bajo el perfil por defecto de Docker. No relajes el perfil para arreglarlo: usa el constructor
(ADR-0003). `scripts/docker_smoke.ts` comprueba los dos caminos.

## Sin Docker

`bun run src/api/main.ts` en un host con `bwrap` (Ubuntu 24.04: `apt install bubblewrap`) y
`python3`: el arranque dice `sandbox=ok builder=local-bwrap` y cada build corre en `bwrap`.

## Verificación

```
bun run scripts/docker_smoke.ts isymarket:dev    # 23 comprobaciones: A defaults, B fail-closed, C sidecar
scripts/security_evidence.sh evidence/security/<fecha>
```

Respaldo: `scripts/backup_restore_check.ts` documenta y prueba el respaldo en caliente de SQLite;
el respaldo fuera del host sigue NOT_DEMONSTRATED.

### Agy en el Taller

El backend opcional requiere un operador autorizado, escucha local y una versión de Antigravity CLI compatible con `--settings` y los [permisos de herramientas](https://antigravity.google/docs/cli-permissions/). La sesión solicita aislamiento, permite las herramientas del servidor MCP `isymarket` y deniega comandos, archivos y navegación. Si el CLI informa un intento de comando o de llamada a otro servidor, la sesión falla con `TOOL_FORBIDDEN` y se revoca la delegación. Mantén el backend desactivado si la instalación no aplica estas reglas.
