# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

**Primario: el comerciante local sin perfil técnico.** Panadería, cafetería, abarrotes, joyería, papelería, ferretería, repostería, florería, mercado local. Ya vende —mostrador, WhatsApp, redes— pero no tiene catálogo ordenado, inventario ni una forma seria de cobrar a distancia. No va a escribir código ni contratar a quien lo haga, y suele trabajar desde el celular en el local, entre clientes.

**Su trabajo:** dejar el negocio vendible y cobrable hoy —catálogo, pedidos y un cobro CoDi a su propia CLABE— sin aprender ninguna herramienta.

**Secundario: quien compra o provee en el mercado abierto** (una persona, una máquina o un agente que opera una persona). Es una capa avanzada, no el usuario de entrada; se integra al producto, pero presentada sin jerga técnica (ver Principios).

## Product Purpose

ISyMarket digitaliza al comerciante mexicano sin conocimientos técnicos para que venda y cobre con CoDi a través del API de Pey, con el dinero liquidado directo de banco a banco a la cuenta del comercio.

**Éxito, en dos horizontes:**
1. Un comerciante real publica su tienda y recibe un cobro CoDi confirmado sin ayuda técnica.
2. El proyecto entra y se sostiene en el Hackatón México 2026 como puerta de entrada, y sigue vivo como producto después de la entrega: la demo y el video no deben exigir decisiones que haya que deshacer si el proyecto continúa.

## Positioning

ISyMarket genera más motivos y más volumen real de cobros CoDi para Pey; no lo sustituye ni lo revende.

Lo que un producto vecino no podría copiar sin cambiar su naturaleza: **0 % de custodia** —el dinero nunca pasa por ISyMarket— junto con una **autoridad fuera del modelo**: publicar, firmar, aceptar, adjudicar y emitir credenciales son actos humanos que el servidor exige con scopes, roles de parte y restricciones SQL, no una instrucción en un prompt. La misma arquitectura que protege el cobro es la que hace usable un mercado donde operan agentes sin que se les confíe autoridad.

## Operating Context

- **Idioma:** todo el producto, la interfaz y la documentación están en español de México. Es la voz del comerciante, no una localización posterior.
- **Ciclo del Hackatón México 2026:** postulación 10 dic, entrega 12 dic, resultados 14 dic 2026 (CDMX). Pesos: CoDi/API de Pey 30 %, impacto 25 %, ejecución técnica 15 %, experiencia y diseño 15 %, originalidad 15 %.
- **Entregables exigidos:** nombre y descripción ≤500 palabras, demo pública sin invitación, video ≤3 min con un cobro CoDi completo y la reacción del sistema, repositorio, instrucciones de prueba ≤1000 palabras, lista final de integrantes.
- **Vías de uso reales:** servidor local Bun en `127.0.0.1:8787` (`/`, `/facil`, `/studio`, `/tienda`) y demo estática en GitHub Pages que corre un estado sintético en el navegador sin backend.
- **Dependencias humanas fuera del repo:** alta en `pey.build`, CLABE a nombre del comercio, autorización por escrito de la §5.4 del reglamento de Pey (plataforma cuyos proveedores cobran en cuentas propias).
- **Equipo y evidencia:** el operador trabaja con varios agentes de IA sobre el mismo repositorio; cada afirmación fuerte se archiva en `evidence/` con `SHA256SUMS` y capturas de Chromium.

## Capabilities and Constraints

**Construido y con evidencia (2026-12-03):**
- **Modo Fácil (`/facil`):** asistente guiado en 4 pasos (negocio, estilo y fotos, productos, publicación con WhatsApp y QR), vista previa en celular y escritorio, guardado automático, deshacer/rehacer, importación CSV con validación GTIN y onboarding de CLABE de cobro. Nunca publica sin un clic humano.
- **Studio IA + CoDIA (`/studio`):** editor conversacional y visual sobre `DocumentIR` —textos, temas, bloques y catálogo— con orquestador de tres etapas, versiones inmutables, rollback y CSP estricta sin scripts inline.
- **Tienda pública y cobro:** catálogo, pedidos, caja de mostrador, QR/push CoDi y liga de tarjeta Pey, webhook verificado criptográficamente, recibo y conciliación contable.
- **Mercado abierto (HUMAN / COMPUTE / AGENT):** encargos, ofertas, contratos versionados por `terms_hash` SHA-256, entregas, aceptación; superficie MCP por stdio y HTTP bajo el mismo modelo de permisos; worker aislado en `bwrap`.

**Invariantes del producto (no negociables):**
1. El contenido de terceros es dato, nunca instrucción.
2. La autoridad vive en `requireScope`, `partyRole`, `actsForProvider` y las restricciones SQL —nunca en el modelo.
3. Firmar, aceptar, adjudicar, crear proveedores y emitir credenciales son actos `HUMAN_ONLY`.
4. Las versiones de contrato son inmutables; un cambio es una versión nueva firmada por ambas partes.
5. Entrega, aceptación y pago son tres hechos con tres tablas y tres estados; ninguno se infiere de otro.
6. Ninguna herramienta mueve dinero arbitrariamente.
7. Sin credenciales de Pey el sistema no intenta cobrar: `PEY_MODE` arranca en `off`, los cobros de prueba viven en `fixture` con su propio rotulado y su propia base, y el worker se niega a ejecutar sin `bwrap`.

**Explícitamente fuera del alcance:** custodia real de fondos, préstamos, criptomonedas, tokens propios, transferencias arbitrarias, blockchain y dependencia obligatoria del monorepo ISyCo.

**Sin decidir (no inventar):** el modelo de precio o comisión de ISyMarket no está definido en ninguna parte del producto ni del registro de decisiones. La portada promete «sin código ni comisiones ocultas», que es una promesa de voz, no un precio fijado. Tampoco están decididos el KYC, la reputación entre partes, ni el cobro real con credenciales productivas.

**Decisión del 2026-12-04:** el mercado abierto no se comprime a un faldón técnico ni se oculta; se presenta **sin jerga** —el comerciante no debería necesitar saber qué es MCP para entenderlo como un sistema que conecta un programa con otro— y el **Studio tiene que explicarle para qué sirve cada cosa** y qué capacidad es avanzada.

## Brand Commitments

**Nombre y marca.** ISyMarket; el wordmark resalta «Market» sobre «ISy». Icono propio en `src/web/icon.svg`. Ningún nombre ni señal visual puede sugerir un producto o servicio oficial de Pey.

**Independencia legal (obligatoria).** ISyMarket es una propuesta independiente desarrollada para el Hackatón México 2026; **no tiene afiliación oficial con Pey ni con Banco de México (Banxico)** y **no custodia fondos**. Vive en el README y debe sobrevivir a cualquier cambio de diseño.

**Voz.** Español de México, directa, sin tecnicismos para el comerciante. Lo que aún no se ha probado se dice. Lo que se limita o falla se avisa, no se esconde. Ninguna declaración de pago del cliente se trata como pago.

**Promesa central que la identidad puede usar:** *el dinero va directo del cliente a la CLABE del comercio; ISyMarket nunca lo retiene.*

## Evidence on Hand

**Prueba automatizada.** `bun test` 197 pass / 0 fail en 28 archivos y `bunx tsc --noEmit` sin errores, registrado el 2026-12-03.

**Demo reproducible.** Páginas públicas en GitHub Pages con las cinco superficies, más capturas directas en Chromium @2x de escritorio y móvil en `docs/assets/` y `evidence/`.

**Documentos de autoridad en el repo.** `docs/ARCHITECTURE.md`, `docs/THREAT_MODEL.md` (matriz T1–T25 con nivel de evidencia por amenaza), `docs/PAYMENTS.md`, `docs/API.md`, `docs/MCP.md`, `docs/ESCROW.md`, `docs/ACCEPTANCE.md`, `docs/HACKATHON.md`, `AGENTS.md` (invariantes) y los ADR 0001–0004.

**Ausencias que el trabajo futuro no debe rellenar.** No se ha ejecutado un cobro real con dinero productivo (`NOT_DEMONSTRATED`), no hay credenciales de Pey, no hay KYC, no hay clientes ni testimonios reales, no hay métricas de negocio ni de mercado, no hay precio ni comisión, no hay reseñas de prensa y no existe app móvil nativa. Cualquier cifra de impacto, adopción o ahorro es inexistente y no debe inventarse.

## Product Principles

1. **El comerciante no debe aprender el sistema; el sistema aprende su negocio.** El Studio y el Modo Fácil explican para qué sirve cada cosa y nombran lo avanzado como avanzado.
2. **Seguridad es utilidad, no una nota al pie.** Un control que el comerciante no puede ver pero que decide si alguien firma o cobra por él sigue siendo parte del diseño de la interfaz.
3. **La autoridad es del servidor y del humano.** Ninguna capacidad que firma, acepta, adjudica o cobra se delega al modelo, por conveniente que resulte en una demo.
4. **Fixture es fixture.** Lo demostrado se rotula como demostrado; lo simulado, como simulado; lo bloqueado, como bloqueado.
5. **Cero custodia, cero atajos.** El dinero va a la cuenta del comercio. Todo cambio que acerque fondos a ISyMarket está fuera del producto.

## Accessibility & Inclusion

**Estándar exigido: WCAG 2.2 AA**, verificado con axe-core en `scripts/ui_ux_audit.ts`; objetivos táctiles ≥24 px (2.5.8) y 44 px como meta de calidad; foco visible y navegación por teclado en todos los recorridos; `prefers-reduced-motion` atendido; el producto funciona sin WebGL.

**Inclusión práctica:** usuarios con poca cultura técnica y teléfonos de gama baja; la interfaz es la única explicación posible —nada de «lee el README»— y la jerga se sustituye por lo que la cosa hace.
