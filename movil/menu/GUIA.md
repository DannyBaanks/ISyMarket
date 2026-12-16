# Menú de tienda en ISyMarket

Abre **Inicio**, elige una tienda y pulsa **Ver tienda** en la ficha. Si entras en el ejemplo de Horno de Miga con el menú original, se abre directamente la tienda donde puedes hacer pedidos de práctica.

## Buscar dentro de una tienda

1. Escribe parte del nombre del producto en **Buscar en esta tienda**. Puedes escribir «cafe» para buscar «Café».
2. En una ficha, toca **Ver tienda**. La búsqueda se conserva al abrir el catálogo completo. La cruz del buscador quita el filtro.
3. Pulsa **Volver** para regresar a Inicio con tu búsqueda general. **Mi tienda** abre la administración de tu propio negocio.

## Probar un pedido

En el ejemplo con pedidos habilitados, busca café, agrega dos unidades y después busca concha. Agrega una. El total debe mostrar $75.00 con los precios iniciales. El filtro conserva lo que agregaste. Borra la búsqueda para revisar todo antes de enviar.

Las tiendas de consulta permiten explorar productos y precios. Si ya cambiaste el menú de tu negocio local, Horno de Miga sigue siendo un ejemplo independiente. Para probar el menú que editaste usa **Mi tienda → Ver menú**.

## Fotos

El catálogo de la web muestra las fotos subidas a esa tienda que pertenezcan a su versión publicada. El paquete sin conexión incluye miniaturas de esos productos con un presupuesto de 6 MiB. Los productos sin foto, con enlaces externos o con archivos ilegibles muestran un icono. Para añadir una foto al menú local, entra en **Mi tienda**, elige el producto y guarda la imagen. Una edición local queda fuera del directorio público.

En la raíz del proyecto, con Playwright, Chromium y WebKit disponibles, ejecuta `python3 movil/menu/probar.py`. Para verificar las imágenes del servidor usa `bun --no-env-file test tests/menu_movil.test.ts`.

## Créditos de Horno de Miga

- Café de [Emma Dau en Unsplash](https://unsplash.com/photos/coffee-latte-on-white-cup-tw-NE27qmpc), miniatura cuadrada de 160 px bajo la [licencia de Unsplash](https://unsplash.com/license).
- [Concha (pan dulce mexicano) 01](https://commons.wikimedia.org/wiki/File:Concha_(pan_dulce_mexicano)_01.JPG) de ProtoplasmaKid, 2015. Miniatura de Wikimedia Commons de 330 px presentada en un recuadro mediante CSS. La fotografía y su vista recortada se distribuyen bajo [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/).
- Las otras imágenes del ejemplo figuran en [FOTOS.txt](../FOTOS.txt).
