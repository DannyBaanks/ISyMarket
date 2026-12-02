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

Ningún servicio usa `unconfined`. La API construye sitios por el socket
`/run/isymarket/builder.sock` (`ISYMARKET_BUILDER_SOCKET`); si el constructor no responde,
publicar devuelve `422 BUILD_FAILED` y los archivos publicados antes no se tocan.

Pon un proxy TLS delante (Caddy, nginx) y define `ISYMARKET_PUBLIC_URL=https://…` (necesario para
ligas de pago con tarjeta). Variables de Pey: `docs/PAYMENTS.md`. Secretos en `.env` (ignorado por
git y por `.dockerignore`), nunca en la imagen.

## Contenedor único

`docker run … isymarket:dev` sin constructor: el mercado, los pagos y el MCP funcionan; publicar
sitios y los runs del worker fallan cerrado (`sandbox=unavailable builder=local-bwrap` en el arranque),
porque `bwrap` no puede crear espacios de nombres bajo el perfil por defecto de Docker. No relajes el
perfil para arreglarlo: usa el constructor (ADR-0003).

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
