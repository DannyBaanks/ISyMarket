# Escaparate de ISyMarket · 12 de diciembre de 2026

Verificación local sobre la base `f00b9e6`. Se usaron cuentas de prueba, bases en memoria y cobros simulados. La demo de Pages se sirvió en la subruta `/ISyMarket/`. No se desplegó al sitio público.

| Recorrido | Evidencia |
| --- | --- |
| Portada de la demo y galería opcional | [Inicio](inicio.png) · [Celular](inicio-movil.png) · [Three.js](catalogo-3d.png) |
| Modo Fácil con foto propia, retirada y recuperación del dibujo | [Editor](modo-facil.png) · [Comprobaciones](escaparate.txt) |
| Studio con servidor, galería de 20 diseños publicados y filtro | [Catálogo](studio.png) · [Vista previa](plantilla.png) |
| Tienda compilada y enlace al pedido | [Florería](floreria.png) · [Celular](floreria-movil.png) · [Taquería de Pages](taqueria.png) |
| Publicación local, compra, cobro simulado y reversión de versión | [Pages](pages.txt) · [Alta](alta.json) · [Compra](compra.txt) · [Anchos](movil.txt) |

El primer recorrido de la suite tuvo tres fallos con esperas agotadas y una regresión al ocultar la portada por tamaño de pantalla. Se corrigió la prioridad del estilo del bloque. La ejecución final pasó 422 pruebas sin ampliar los tiempos de espera. Las huellas de los registros completos de la sesión están en [huellas-locales.txt](huellas-locales.txt). El resumen de Bun está en [pruebas.txt](pruebas.txt).

## Repetir en una carpeta nueva

Se requiere Chrome o la variable `CHROME` con la ruta del ejecutable. Desde la raíz de ISyMarket con las dependencias instaladas se puede ejecutar lo siguiente.

```bash
set -e
out=$(mktemp -d)
bunx tsc --noEmit
bun run scripts/build_web.ts --check
PEY_MODE=fixture bun test
bun run scripts/ui_escaparate_check.ts "$out/galeria"
bun run scripts/build_pages.ts "$(realpath --relative-to="$PWD" -m "$out/ISyMarket")"
bun run scripts/ui_pages_check.ts "$out/ISyMarket"
for check in mobile_overflow store_check payment_check onboarding_check
do
  PEY_MODE=fixture bun run "scripts/ui_$check.ts" "$out/$check"
done
```

El emulador de poca memoria usa la vista 2D. La prueba 3D se ejecutó con WebGL en Chrome por software y movimiento reducido. El rendimiento en teléfonos físicos queda pendiente de medición.
