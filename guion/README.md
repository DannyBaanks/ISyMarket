# Guion y entregables del Hackatón México 2026 (propuesta para Diego)

Diego: esto es una **propuesta**, no un texto cerrado. Cámbialo, recórtalo o reescríbelo
como mejor se oiga en tu voz. Lo único que no se negocia son los hechos marcados como
«no inventar» (abajo).

## Qué hay aquí

| Archivo | Para qué | Límite de la convocatoria |
|---|---|---|
| [`GUION_VIDEO.md`](GUION_VIDEO.md) | Guion del video, escena por escena, con tiempos, lo que se ve en pantalla y lo que se dice | ≤ 3 min, con un cobro CoDi completo y la reacción del sistema |
| [`DESCRIPCION.md`](DESCRIPCION.md) | Nombre + descripción del proyecto, explicando el uso del API de Pey | ≤ 500 palabras |
| [`INSTRUCCIONES_PRUEBA.md`](INSTRUCCIONES_PRUEBA.md) | Cómo prueba el jurado la demo pública y el repo | ≤ 1000 palabras |

Según las [reglas oficiales, §§5, 10 y 11](https://hackatonmexico.com/reglas), postulación y entrega cierran el **15 de diciembre de 2026 a las 23:59 CDMX**. Resultados el **19 de diciembre**. Mantener la versión enviada disponible y estable hasta entonces.
Pesos: CoDi/API de Pey 30 % · impacto 25 % · ejecución técnica 15 % · experiencia y diseño 15 % · originalidad 15 %.

## Instrucciones para tus agentes

Pega esto a tu agente después de `git pull` en `main`:

> Lee `guion/README.md`, `guion/GUION_VIDEO.md`, `guion/DESCRIPCION.md` y
> `guion/INSTRUCCIONES_PRUEBA.md`. Preséntame el guion propuesto escena por escena
> (tiempo, pantalla, voz) y dime qué partes conviene mejorar para que suene natural.
> No cambies ningún hecho de la sección «Hechos verificados» de `guion/README.md`
> sin evidencia nueva en `evidence/`. Cuenta las palabras de la descripción (≤500) y de
> las instrucciones (≤1000) después de cada cambio. Antes de proponer una toma, abre esa
> pantalla en la demo y confirma que existe y se ve como dice el guion.

## Hechos verificados (no inventar, no exagerar)

1. **Cobro CoDi real demostrado:** el 2026-12-07 se cobraron **$0.01 MXN** con un QR CoDi
   real generado contra `api.pey.mx`, pagado desde la app de BBVA, confirmado por **webhook
   firmado y verificado** y por la transacción `01M99BBWD1J9Y5YAPVRQ113VWP`. Fue con la
   **cuenta de la Integradora (cuenta propia)**. Evidencia: `evidence/golive_20261207/`.
2. **Cobro a la cuenta de cada comerciante:** el código registra la CLABE del comerciante en
   Pey (`register-bank-account`) y tiene la ruta de cobro a esa cuenta (`PLATFORM_5_4` en
   `docs/PAYMENTS.md`), que solo se abre si la cuenta está activa y su titular coincide con el
   KYC verificado; si no, el cobro se rechaza. El equipo legal de Pey
   respondió por correo el 2026-12-10 que **no requiere autorización de Pey si el dinero cae
   directo a la cuenta del comercio** y recomendó ese mismo endpoint. **Todavía no se ha
   cobrado en vivo a la cuenta de un comerciante distinto de la Integradora**: dilo como
   «así está construido y Pey lo confirmó», no como «ya lo hacen comerciantes».
3. **Libreta de fiado («Mi clientela»):** Pey (legal) respondió que **el caso de uso está
   permitido**. ISyMarket solo registra lo que el comerciante fía; no presta, no cobra
   intereses y no mueve dinero al fiar. El abono es un cobro CoDi normal.
4. **0 % custodia:** el dinero va de banco a banco; ISyMarket nunca lo recibe ni lo guarda.
5. **Independencia:** ISyMarket no tiene afiliación oficial con Pey ni con Banxico.
6. **La demo pública (GitHub Pages) es simulada** (`fixture`): los cobros ahí no son reales y
   así lo dice la pantalla. El cobro real está en la evidencia y, si se graba, en el video.
7. **No hay** comerciantes reales usando el producto, métricas de adopción, precio ni
   comisión definidos. No digas cifras de impacto que no existen.
8. **Datos e IA:** CoDIA puede enviar texto al proveedor de IA que tenga configurado. No digas
   «tus datos no se comparten con nadie»; di lo que dice el aviso de privacidad (`/privacidad`).

## Recomendación sobre el cobro en el video

El 30 % de la calificación es el uso de CoDi/API de Pey. Lo más fuerte es **grabar un cobro
real** (aunque sea de $1) con la cuenta de la Integradora: QR en pantalla → pago en la app del
banco → el panel cambia solo a «Pagado / Confirmado por el banco». Si no se puede grabar en
vivo, usa la demo `fixture` (rotulada como simulación) **y** muestra la evidencia del cobro real
del 7 de diciembre. Nunca presentes la simulación como cobro real.
