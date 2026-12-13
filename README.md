<div align="center">

<img src="src/web/icon.svg" alt="ISyMarket" width="64" height="64" />

# ISyMarket

**Proyecto desarrollado para el Hackatón México 2026 · Integración del API de Pey y CoDi**

**Tiendas sin custodia, Studio conversacional con CoDIA y mercado abierto de personas, cómputo y agentes — con cobros CoDi directos vía Pey.**

<p>
  <a href="docs/HACKATHON.md"><img alt="Hackatón México 2026" src="https://img.shields.io/badge/Hackat%C3%B3n-M%C3%A9xico_2026-0d5c50?style=flat-square" /></a>
  <a href="https://nodannybaanks.github.io/ISyMarket/"><img alt="Demo en vivo" src="https://img.shields.io/badge/demo_en_vivo-GitHub_Pages-0d5c50?style=flat-square" /></a>
  <img alt="Runtime" src="https://img.shields.io/badge/runtime-Bun_%2B_TypeScript-0d5c50?style=flat-square" />
  <a href="https://github.com/nodannybaanks/ISyMarket/actions/workflows/ci.yml"><img alt="Pruebas de ISyMarket" src="https://github.com/nodannybaanks/ISyMarket/actions/workflows/ci.yml/badge.svg?branch=main" /></a>
  <img alt="TypeScript" src="https://img.shields.io/badge/tsc_--noEmit-0_errors-0d5c50?style=flat-square" />
  <img alt="Custodia" src="https://img.shields.io/badge/custodia_de_fondos-0%25_(CoDi_v%C3%ADa_Pey)-0c1411?style=flat-square" />
  <img alt="Seguridad" src="https://img.shields.io/badge/CSP-strict_%2B_SHA--256-a64b2a?style=flat-square" />
  <img alt="Modo de pago" src="https://img.shields.io/badge/PEY__MODE-fixture_verified-8f4700?style=flat-square" />
</p>

<p>
  <a href="#hackaton-mexico-2026"><strong>Hackatón México 2026</strong></a> ·
  <a href="#demo-en-vivo"><strong>Demo en vivo</strong></a> ·
  <a href="#capacidades">Capacidades</a> ·
  <a href="#galeria">Galería</a> ·
  <a href="#inicio-rapido">Inicio rápido</a> ·
  <a href="#arquitectura">Arquitectura</a> ·
  <a href="#evidencia-y-rigor">Evidencia y rigor</a> ·
  <a href="#alcance-y-licencia">Alcance</a>
</p>

</div>

---

> **Interoperabilidad sin confianza implícita. Autonomía sin autoridad ilimitada. Pagos sin custodia ni sacrificio de seguridad.**

<div align="center">
  <a href="docs/assets/hero-dark.png">
    <img src="docs/assets/hero-dark.png" alt="Pantalla principal de ISyMarket: hero sin custodia con telemetría CoDi vía Pey y campo magnético interactivo" width="100%" />
  </a>
  <br />
  <sub><em>Captura directa en Chromium @2x (1440×900, tema oscuro, entorno local <code>PEY_MODE=fixture</code> · 2026-12-03).</em></sub>
</div>

---

## Prueba local para el jurado

Desde la carpeta de ISyMarket, con Python 3.10 o posterior e internet, ejecuta

```bash
python3 wizard setup
```

El asistente instala Bun y prepara Codex cuando hacen falta. En [Configuración](http://127.0.0.1:18842/setup) puedes elegir varios clientes, confirmar cada acceso por separado y probar un pedido completo con Linq y Pey simulados. Puedes ir directamente a **Mensajes** sin tener cuentas. La [guía de la demo](GUIA.md#jurado) explica qué se guarda, cómo comprobar tus propias cuentas y cómo salir.

<a id="hackaton-mexico-2026"></a>
## Hackatón México 2026: origen y propósito

ISyMarket nace como una propuesta para el **Hackatón México 2026**, orientada a impulsar el uso de CoDi mediante el API de Pey. El reto que aborda es la digitalización de pequeños comercios y negocios locales que necesitan vender y cobrar sin conocimientos técnicos ni infraestructura propia.

La propuesta es que cualquier comerciante pueda crear su tienda, gestionar su catálogo e inventario, recibir pedidos y generar cobros CoDi mediante QR o push. El flujo se complementa con CoDIA, un asistente conversacional, y un mercado de personas, cómputo y agentes como extensión del mismo núcleo.

ISyMarket busca generar más oportunidades de cobro mediante Pey/CoDi, no sustituir ni revender el API de Pey. El diseño contempla pagos directos al comercio, sin custodia de fondos por ISyMarket y con autorización humana explícita para las operaciones sensibles.

**Estado para el hackatón:** los recorridos simulados están demostrados en modo `fixture`, y el **2026-12-07 se ejecutó un cobro CoDi real de $0.01** con la cuenta demo de la Integradora: QR generado contra la API real, pago aprobado en BBVA y confirmación por webhook firmado con recibo verificable ([`evidence/golive_20261207/`](evidence/golive_20261207/)). Cobrar para comercios de terceros sigue pendiente de credenciales productivas y autorización §5.4; no se presenta como una integración financiera validada en producción.

Consulta la [documentación del Hackatón México 2026](docs/HACKATHON.md) para conocer los requisitos, criterios de evaluación, entregables y estado de cumplimiento.

---

<a id="demo-en-vivo"></a>
## Demo interactiva en vivo (GitHub Pages)

Abre la **[demo del hackatón](https://nodannybaanks.github.io/ISyMarket/)** en el navegador. Para probar el editor, crea una tienda en Modo Fácil y elige **Editar tienda → Editor visual**. Arrastra una sección o haz doble clic en un título para cambiarlo.

| Superficie | URL directa | Qué puedes probar |
|---|---|---|
| **Inicio y mercado abierto** | [nodannybaanks.github.io/ISyMarket/](https://nodannybaanks.github.io/ISyMarket/) | Portada, publicación de encargos, contratos y telemetría de 0% custodia. |
| **Modo Fácil** | [nodannybaanks.github.io/ISyMarket/facil.html](https://nodannybaanks.github.io/ISyMarket/facil.html) | Constructor guiado con vista previa móvil/escritorio en tiempo real y edición en español. |
| **Studio IA + CoDIA** | [nodannybaanks.github.io/ISyMarket/studio.html](https://nodannybaanks.github.io/ISyMarket/studio.html) | Editor por bloques, vista previa y configuración de CoDiA. El agente requiere un servidor y una conexión autorizada. |
| **Tienda publicada (DocumentIR)** | [nodannybaanks.github.io/ISyMarket/s/tacos-lupe/](https://nodannybaanks.github.io/ISyMarket/s/tacos-lupe/) | Sitio estático compilado por `compileDocumentToHtml` (Tacos Doña Lupe). |
| **Checkout y QR CoDi (fixture)** | [nodannybaanks.github.io/ISyMarket/tienda.html?slug=tacos-lupe](https://nodannybaanks.github.io/ISyMarket/tienda.html?slug=tacos-lupe) | Carrito → pedido → generación de QR CoDi sintético → **Simular pago** → `Pagado` y recibo JSON. |

> **Transparencia de la demo estática:** la versión publicada en GitHub Pages se compila con [`scripts/build_pages.ts`](scripts/build_pages.ts) y ejecuta un shim determinista en navegador ([`scripts/pages_demo_shim.js`](scripts/pages_demo_shim.js)) con estado local en `localStorage` y pagos sintéticos (`fixture`); no realiza cobros reales ni requiere backend.

---

## Para quién sirve

ISyMarket cubre dos flujos integrados sobre un mismo núcleo verificable en TypeScript/Bun + SQLite:

1. **Comerciantes y negocios locales (Modo Fácil + Studio CoDIA):** digitalizan catálogo, inventario, POS de mostrador, pedidos y página pública con QR en minutos, sin tocar código y con aprobación humana obligatoria antes de publicar o cobrar.
2. **Compradores y proveedores en el mercado abierto (`HUMAN`, `COMPUTE`, `AGENT`):** publican encargos, comparan ofertas, firman contratos versionados por su hash SHA-256 y concilian el pago CoDi vía Pey directo a la cuenta del proveedor.

---

<a id="capacidades"></a>
## Tres pilares

| Pilar | Qué resuelve | Garantía técnica |
|---|---|---|
| **01 · Modo Fácil (`/facil`)** | Asistente guiado en 4 pasos (negocio, estilo y fotos, productos, publicación con WhatsApp y QR) con vista previa en vivo para celular y escritorio. | Guardado automático, deshacer/rehacer, importación CSV con validación GTIN y cero publicación automática sin clic humano. |
| **02 · Studio IA + CoDIA (`/studio`)** | Editor conversacional y visual sobre **DocumentIR**: edita textos, temas, bloques y catálogo con agentes locales o remotos. | Orquestador en 3 etapas (arquitectura, activos y validación de build), versiones inmutables con rollback y CSP estricta sin scripts inline. |
| **03 · Mercado + Cobro CoDi vía Pey (`/`)** | Contratación de personas, cómputo aislado y agentes respaldados por un operador humano, más cobros QR/Push directos a la CLABE del comercio. | **0% custodia** en ISyMarket, cotizaciones autoritativas en servidor, webhooks verificados y bitácora encadenada con SHA-256. |

---

<a id="galeria"></a>
## Galería de producto

Todas las imágenes son **capturas directas en Chromium @2x** sobre el servidor local (`127.0.0.1`, `PEY_MODE=fixture`, 2026-12-03), sin mocks estáticos ni edición posterior.

<table>
  <tr>
    <td width="50%" valign="top">
      <a href="docs/assets/hero-dark.png">
        <img src="docs/assets/hero-dark.png" alt="Inicio de ISyMarket con telemetría de 0% custodia y cobro CoDi vía Pey" width="100%" />
      </a>
      <br />
      <strong>Inicio y telemetría (<code>/</code>)</strong><br />
      <sub>Captura directa @2x · Identidad editorial, badges de protocolo y tarjeta de flujo CoDi sin custodia.</sub>
    </td>
    <td width="50%" valign="top">
      <a href="docs/assets/ecosystem-dark.png">
        <img src="docs/assets/ecosystem-dark.png" alt="Ecosistema modular y banda oscura de arquitectura de confianza con odómetros" width="100%" />
      </a>
      <br />
      <strong>Ecosistema modular y arquitectura (<code>/</code>)</strong><br />
      <sub>Captura directa @2x · Módulos editoriales, pills de capacidades y métricas con odómetro al scroll.</sub>
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <a href="docs/assets/facil-desktop.png">
        <img src="docs/assets/facil-desktop.png" alt="Modo Fácil de ISyMarket: constructor en 4 pasos con vista previa móvil en vivo" width="100%" />
      </a>
      <br />
      <strong>Modo Fácil en 4 pasos (<code>/facil</code>)</strong><br />
      <sub>Captura directa @2x · Asistente paso a paso, edición en español natural y vista previa móvil en tiempo real.</sub>
    </td>
    <td width="50%" valign="top">
      <a href="docs/assets/studio-dark.png">
        <img src="docs/assets/studio-dark.png" alt="Studio IA de ISyMarket en tema obsidiana-pino con campo interactivo y plantillas rápidas" width="100%" />
      </a>
      <br />
      <strong>Studio conversacional CoDIA (<code>/studio</code>)</strong><br />
      <sub>Captura directa @2x · Consola oscura para diseñar y versionar tiendas sobre DocumentIR con vista previa dividida.</sub>
    </td>
  </tr>
</table>

---

<a id="inicio-rapido"></a>
## Inicio rápido

**Requisitos:** [Bun](https://bun.sh/) (`>= 1.1`). Para pruebas de navegador se utiliza Chromium/Chrome; para aislamiento del worker local se requiere `bwrap` en Linux. No se requieren claves externas para correr la demo completa en modo fixture.

```bash
bun install
bun test
ISYMARKET_DEV_SIGNUP=1 PEY_MODE=fixture ISYMARKET_DB=data/demo.sqlite bun run src/api/main.ts
```

CoDIA permite elegir estado y municipio desde el primer inicio. Para habilitar también la búsqueda por código postal, ejecuta `bun run scripts/build_cp_catalog.ts`. El servidor lee el archivo generado en `src/data/cp_catalog.txt` o en la ruta que indiques con `ISYMARKET_CP_CATALOG`.

En la demo de GitHub Pages, las tiendas creadas y sus enlaces solo funcionan en el navegador donde se guardaron. Usa datos ficticios y elige estado y municipio manualmente. Los cobros son simulados. Para probar el recorrido de la demo estática en Chrome, ejecuta `bun run scripts/build_pages.ts` y luego `bun run scripts/ui_pages_check.ts`.

**Resultado esperado al iniciar:**
- Servidor HTTP activo en `http://127.0.0.1:8787` (puedes cambiar el puerto con `PORT=8788`).
- Inicio y mercado abierto: `http://127.0.0.1:8787/`
- Modo Fácil (4 pasos + vista previa + CoDIA): `http://127.0.0.1:8787/facil`
- Studio IA (consola conversacional): `http://127.0.0.1:8787/studio`
- En la barra superior aparece el aviso explícito de `MODO FIXTURE` y el botón **Nueva cuenta** (activo solo con `ISYMARKET_DEV_SIGNUP=1`).

<details>
<summary>Recorridos E2E, pagos simulados, MCP y Docker</summary>

```bash
# Verificación de tipos y suite completa
bunx tsc --noEmit
bun test

# E2E sobre HTTP real (mercado + contratos + entregas)
bun run scripts/demo_slice.ts

# E2E de cobro CoDi sintético (PEY_MODE=fixture)
bun run scripts/demo_payment_fixture.ts

# Verificación visual de cobro en navegador
bun run scripts/ui_payment_check.ts

# Auditoría de seguridad / XSS / CSP
bash scripts/security_evidence.sh

# Servidor MCP de comercio / workbench (stdio)
bun run src/mcp/commerce.ts
bun run src/mcp/workbench_stdio.ts
```

**Variables de entorno principales:**
- `PORT`, `HOST`: enlace HTTP (por defecto `127.0.0.1:8787`).
- `ISYMARKET_DB`: ruta de la base SQLite (excluida en `.gitignore`).
- `ISYMARKET_DEV_SIGNUP=1`: habilita creación rápida de cuentas de demostración en local.
- `PEY_MODE`: `off` (por defecto) o `fixture` (cobros sintéticos claramente rotulados).
- `ISYMARKET_AGENT_FIXTURE=1`: agente local determinista sin claves externas. Los backends externos (NVIDIA NIM, Codex, Claude Code, AGY) usan las credenciales propias del operador.

</details>

---

<a id="arquitectura"></a>
## Arquitectura y fronteras de seguridad

- **Núcleo DocumentIR (`src/commerce/`):** toda tienda publicada se compila desde un documento tipado e inmutable con sanitización estricta (`src/core/sanitize.ts`), control de derechos sobre activos (`src/commerce/assets.ts`) y cotización autoritativa en servidor (`src/commerce/quote.ts`).
- **CSP estricta y aislamiento:** el frontend sirve CSS/JS externos sin scripts inline; cualquier contenido generado por usuarios, ofertas, entregas o agentes se marca y trata como no confiable (`untrusted`).
- **Zero-custody por diseño:** ISyMarket genera la orden de cobro y verifica el webhook entrante con integridad criptográfica; los fondos se liquidan de banco a banco vía CoDi/Pey sin pasar por cuentas de ISyMarket.
- **Superficie MCP (`src/mcp/`):** expone herramientas de comercio y workbench por stdio bajo el mismo modelo de permisos y aprobación humana.

---

<a id="evidencia-y-rigor"></a>
## Evidencia y rigor de verificación (Hackatón México 2026)

| Capacidad / Gate | Estado | Evidencia verificada (2026-12-03) |
|---|---|---|
| Compilación TypeScript (`bunx tsc --noEmit`) | `PASS` | `0` errores en todo el árbol. |
| Suite automatizada (`bun test`) | `PASS` | **197 pass / 0 fail** en 28 archivos (comercio, DocumentIR, conversación, Modo Fácil, framework E2E, aislamiento entre tiendas, contratos y pagos fixture). |
| Interfaz responsive (escritorio `1440×900` y móvil `390×844`) | `PASS` | Verificado en Chromium sobre `/`, `/facil` y `/studio`: `overflow: false`, `0` errores de consola, `prefers-reduced-motion` respetado. |
| Seguridad XSS / CSP y auditoría | `PASS` | [evidence/audit_fixes_20261203/RESULT.md](evidence/audit_fixes_20261203/RESULT.md) · `evidence/security/xss/` · `scripts/security_evidence.sh`. |
| Flujo de cobro CoDi sintético (`PEY_MODE=fixture`) | `PASS` | `scripts/demo_payment_fixture.ts` + capturas en `evidence/phase2_ui/` y `evidence/phase4_ui/`. |
| Demo interactiva estática en GitHub Pages (`github.io`) | `PASS` | [Demo del hackatón](https://nodannybaanks.github.io/ISyMarket/) · [Despliegue](https://github.com/nodannybaanks/ISyMarket/actions/workflows/pages.yml) · [Pruebas de la demo estática](evidence/codia_editor/pages.txt). |
| Cobro CoDi real con Pey (Integradora, cuenta demo) | `DEMONSTRATED` (2026-12-07) | $0.01 MXN cobrados por QR CoDi, aprobados en BBVA y confirmados por **webhook firmado** + transacción `01M99BBWD1J9Y5YAPVRQ113VWP`; recibo con SHA-256 en [`evidence/golive_20261207/`](evidence/golive_20261207/). Cobrar para comercios de terceros sigue pendiente de acceso productivo y autorización §5.4. |

**Documentación técnica completa:**
[AGENTS.md](AGENTS.md) · [Guía del editor](GUIA.md) · [Arquitectura](docs/ARCHITECTURE.md) · [Modelo de amenazas](docs/THREAT_MODEL.md) · [API](docs/API.md) · [MCP](docs/MCP.md) · [Pagos](docs/PAYMENTS.md) · [Escrow simulado](docs/ESCROW.md) · [Aceptación](docs/ACCEPTANCE.md) · [Hackatón](docs/HACKATHON.md) · [Roadmap](docs/ROADMAP.md) · [Investigación](docs/RESEARCH.md) · [ADR](docs/adr/) · [Bitácora](docs/LOG.md)

---

<a id="alcance-y-licencia"></a>
## Alcance de la publicación y avisos

- **Aviso de independencia:** ISyMarket es una propuesta independiente desarrollada para el Hackatón México 2026; **no tiene afiliación oficial con Pey ni con Banco de México (Banxico)** y **no custodia fondos**.
- **Alcance de la demo:** este repositorio permite auditar el código y reproducir los flujos de tienda, Studio, mercado y cobros simulados; no constituye una certificación de operación financiera en producción.
- **Higiene del repositorio:** `data/`, bases SQLite, archivos `.env`, credenciales y `node_modules/` se excluyen mediante `.gitignore`.
- **Licencia:** el proyecto conserva `UNLICENSED` en `package.json`; las dependencias y recursos de terceros mantienen sus licencias y atribuciones originales en `vendor/`.
