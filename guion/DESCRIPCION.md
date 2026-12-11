# ISyMarket

## Descripción

Muchos negocios en México venden por WhatsApp o en el mostrador sin catálogo, inventario ni una
forma sencilla de cobrar a distancia. ISyMarket sirve
para que el pequeño comerciante, sin conocimientos técnicos, arme su tienda en línea y cobre con
CoDi a través del API de Pey, con el dinero liquidado de banco a banco directo a su cuenta.

**Cómo funciona para el comerciante.** El Modo Fácil lo guía en cuatro pasos: datos del negocio,
estilo y fotos, productos con precio, y publicación con liga de WhatsApp y código QR. Ve en vivo
cómo queda su tienda en el celular, y nada se publica sin un clic suyo. Después puede pedir
cambios con sus palabras a CoDIA, el asistente del Studio, que propone y espera su aprobación.
Desde el panel «Mi negocio» lleva sus pedidos, su caja de mostrador y su libreta de fiado.

**Cómo usamos el API de Pey.** Cada pedido, de la tienda en línea o de la caja, genera un cobro
CoDi con Pey: un código QR (`POST /codi/qr`) o una notificación al celular del cliente
(`POST /codi/pn`). Cuando el cliente paga desde la app de su banco, Pey envía un webhook firmado;
ISyMarket verifica la firma, confirma la transacción consultando a Pey (`GET /transaction/{id}`)
y solo entonces marca el pedido como pagado, emite un recibo con huella SHA-256 y concilia la
contabilidad. Para que cada comerciante cobre en su propia cuenta, la registramos en Pey
(`register-bank-account`) y solo cobramos a una cuenta activa cuyo titular coincide con la
identidad verificada. El equipo legal de Pey nos confirmó que, si el dinero cae directo a la
cuenta del comercio, no se requiere autorización adicional.

**Probado con dinero real.** El 7 de diciembre completamos un cobro CoDi real de $0.01:
QR generado con el API de Pey, pago aprobado en la app de BBVA, webhook firmado verificado y
transacción confirmada, con la cuenta de la Integradora. Cobrar en vivo a la cuenta de un
comerciante distinto es el siguiente paso; el código ya está listo para hacerlo.

**La libreta de fiado.** Muchos negocios de barrio fían a sus clientes. En «Mi clientela» el
comerciante anota lo que se llevó cada quien y, cuando le pagan, el abono es un cobro CoDi normal
que baja el saldo. ISyMarket no presta, no cobra intereses y no mueve dinero al fiar: solo
digitaliza el cuaderno, y cada abono es un cobro más con Pey.

**Por qué es distinto.** ISyMarket no custodia fondos: el dinero nunca pasa por nosotros. Las
decisiones importantes (publicar, cobrar, aprobar un cambio) las toma siempre una persona; el
asistente solo propone. Así generamos más motivos y más volumen de cobros CoDi para Pey, sin
sustituirlo ni revenderlo.

**Tecnología.** TypeScript sobre Bun y SQLite, interfaz en español de México (WCAG 2.2 AA) y pruebas
automatizadas en cada cambio.

ISyMarket es un proyecto independiente desarrollado para el Hackatón México 2026; no tiene
afiliación oficial con Pey ni con Banco de México.
