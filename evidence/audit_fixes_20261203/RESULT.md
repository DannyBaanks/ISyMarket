# Cierre de auditoría — 2026-12-03

Implementación: commit 7122f37. Antecedente preservado: evidence/audit_20261203/REPORT.md (cbac41b).

1. Revocación y cancelación: principal revalidado después de esperas, scopes actualizados, AbortSignal propagada desde el workbench y al fetch FLUX, vigilancia de revocación para MCP en otro proceso. Pruebas de token revocado durante fetch, señal abortada y cancelación desde callTool; sin imágenes/versiones/escrituras posteriores.
2. Texto inline: bindings explícitos por propiedad, footer.line y footer.note separados, FAQ items.N.q/a validados en backend. Datos de productos no vinculados a encabezados editables. Verificado en Chromium contra HTTP real con SQLite aislada.
3. Breakpoints: ocultar escritorio deja el nodo para móvil; reglas CSS desktop se emiten en su media query. Chromium verifica las cuatro combinaciones de visibilidad en 1200 y 390 px, y estilo de escritorio.
4. CTA: renderer consume heading/body/cta_label, manteniendo compatibilidad con label. Regresión de los tres textos.
5. Historial: puente comunica undo/redo desde el iframe; los campos editables conservan su historial de texto. Chromium verifica Ctrl+Z/Ctrl+Y y estado persistido.
6. Concurrencia: cola de escrituras con revisión fresca + CAS; movimientos relativos se resuelven contra documento vigente. Respuesta única documento+HTML; epochs por carga/tienda descartan respuestas tardías. El guardado espera el load del iframe. Chromium prueba acciones simultáneas, movimientos y una respuesta retenida de la tienda anterior.
7. Auditoría: inspecciona bytes inmutables de la versión construida, verifica hashes del HTML y build, detecta cambios de snapshot con intentos acotados y distingue bloqueantes de avisos. Retorna BLOCKED en lugar de READY_FOR_REVIEW ante bloqueantes. Recibo identifica versión/hash/revisión y declara kind=structural, visual_verified=false; herramientas y prompt describen etapas deterministas.

Hallazgos adicionales corregidos al probar: CSP bloqueaba el script inline del iframe (ahora puente externo propio, sin relajar CSP ni allow-same-origin); selección bloqueaba abrir FAQ; barra superpuesta interfería con doble clic (ahora franja contextual reservada); caché reutilizaba builds de un compilador antiguo (fingerprint versionado).

Verificaciones: bun test = 173 pass / 0 fail, 1709 expect, 25 archivos; bun run typecheck exit 0; node --check src/web/studio.js exit 0; git diff --check sin errores. Suite completa y negativos anteriores preservados aquí. No se modificó evidencia histórica para que pareciera pasar.

Instancia 127.0.0.1:8798 reiniciada con el mismo entorno sin mostrar ni persistir credenciales adicionales. Se comprobaron cero sesiones de agentes y cero worker_runs RUNNING antes de reiniciar. /studio, /editor_bridge_runtime.js y /v1/health respondieron 200 después. Pruebas de escritura exclusivamente en bases :memory:, sin publicar tiendas o hacer pagos reales.

Límites: pruebas táctiles en hardware real y cobro productivo no demostrados. El orquestador no realiza inspección visual automática; el nombre de etapa visual_auditor se mantiene por compatibilidad, pero los resultados y la descripción declaran su alcance estructural. Cancelar no revierte operaciones que ya habían terminado.
