```bash
curl -s -o /dev/null -w '%{http_code}\n' http://127.0.0.1:8798/studio
```

Salida verificada el 2026-12-03:

```text
200
```

La regla: **guardar o compilar un borrador nunca equivale a publicarlo ni a realizar un pago.** Revisa antes de publicar; los pagos de prueba no demuestran cobros reales.

## Elegir el aspecto de tu tienda

1. Abre la portada, cambia entre **Cafetería**, **Flores** y **Discos** y toca **Usar este estilo**. Si ya tienes un borrador, se conserva. Para cambiarlo abre **Estilo y fotos**.
2. Elige el estilo de página y el dibujo por separado. **Auto** elige según el nombre del negocio y el estilo. Una foto de portada tiene prioridad. Pulsa **Quitar** para recuperar el dibujo.
3. Comprueba la vista en **Celular** y **Computadora**. Los productos sin foto aparecen numerados. Revisa el nombre, el precio y el destino de **Pedir** antes de compartir la tienda.
4. En la portada, **Ver catálogo 3D** abre una muestra interactiva. Si el dispositivo tiene poca memoria, ahorra datos o carece de WebGL, verás la versión en dos dimensiones. La tienda compilada se puede leer sin cargar React ni Three.js.
5. En Studio con servidor, abre **Plantillas**, busca por nombre o giro y pulsa una miniatura. **Previsualizar** te permite comparar sin modificar el borrador. **Aplicar** cambia el diseño del borrador y conserva los productos. Para mostrarlo a tus clientes debes publicar la versión revisada.

En la demo de GitHub Pages, las tiendas que creas en Modo Fácil se guardan en ese navegador. **Abrir aquí** muestra la portada y el carrito juntos. Para compartir una tienda con otra persona necesitas la publicación del servidor.

## Editar con Studio

Desde **Editar tienda** en Modo Fácil, pulsa **Edita tu página con CoDiA**. Termina de guardar cualquier ficha de producto o dato de cobro pendiente. Studio abre esa tienda. Elige una idea, ajusta la petición y envíala cuando quieras. Revisa el borrador antes de publicar. En la demo estática puedes volver a Modo Fácil desde la bienvenida de Studio. La conversación con un agente requiere el servidor.

Para configurar **CoDiA Diseñador**, copia [el encargo para el creador de agentes](docs/codia/crear-disenador.txt) y adjunta [el catálogo de funciones](docs/codia/codia-tools.json). El archivo sirve de referencia. El acceso a las herramientas depende de la conexión y los permisos del servidor.

Abre http://127.0.0.1:8798/studio y selecciona una tienda. Abre «Ver vista previa» y la pestaña «Editor».

- Toca un bloque. Sus controles aparecen en una franja contextual encima del lienzo, sin tapar el texto. Cambia ancho, esquinas, alineación, sombra o fondo; usa ↑/↓ para ordenar.
- Haz doble clic en texto editable. Enter guarda, Shift+Enter permite otra línea y Escape descarta. La nota del pie y las respuestas FAQ se guardan en sus campos propios. Abre la pregunta antes de editar su respuesta.
- Los nombres de productos vienen del catálogo: edítalos mediante el catálogo o el agente, no como texto del encabezado.
- Usa «+ Bloque» para añadir texto, CTA o FAQ. El CTA conserva título, descripción y etiqueta del botón.
- Ctrl+Z y Ctrl+Y (también Cmd+Z y Cmd+Shift+Z) controlan el historial cuando el foco está en el lienzo. Dentro de un campo de texto respetan la edición local; termina de escribir antes de deshacer operaciones del documento.
- Mientras se guarda, el lienzo espera a terminar la recarga. Los cambios rápidos de controles se procesan en orden. Si hay un conflicto con otro editor, se muestra el error y se recarga el documento: revisa y repite el cambio rechazado.
- «Compilar borrador» genera la vista previa. La nueva versión del compilador evita reutilizar HTML de antes de estas correcciones. Las versiones publicadas anteriores siguen siendo inmutables; revisa una nueva compilación antes de publicar cambios.
- Cancelar al agente interrumpe nuevas solicitudes y escrituras del orquestador. Los cambios de etapas ya guardadas antes de cancelar permanecen en el borrador y se pueden revisar/deshacer.

Para verificar las regresiones (requiere Bun y Chromium en `/usr/bin/google-chrome`):

```bash
/home/danny/.bun/bin/bun test
```

Salida de la ejecución final, conservada completa en `evidence/audit_fixes_20261203/suite.log`:

```text
173 pass
0 fail
1709 expect() calls
Ran 173 tests across 25 files. [23.85s]
```

| Estado | Significado y siguiente paso |
|---|---|
| READY_FOR_REVIEW | El build superó controles estructurales. Revisa visualmente la vista previa. |
| BLOCKED | Hay problemas bloqueantes, por ejemplo catálogo vacío. Corrígelos y vuelve a ejecutar. |
| PLACEHOLDER | Falta la imagen; sube una o usa el flujo indicado para generarla. |
| CANCELLED / token revocado | El trabajo no puede seguir escribiendo. Revisa los cambios parciales ya guardados. |
| REVISION_CONFLICT | Otro cambio ganó la carrera. El documento se recarga; revisa antes de repetir. |

Trampas: las tres etapas del orquestador son deterministas, no tres agentes independientes. Su auditoría es **estructural**, ligada al hash del build, y declara `visual_verified: false`. El editor mantiene el iframe aislado y carga su puente desde el propio servidor; no habilites `allow-same-origin` ni relajes la CSP para arreglar interacciones. La prueba de Chromium no sustituye una prueba con el dedo en un dispositivo real.

## Apartar productos con existencias controladas

En la lista de pedidos de la tienda, revisa la solicitud y elige los minutos de preparación. **Al proponer el tiempo apartas las unidades** aunque tengas desactivado el acuerdo de tiempo para otros productos. Un pedido recién llegado todavía no descuenta existencias. Si alguien apartó la última unidad antes, revisa el inventario antes de volver a ofrecerla.

El comprador debe aceptar el tiempo en su pedido para poder pagar. Si rechaza la propuesta, se liberan las unidades. Verifica el estado del pago antes de entregar la compra.
