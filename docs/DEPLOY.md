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

La API compila los sitios con DocumentIR en el propio proceso. Para sitios antiguos sin documento,
Compose usa el constructor WebBench por el socket `/run/isymarket/builder.sock`.
Si ese constructor falla, la publicación de esa versión devuelve `422 BUILD_FAILED`.

Para una demo local, activa `ISYMARKET_DEV_SIGNUP=1` y `PEY_MODE=fixture`. La API genera una
clave temporal para las confirmaciones simuladas cuando el secreto está vacío. Configura
`PEY_ACCOUNT_OWNER_HANDLE` con el identificador del comerciante de prueba para usar su cuenta.
La portada acepta `ISYMARKET_DEMO_STORE_SLUG` para elegir una tienda publicada y
`ISYMARKET_VIDEO_URL` para su video. `ISYMARKET_VIDEO_EMBED=1` indica un reproductor externo.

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

Pon un proxy TLS delante (Caddy, nginx) y define `ISYMARKET_PUBLIC_URL=https://…` (necesario para
ligas de pago con tarjeta). Detrás de ese proxy define también `ISYMARKET_TRUST_PROXY=1`: sin él, todas
las peticiones llegan con la IP del proxy y los límites por IP se comparten entre todos los clientes
(30 intentos de token fallidos de cualquiera bloquean con 429 a todos, comerciantes incluidos). Con él,
la IP es la entrada **más a la derecha** de `X-Forwarded-For`, la que añade el proxy; lo de la
izquierda lo controla el cliente. No lo actives si no hay un proxy tuyo delante. Variables de Pey: `docs/PAYMENTS.md`. Secretos en `.env` (ignorado por
git y por `.dockerignore`), nunca en la imagen.

## Contenedor único

La imagen incluye el catálogo de plantillas y publica con el compilador nativo. Con el perfil
predeterminado de Docker, los runs del worker que requieren espacios de nombres de `bwrap` fallan.
Usa el sidecar de Compose si necesitas WebBench para un sitio antiguo (ADR-0003).

## Sin Docker

`bun run src/api/main.ts` en un host con `bwrap` (Ubuntu 24.04: `apt install bubblewrap`) y
`python3` permite ejecutar los trabajos que requieren el sandbox local. Los sitios con
DocumentIR usan el compilador nativo también en este modo.

## Verificación

```
bun run scripts/docker_smoke.ts isymarket:dev    # configuración por defecto, caja simulada, publicación y sidecar
scripts/security_evidence.sh evidence/security/<fecha>
```

Respaldo: `scripts/backup_restore_check.ts` documenta y prueba el respaldo en caliente de SQLite;
el respaldo fuera del host sigue NOT_DEMONSTRATED.
