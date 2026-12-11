# Guion del video (propuesta) · máximo 3:00

Personaje de la demo: **Doña Lupe**, que vende tacos y despensa en su local. Es un ejemplo
ficticio: no digas que es una clienta real.

Formato de cada escena: **Pantalla** (qué se graba) · **Voz** (qué se dice). Los tiempos
suman 2:50 para dejar 10 s de margen. La voz son ~380 palabras: a ritmo tranquilo cabe.

Grabar en resolución 1080p, navegador sin pestañas personales, sin barra de marcadores, sin
notificaciones y sin correos ni datos personales a la vista. Revisa cada toma antes de subirla.

---

## 1 · El problema (0:00 – 0:15)

**Pantalla:** portada de ISyMarket (`/`), un scroll lento.

**Voz:**
«En México muchísimos negocios ya venden por WhatsApp o en el mostrador, pero no tienen
catálogo, inventario ni una forma sencilla de cobrar a distancia. ISyMarket les arma la tienda
y les cobra con CoDi a través del API de Pey, sin que tengan que saber nada de tecnología.»

## 2 · La tienda en cuatro pasos (0:15 – 0:45)

**Pantalla:** Modo Fácil (`/facil`). Paso 1: nombre «Tacos Doña Lupe» y giro. Paso 2: estilo y
una foto. Paso 3: dos o tres productos con precio. La vista previa de celular cambia en vivo.

**Voz:**
«Doña Lupe abre el Modo Fácil. Escribe el nombre de su negocio, escoge un estilo, sube una foto
y agrega sus productos con su precio. Mientras escribe, ve cómo queda su tienda en el celular.
Nada se publica solo: publicar es un clic suyo.»

## 3 · Cambiar la tienda platicando (0:45 – 1:05)

**Pantalla:** Studio (`/studio`). Escribir a CoDIA algo como «pon los tacos de pastor a $18 y
cambia el color a verde». Mostrar la propuesta y el botón para aprobarla.

**Voz:**
«Si quiere cambiar algo, se lo pide a CoDIA con sus palabras. CoDIA propone el cambio y ella lo
aprueba. El asistente nunca publica, cobra ni firma por su cuenta: eso siempre lo decide una
persona.»

## 4 · El cobro CoDi completo (1:05 – 1:50) — la escena más importante

**Pantalla (opción A, recomendada: cobro real):** la tienda publicada → agregar un producto →
pedir → aparece el **QR CoDi** → en el celular, la app del banco escanea y aprueba el pago (se
puede grabar el celular con otra cámara, sin mostrar saldo ni número de cuenta) → volver al
panel «Mi negocio», que cambia solo a **Pagado · Confirmado por el banco**.

**Pantalla (opción B, si no se puede en vivo):** la demo pública
`tienda.html?slug=tacos-lupe` → QR → **Simular pago** → Pagado. Que se lea en pantalla el
letrero de simulación, y luego enseñar 3 s de `evidence/golive_20261207/dashboard-live.png`.

**Voz (opción A):**
«Llega un cliente. Pide, y ISyMarket le pide a Pey un cobro CoDi: aparece el código QR. El
cliente lo escanea con la app de su banco y aprueba. Ahora fíjense en el panel: nadie tocó nada.
Pey avisa a ISyMarket con un mensaje firmado, ISyMarket comprueba la firma, confirma la
transacción con Pey y marca el pedido como pagado. El dinero ya está en la cuenta del negocio;
ISyMarket nunca lo tocó.»

**Voz (opción B):**
«Aquí lo ves en la demo pública, que es una simulación. El 7 de diciembre hicimos este mismo
recorrido con dinero real: un QR CoDi de Pey, pagado desde un banco, confirmado por el aviso
firmado de Pey. La evidencia está en el repositorio.»

## 5 · Caja y libreta de fiado (1:50 – 2:20)

**Pantalla:** panel «Mi negocio» → Caja: cobrar en mostrador con QR. Luego «Mi clientela»:
anotar a una clienta un pedido fiado, ver su saldo, y registrar un abono que sale como cobro CoDi.

**Voz:**
«En el mostrador, la caja cobra con el mismo QR. Y para lo que todo negocio de barrio conoce,
el fiado, está la libreta: Doña Lupe anota lo que se llevó su clienta, y cuando ella paga, el
abono es un cobro CoDi que baja el saldo. ISyMarket no presta ni cobra intereses: solo lleva la
cuenta que antes vivía en un cuaderno.»

## 6 · Por qué es seguro (2:20 – 2:40)

**Pantalla:** la parte de la portada que explica 0 % custodia, o el recibo con su huella SHA-256.

**Voz:**
«El dinero va de banco a banco, directo a la cuenta del comercio. Ningún pedido se marca como
pagado porque alguien lo diga: solo cuando Pey lo confirma. Y cada pago deja un recibo que se
puede comprobar.»

## 7 · Cierre (2:40 – 2:50)

**Pantalla:** logo de ISyMarket y la URL de la demo pública.

**Voz:**
«ISyMarket: tu negocio, vendiendo y cobrando con CoDi hoy. Más cobros para Pey, cero custodia
para nosotros. Pruébalo en la liga de la demo.»

Texto en pantalla al final (pequeño): *ISyMarket es un proyecto independiente del Hackatón
México 2026; no tiene afiliación oficial con Pey ni con Banxico.*

---

## Lista de cotejo antes de subir

- [ ] Dura 3:00 o menos.
- [ ] Se ve un cobro CoDi completo **y** la reacción del sistema (el pedido cambia a pagado solo).
- [ ] Si es simulación, se dice y se ve que es simulación.
- [ ] No aparece ningún dato personal: correos, números de cuenta, saldos, tokens, claves de API,
      pestañas o notificaciones.
- [ ] No se dice que haya comerciantes reales usando ISyMarket ni cifras de impacto.
- [ ] Aparece el aviso de independencia (sin afiliación con Pey ni Banxico).
