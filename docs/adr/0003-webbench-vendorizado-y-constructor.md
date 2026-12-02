# ADR-0003 — Webbench vendorizado y constructor aislado de sitios

- Estado: ACEPTADO (2026-12-02)
- Reversibilidad: alta (el contrato de entrada/salida del materializador es JSON por stdin/stdout)

## Contexto
La Fase 4 añade sitios de comercio (tipo Hostinger) cobrados por CoDi. Danny pidió reutilizar el
webbench de `bridge_core` del monorepo ISyCo. ISyMarket es un repositorio independiente: no puede
importar código del monorepo en tiempo de ejecución, y el materializador (Python) procesa texto
escrito por comerciantes, que es dato no confiable.

## Decisión
1. **Copia byte-idéntica** de `bridge_core/webbench/lab` (`materializer.py` + `capabilities/`) en
   `vendor/webbench/lab`, commit de origen `a2b810ab2682795e7d1649ffb447c5a1264b83ad`.
   `vendor/webbench/SOURCE.json` guarda el sha256 de los 161 archivos (`modified: false`).
   Re-sincronizar = copiar de nuevo + regenerar `SOURCE.json` + `bun test`.
2. **Adaptación sólo desde fuera**, en archivos propios de ISyMarket junto a la copia:
   - `vendor/webbench/isymarket_build.py`: stub de `yaml` (los contratos se escriben en JSON, un
     subconjunto de YAML; no entra PyYAML ni ningún paquete de terceros), `ROOT` en un directorio
     de trabajo bajo `/tmp` (`ISYMARKET_WORK`, validado), y post-proceso del HTML: quita los
     `<link>` de Google Fonts (filtración de visitantes a un tercero; la CSP los bloquearía), sustituye
     el `fetch('content.json')` por `boot()` directo (`connect-src 'none'`), no emite `content.json`
     ni el andamiaje de Netlify, e incrusta `isymarket_catalog.css` (el origen trae el marcado de
     la rejilla de productos sin CSS).
   - `src/commerce/sitegen.ts` genera el `.iesy` y los contratos a partir de un `SiteSpec` validado
     (`validateSpec`); el comerciante nunca escribe `.iesy` ni HTML.
3. **El materializador nunca corre en el proceso de la API.** Dos modos con la misma entrada/salida:
   - **Local (`bwrap`)**: `src/worker/sandbox.ts` (sin red, sin entorno, `/usr` y `vendor` de solo
     lectura, tmpfs, NPROC=1, `prlimit`).
   - **Docker (constructor sidecar)**: `builder/isymarket_builder.py` en su propio contenedor con el
     perfil seccomp/AppArmor **por defecto**, `--network none`, raíz de solo lectura, `cap-drop ALL`,
     `no-new-privileges`, límites de pids y memoria, sin secretos ni base. La API le habla por un socket
     Unix en un volumen compartido (`ISYMARKET_BUILDER_SOCKET`). Cada trabajo: directorio propio,
     entorno vacío, rlimits (AS, FSIZE que acota stdout, NOFILE, NPROC=1, CORE) y `killpg` a los 20 s.
   - Sin ninguno de los dos, publicar falla cerrado (`422 BUILD_FAILED`).

## Alternativas descartadas
- **Relajar el perfil de la API** (`seccomp=unconfined`, `apparmor=unconfined`,
  `systempaths=unconfined`) para que `bwrap` anide dentro del contenedor: funcionaba (smoke del
  commit `18d4126`), pero quitaba el filtro de syscalls al proceso que tiene la base, los secretos de
  Pey y la red. Reemplazado por el sidecar en `7477d1f`.
- **Reescribir el generador en TypeScript**: perdería la paridad con el webbench de ISyCo que Danny
  pidió reutilizar.
- **Ejecutar Python sin aislamiento en la API**: viola el invariante 11 (`AGENTS.md`).

## Consecuencias
- Un build por socket produce el mismo `build_sha256` que por `bwrap` (`tests/builder.test.ts`).
- Límite conocido: dentro del sidecar los trabajos comparten contenedor; el directorio por trabajo no
  es frontera entre comerciantes. Aceptable porque el materializador sólo procesa datos (no ejecuta
  código del comerciante) y el contenedor no tiene nada que robar. Registrado como PARTIAL (S18).
- La imagen es la misma para ambos roles (API y constructor); sólo cambia el comando.
