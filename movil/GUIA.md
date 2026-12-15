# ISyMarket Móvil · Caja de práctica

## Primera venta

1. Abre el enlace de la práctica en Safari. Puedes elegir Compartir y Agregar a la pantalla de inicio en el iPhone.
2. Toca el micrófono y acepta el permiso de voz si aparece. Di «Cóbrale dos cafés y una concha». También puedes usar el micrófono del teclado, escribir el pedido o elegir Productos.
3. Revisa las cantidades. Cada café cuesta $30 y la concha cuesta $15. El total es $75 MXN. Si algo no coincide, corrige la frase. El lector no autoriza pagos.
4. Toca Confirmar y elige Sin contacto. Selecciona Simular pago para ver el recibo. Con Simular rechazo puedes ensayar el reintento. El historial está en el reloj de la parte superior.
5. En la versión web, elige QR o Enlace para practicar con un segundo celular. El cliente abre el enlace, pulsa Simular pago y la Caja recibe la confirmación mientras siga en esa pantalla. El enlace vence en cinco minutos. Nadie tiene que introducir datos bancarios.

## Alcance

La demo usa un catálogo de ejemplo de Horno de Miga. Una parte de CoDiA clasifica consultas breves en español por similitud con ejemplos locales. Otras reglas reconocen productos, cantidades e importes en centavos. Todo ocurre en el dispositivo. No se requiere cuenta de IA. No hay un modelo de conversación general.

Al tocar Hablar, Safari o el servicio de voz de Android pueden procesar audio a través de sus propios proveedores. ISyMarket no graba el audio ni envía las frases al servidor. Los resultados parciales sustituyen al anterior. Si el dispositivo entrega únicamente el resultado final, la Caja lo espera. Si no aparece texto, revisa el permiso del sitio, vuelve a Safari o usa el dictado del teclado. La versión web necesita HTTPS o localhost para activar directamente el micrófono.

La Caja guarda las últimas 200 ventas de ensayo localmente y muestra las del día. El servidor en memoria solo mantiene identificadores aleatorios, importes, caducidad y estado simulado para los enlaces. Quien tenga un enlace de compra de ensayo puede completarlo. No comparte usuarios, bases, pedidos, secretos ni rutas con el servidor del hackatón. Ningún botón mueve dinero. El APK detecta la disponibilidad del NFC con el SDK de Android. No lee tarjetas. Para aceptar pagos reales por proximidad habría que habilitar un proveedor compatible y verificar las transacciones desde el servidor.

## Arranque local

Desde la raíz de la rama feat/caja-movil, con Bun y las dependencias de ISyMarket disponibles, ejecuta

```bash
bun --no-env-file movil/servidor.js
```

Abre http://127.0.0.1:18864/ en la computadora. El servidor sirve una lista cerrada de archivos. Para otra sesión HTTPS temporal, con autorización para exponer esta demo, abre en otra terminal

```bash
cloudflared tunnel --no-autoupdate --url http://127.0.0.1:18864
```

Abre el enlace HTTPS que aparezca. Caduca cuando se detiene el túnel. El móvil y la computadora necesitan conexión. La primera carga en Safari debe hacerse con internet. La carga sin red depende del almacenamiento del navegador.

## Android

Compila en Linux con JDK 21, SDK 35, Build Tools 35.0.0, zip y la firma de depuración local de Android Studio.

```bash
bash movil/android/compilar.sh
```

La última línea indica la ruta y la huella SHA-256 del APK. Es una compilación de prueba. Ábrela en tu Android de pruebas y permite el micrófono al usar el dictado. Si tu celular carece de reconocimiento de voz compatible, usa el teclado. El APK incluye los recursos locales de la Caja. La práctica con dos dispositivos requiere el enlace web. El APK funciona en un solo dispositivo.

## Verificación

Con el servidor de práctica local activo y Playwright para Python con WebKit y Chromium instalados, ejecuta

```bash
bun --no-env-file test
bunx tsc --noEmit
python3 movil/probar.py http://127.0.0.1:18864/
```

Las variables WEBKIT_PATH y CHROMIUM_PATH permiten indicar ejecutables locales compatibles. Las pruebas de voz inyectan transcripciones parciales, finales y tardías. Los tiempos miden el procesamiento tras recibir texto y dos repintados. No incluyen el tiempo de reconocimiento del micrófono. Se comprueban el rechazo, la confirmación desde otro navegador, el recibo, la cantidad de ventas y el comportamiento del puente Android simulado. Guarda las capturas en data/caja-movil.
