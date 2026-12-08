# Mi clientela · capturas de la UI del panel (2026-12-07)

Rama `feat/fiado-clientela` · servidor Bun en fixture (`127.0.0.1:8799`, cuenta `@fiado_demo`,
tienda `panaderia-sol`) · libreta sembrada con tres clientas: una al corriente, una con
abono parcial ($100 de $300) y una que debe $300 en dos anotaciones con fecha prometida.

- `cl-dashboard.png` — el panel del negocio con la tarjeta «Mi clientela».
- `cl-caja.png` — la Caja con ticket montado y la clienta elegida: fecha prometida + «Anotar en su cuenta».
- `cl-lista.png` — la libreta con el filtro «Todas / Me deben / Por cobrar hoy / Al corriente».
- `cl-ficha.png` — ficha de una clienta: lo que falta, anotaciones abiertas, fecha prometida, historial.
- `cl-abono.png` — pedir un cobro por el saldo de una anotación (monto editable = abono parcial).
- `cl-qr.png` — el QR CoDi del cobro con «Consultar a pey» y «Simular pago (modo prueba)».
- `cl-m-*.png` — los mismos pasos clave a 390 px.

Verificación automatizada de estas pantallas: axe-core WCAG 2.2 AA **0 violaciones** en
lista/ficha/abono/caja a 1440 y 390 (claro y oscuro), sin desbordes ni errores de consola;
suite del repo 214 pass / 0 fail; el audit propio del repo 53 corridas en verde.
