# Auditoría ISyMarket — 2026-12-03

Base revisada: d53ab9b. Auditoría de código del editor, compilador DocumentIR y orquestador; ejecución de la suite completa y reproducciones en SQLite :memory:. No se alteraron tiendas ni se hicieron pagos o publicaciones. Había cambios previos en evidence/phase2_ui, phase4_ui, phase4_onboarding y evidence/security/xss: no son parte de esta auditoría.

## Hallazgos

1. **P1 · BUG · Revocar/cancelar no detiene un orquestador ya iniciado.** `callTool` autentica una vez (workbench.ts:679); el orquestador conserva Principal durante los awaits y sus escrituras posteriores solo comprueban scopes del objeto. Su fetch solo usa timeout, sin señal de la sesión (orchestrator.ts:131). `cancelSession` revoca el token (workbench.ts:1384), pero no invalida ese objeto. Reproducción: revocar todos los tokens en el fetch simulado FLUX; aun así se sube imagen, la revisión sube de 2 a 3 y se construye READY_FOR_REVIEW. No hubo solicitud externa: fetch simulado y PNG local. Impacto: cambios y consumo continúan después de la cancelación. Corrección: propagar AbortSignal y revalidar credencial antes de cada escritura después de un await; conservar evidencia de cancelación y resultados parciales.

2. **P1 · BUG · Editar texto inline puede modificar otro campo o no persistir lo mostrado.** `document.ts:1104`, fieldFor infiere por etiqueta, no por propiedad vinculada. Todos los p del footer se guardan en line: editar la nota sobre pagos sobrescribe la primera línea y deja intacta la nota. Un h3 de producto se asigna a heading del product_grid, renombrando el título del catálogo en lugar del producto. En FAQ, editar p escribe body aunque el render usa items[].a. Evidencia: correspondencia directa entre fieldFor y renderNodeHtml (document.ts:1026–1077). No se ejecutaron gestos en navegador. Corrección: atributos de binding explícitos por campo; excluir datos de productos de node.set_text y usar operación comercial autorizada específica.

3. **P2 · BUG · Visibilidad por breakpoint incorrecta.** `document.ts:992`: desktop.hidden retorna cadena vacía antes de generar reglas móviles. Ocultar solo en escritorio elimina también el bloque de móvil. Reproducido con hero_main: configuración desktop.hidden=true, sin mobile.hidden; el HTML carece completamente del hero. Las opciones de layout/style responsive.desktop tampoco se aplican en nodeInlineCss, que usa únicamente node.layout/node.style. Corrección: conservar nodo y aplicar CSS por breakpoint, probando las cuatro combinaciones de visibilidad.

4. **P2 · BUG · + Bloque → Banner CTA descarta textos.** `studio.js:1722` crea heading/body/cta_label; `document.ts:1035` solo representa label y href. Reproducido: ninguno de los tres textos únicos aparece en el HTML, y el botón conserva el valor por defecto. Corrección: unificar contrato de propiedades entre constructor rápido, inspector y compilador.

5. **P2 · BUG · Ctrl+Z/Ctrl+Y no están conectados al canvas.** El listener de Studio está en window padre (studio.js:1130); los eventos de teclado del iframe no se propagan al padre. El script del iframe no comunica undo/redo. Tras seleccionar dentro del lienzo, los atajos prometidos no tienen ruta a undoRedoEditor; durante edición inline el navegador puede gestionar su propio historial local. Revisión de código, interacción no demostrada. Corrección: protocolo explícito desde el iframe, distinguiendo edición local y operaciones persistidas; respetar también inputs del padre.

6. **P2 · BUG · Acciones rápidas compiten y pueden perderse; cargas pueden mezclarse.** `applyEditorOp` (studio.js:2001) permite varias peticiones con la misma revisión sin cola ni estado pendiente. CAS impide corrupción, pero la segunda acción puede fallar y se pierde en lugar de guardarse. `loadAndRenderEditor` (1679) hace dos GET independientes sin validar coincidencia de revisiones; tampoco invalida respuestas de una tienda previa al cambiar activeSiteId. Una respuesta tardía puede reemplazar el documento mostrado. Revisión de código; no se ejecutó carrera en navegador. Corrección: cola de operaciones, epoch por tienda/carga y respuesta única documento+preview con revisión común.

7. **P2 · GAP · El “visual_auditor” ofrece garantías mucho menores a su nombre.** `orchestrator.ts:267–294`: comprobación de regex y presencia de datos; no observa render, contraste, desbordamientos ni interacción. Siempre termina DONE y READY_FOR_REVIEW; audit_rounds se interrumpe siempre en la primera vuelta. Además, audita docState anterior a la espera FLUX, mientras buildVersion lee el documento vigente, por lo que pueden diferir. Reproducido: catálogo vacío devuelve READY_FOR_REVIEW con hallazgo. No prueba una evasión XSS ni debe interpretarse como que catálogo vacío sea por sí solo inseguro. Corrección: distinguir controles críticos bloqueantes y avisos, ligar auditoría al hash del build y describirla como validación estructural hasta tener inspección visual real.

## Endurecimiento pendiente, sin explotación demostrada

El bridge padre valida source y nonce; no comprueba origin === 'null', secuencia ni esquema completo de rect. Es defensa incompleta, no una vulnerabilidad explotada en esta revisión. `sanitizeCustomHtml` usa lista de rechazo, no la allowlist semántica anunciada en su comentario; conviene fuzzing con un parser HTML real y verificar CSP del despliegue. No se declara XSS confirmado.

## Validación y límites

- `bun test`: 161 pass, 0 fail, 1663 expect, 23 archivos (suite.log). La selección anterior de cuatro archivos: 23 pass, 0 fail.
- `bun run typecheck`: exit 0.
- HTTP GET http://127.0.0.1:8798/studio: 200.
- `bun evidence/audit_20261203/reproduce.ts`: result.json reproduce puntos 1, 3 y 4, y el comportamiento descrito del catálogo vacío.
- Navegador integrado indisponible: “The browser access host is unavailable”. No hay auditoría visual E2E, responsive en navegador ni dispositivo táctil demostrados.
- Las etapas architect/art_director/visual_auditor son funciones deterministas secuenciales, no tres agentes/modelos independientes. Showcase 3D es un framework de efectos CSS; no demuestra una escena 3D ni equivalencia funcional con Framer/Hostinger.
- Las pruebas de comercio y pagos son locales/fixture; no verifican liquidación real con pey. Esta revisión no certifica toda la superficie de pagos, despliegue o worker.

## Orden recomendado

Resolver 1–2; alinear renderer/propiedades y breakpoints (3–4); cubrir navegador/atajos/concurrencia (5–6); ligar gates al build y luego ampliar auditoría visual (7). No se hicieron correcciones de producto en esta entrega de auditoría.
