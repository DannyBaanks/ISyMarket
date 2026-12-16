# Café Canela

```bash
bun --no-env-file scripts/ui_cafe_canela.ts data/cafe-check2
```

**Guarda tus cambios de Blender con otro nombre antes de regenerar.** El generador escribe la escena y los tres archivos GLB en sus rutas originales.

## Ver la vitrina

En Inicio elige **Cafetería → Ver catálogo 3D**. Arrastra el plato o pulsa las flechas para acercar cada producto. Las flechas también funcionan con Tab y Enter.

El comando de arriba se ejecuta en la raíz de ISyMarket con Bun, las dependencias del proyecto y Chrome. Usa una carpeta de salida nueva en cada ejecución. Abre las capturas `movil.png` y `escritorio.png` que guarda allí. La última línea de la prueba fue

```text
OK Café Canela, carga diferida, móvil, teclado, arrastre, cambio de tienda y respaldo sin vinilo
```

## Editar

Abre [cafe-canela.blend](cafe-canela.blend) en Blender. Cada producto tiene su propia colección. La cámara y las luces están en Estudio. Pulsa F12 para renderizar. Puedes consultar el [render original](cafe-canela.png).

La web usa los archivos de [src/web/modelos](../../src/web/modelos) por separado. Al exportar cambios manuales, conserva la escala original y el origen local de cada pieza. El vinilo se exporta plano y la vitrina lo inclina. Las luces y el plato son independientes en Blender y en la web.

Para reconstruir los modelos originales desde el generador en Linux, ejecuta desde la raíz del proyecto

```bash
/snap/blender/current/blender -b --factory-startup -t 6 -noaudio --offline-mode --python-exit-code 1 -P assets/cafe-canela/modelar.py
```

La salida incluye

```text
Info: Saved as "cafe-canela.blend"
Blender 5.3.1 (hash 6dba84d904e6 built 2026-12-08 01:31:17)

Blender quit
```

| Lo que ves | Qué hacer |
| --- | --- |
| OK Café Canela | Revisa las capturas del navegador. |
| Vista 2D | Comprueba si el navegador tiene WebGL, ahorro de datos o memoria limitada. |
| Tres cajas con etiquetas | Comprueba que los tres GLB respondan correctamente desde la web. La prueba simula a propósito una descarga fallida al final. |
| Saved as | Blender guardó la escena. El PNG se actualiza por separado al renderizar. |

## Detalles a cuidar

- La ilustración inicial evita cargar Three.js al entrar. Abre la vista 3D para ver las piezas.
- Si renombras o reordenas los productos de ejemplo, actualiza juntos `src/web/galeria_datos.js` y `src/web-src/cafe-canela.ts` y recompila los módulos web. Los catálogos de comerciantes siguen usando sus propias etiquetas.
