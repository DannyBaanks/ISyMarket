# Plan — Inicio compartido para comprar y vender

## Estado
READY — 4 milestones (M0–M3). Continuación de isymarket-codia-diego-10h tras integrar las apps.

## Objetivo
Abrir el buscador sin registro en ambos teléfonos. Encontrar un producto, una tienda o un servicio, consultar su ficha y pasar a la gestión del negocio solo si la persona lo elige.

## Evidencia inspeccionada
- En 3d32d3d, movil/centro.js:8,29,195 inicia en el resumen de Horno de Miga. El navegador a 390 px muestra ese título y cero buscadores.
- src/web/app.js:438, src/commerce/sites.ts:893,945 y src/market/catalog.ts:74 ofrecen publicaciones y servicios. La identidad del piloto guarda copias privadas.
- movil/ios/empaquetar.py:15 y movil/android/compilar.sh:13 distribuyen el mismo centro. Ambas vistas restringen las conexiones.
- movil/probar_tienda.py:59,143 da por hecho que Inicio muestra ventas. La base de Caja y negocio pasó con Bun.

## Alcance
Inicio, filtros y fichas públicas, directorio local de lectura con ejemplos sin red, acceso al resumen del vendedor, accesibilidad, guía y pruebas de ambas interfaces.

## No objetivos
Publicar datos privados, cambiar la autorización de Horno de Miga, desplegar un servidor público, emitir cobros, iniciar contratos, tocar el video o sustituir el APK entregado.

## Milestones
### M0 — Referencia móvil
- **Objetivo:** aislar la base de GitHub.
- **Rutas previstas:** movil/centro.js y movil/probar_tienda.py.
- **Pasos:** abrir la entrada móvil en Chrome a 390 px y registrar título y campos de búsqueda.
- **Aceptación:** reproducir la entrada al comercio y preservar la compilación 10.
- **Prueba:** `bun --no-env-file test movil/caja.test.js movil/negocio.test.js`.
- **Rollback:** conservar intacta la etiqueta android-0.8.0-10.

### M1 — Directorio público
- **Objetivo:** reutilizar las publicaciones de la web.
- **Rutas previstas:** movil/mercado.ts y tests/inicio_movil.test.ts.
- **Pasos:** leer solo tiendas publicadas y servicios activos. Proyectar campos de exhibición y excluir sesiones, contactos privados y borradores.
- **Aceptación:** incluir productos y servicios de una misma tienda sin cruzar precios ni publicar campos privados.
- **Prueba:** `bun --no-env-file test tests/inicio_movil.test.ts`.
- **Rollback:** arrancar el servidor de práctica original.

### M2 — Entrada para compradores
- **Objetivo:** explorar antes de administrar.
- **Rutas previstas:** movil/centro.js, movil/centro.css, movil/sw.js, movil/probar_tienda.py, movil/GUIA.md y movil/probar_inicio.py.
- **Pasos:** filtrar por texto y tipo, abrir fichas y volver conservando la búsqueda. Retener la Caja, los pedidos y el resumen del vendedor.
- **Aceptación:** una visita sin cuenta descubre opciones sin abrir el negocio. Los ejemplos quedan identificados. La búsqueda admite acentos y resultados vacíos.
- **Prueba:** `python3 movil/probar_inicio.py`.
- **Rollback:** usar los recursos de 3d32d3d.

### M3 — Comprobación cruzada
- **Objetivo:** empaquetar y verificar los controles de ambos sistemas en pruebas aisladas.
- **Rutas previstas:** movil/android, movil/ios y data/inicio09.
- **Pasos:** comprobar el IPA con puente simulado y los recursos de Android. Ejecutar tipos y suite.
- **Aceptación:** sin desbordamiento desde 320 px, navegación a Cuenta y Caja, pedidos de prueba preservados.
- **Prueba:** `bunx tsc --noEmit` y `CHROME=/usr/bin/google-chrome bun --no-env-file test`.
- **Rollback:** mantener los paquetes locales aparte de las entregas públicas.

## Dependencias
M0 → M1 → M2 → M3. Bun, Playwright, Android SDK 35 y xtool para el empaquetado local.

## Riesgos
- **Riesgo:** confundir catálogo público, ejemplos y respaldo. **Mitigación:** separar orígenes, identificar el modo y verificar que el buscador excluya cambios locales.
- **Riesgo:** servir datos antiguos como actuales. **Mitigación:** actualizar el directorio al volver y distinguir la vista sin conexión.
- **Riesgo:** perder un pedido al navegar. **Mitigación:** conservar la entrada directa a Pedidos y las comprobaciones de Caja.

## Rollback global
Mantener disponible la entrega 3d32d3d en la rama principal. El directorio de prueba se apaga sin migraciones.

## Próximo paso
- **Primer paso:** confirmar la referencia de M0 antes del recorrido y validar el directorio con un comercio mixto.
- **Comando inicial:** `git log -1 --oneline`.
