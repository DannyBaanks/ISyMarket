# ISyMarket en iPhone

La versión 0.5 incluye Cuenta y [avisos de pedidos](../GUIA.md#cuenta-y-avisos-de-pedidos). La app abre el menú permanente de Netlify y permite revisar pedidos al volver a la app. Para compartir el menú en internet o en la misma red, sigue [la guía de Mi negocio](../GUIA.md). Solo los modos en vivo y Wi-Fi requieren dejar la app abierta. El enlace permanente guarda el menú y los pedidos de práctica en Cloudflare. El historial de ventas permanece en el dispositivo. Compartir por Wi-Fi permite consultar el menú y enviar pedidos de práctica desde otro celular. NFC, QR y enlace simulan el pago en esta versión. La Caja no procesa tarjetas ni confirma depósitos reales.

## Prueba rápida

1. Abre ISyMarket y comprueba que aparece **Práctica**.
2. Toca **Pregúntale a CoDiA** y elige **Cóbrale dos cafés y una concha**. Debes ver dos cafés por $60 y una concha por $15. Puedes cerrar la vista sin registrar nada.
3. Para dictarlo, toca el micrófono desde la Caja. La primera vez iOS solicita acceso al reconocimiento de voz y al micrófono. Acepta solo si quieres usar la voz. Si prefieres, escribe el pedido.
4. Di la frase y revisa la transcripción y el total de **$75.00 MXN**. Corrige cualquier error antes de confirmar. Si completas el pago simulado, encontrarás el ticket de práctica en **Mis ventas**.

La app usa el reconocimiento de voz de iOS en español de México. Si el dispositivo admite reconocimiento local, lo solicita. En otros casos Apple puede procesar la voz y necesitar conexión. La captura se detiene al cerrar el asistente, al pasar al fondo o al alcanzar 20 segundos.

## Generar el IPA en Linux

Usa Swift 6, xtool configurado con el SDK de iOS, Bun y Python 3 con Pillow. Desde esta carpeta ejecuta los siguientes comandos con una ruta de salida libre.

```bash
xtool dev build -c release --ipa
python3 empaquetar.py "$HOME/Descargas/ISyMarket.ipa"
```

El segundo comando incorpora la interfaz y los recursos de la Caja al IPA. Rechaza sobrescribir el archivo de destino. Usa ese IPA para la firma. El destino mínimo es iOS 16.

## Instalar con AppLoader

Con el iPhone desbloqueado y conectado por USB, abre sus documentos compartidos en Linux y copia el IPA a la carpeta AppLoader. Dentro de AppLoader elige **Instalar → Elegir archivo .ipa desde Archivos → En mi iPhone → AppLoader → ISyMarket-Cuenta-05.ipa**. Verifica el nombre y usa **Firmar e instalar en este iPhone** con tu configuración habitual. Si iOS solicita autorización, revísala en el dispositivo. Cuando caduque el perfil, renueva la firma en AppLoader.
