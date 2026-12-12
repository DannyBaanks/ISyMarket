# Instrucciones de prueba · ISyMarket

Hay dos formas de probar ISyMarket: la **demo pública** (sin instalar nada) y el **servidor
local** (el producto completo). Ninguna de las dos mueve dinero real: los cobros son simulados y
la pantalla lo indica. El cobro real que hicimos con Pey está documentado en el punto 3.

## 1. Demo pública (2 minutos, sin cuenta)

Abre **https://dannybaanks.github.io/ISyMarket/**. Corre por completo en tu navegador, con datos
de prueba guardados en tu propio navegador.

1. **Portada** (`/`): qué es ISyMarket y cómo cobra sin custodiar fondos.
2. **Modo Fácil** (`facil.html`): arma una tienda en cuatro pasos. Cambia el nombre, el estilo o
   un precio y mira la vista previa de celular actualizarse en vivo.
3. **Studio** (`studio.html`): pide un cambio a CoDIA en español, por ejemplo «cambia el título a
   Tacos de la Esquina». CoDIA propone y tú apruebas.
4. **Tienda publicada** (`s/tacos-lupe/`): la tienda de ejemplo «Tacos Doña Lupe».
5. **Cobro CoDi simulado** (`tienda.html?slug=tacos-lupe`): agrega productos, haz el pedido y
   aparece el QR CoDi. Pulsa **Simular pago (modo prueba)**: el pedido cambia a **Pagado** y se genera el recibo.
6. **Aviso de privacidad** (`privacidad.html`).

## 2. Servidor local (10 minutos)

Para reproducir la prueba usa [Bun](https://bun.sh/) 1.4.2. En Linux, `bwrap` para el trabajador
aislado (opcional para esta prueba). No necesitas claves de ningún servicio.

```bash
git clone https://github.com/DannyBaanks/ISyMarket.git
cd ISyMarket
bun install
ISYMARKET_DEV_SIGNUP=1 PEY_MODE=fixture ISYMARKET_DB=data/demo.sqlite bun run src/api/main.ts
```

Abre `http://127.0.0.1:8787`. En la barra superior verás el aviso **MODO FIXTURE** (cobros
simulados) y el botón **Nueva cuenta**.

1. Pulsa **Nueva cuenta** para crear un comerciante de prueba.
2. Entra a **Modo Fácil** (`/facil`), llena los cuatro pasos y **publica** la tienda.
3. Habilita el cobro simulado para el dueño de la tienda. Modo Fácil puede crear una cuenta
   distinta de la seleccionada en la portada. Desde otra terminal en el repositorio, consulta
   el usuario correspondiente al identificador de la tienda que acabas de publicar.

   ```bash
   bun -e 'import { Database } from "bun:sqlite"; const db = new Database("data/demo.sqlite", { readonly: true }); console.table(db.query("SELECT s.slug, u.handle FROM sites s JOIN providers p ON p.id=s.provider_id JOIN users u ON u.id=p.operator_user_id WHERE s.published_version_id IS NOT NULL").all());'
   ```

   Detén el servidor de prueba con Ctrl+C. Sustituye `USUARIO_DE_TU_TIENDA` por el valor de
   `handle` de esa fila y arranca de nuevo con la misma base.

   ```bash
   PEY_ACCOUNT_OWNER_HANDLE=USUARIO_DE_TU_TIENDA ISYMARKET_DEV_SIGNUP=1 PEY_MODE=fixture ISYMARKET_DB=data/demo.sqlite bun run src/api/main.ts
   ```

   Abre la tienda publicada desde el panel y haz un pedido como cliente. Aparece el QR CoDi.
4. Simula el pago. En el panel **Mi negocio**, el pedido pasa a **Pagado** sin que lo marques tú:
   el servidor recibe el aviso de pago simulado, lo verifica igual que lo haría con Pey y emite el
   recibo.
5. En **Caja**, cobra una venta de mostrador con QR.
6. En **Mi clientela**, agrega una clienta, anótale un pedido fiado, revisa su saldo y registra un
   abono: el abono es un cobro CoDi y el saldo baja solo cuando ese cobro se confirma.
7. En **Studio** (`/studio`), pide un cambio a CoDIA y apruébalo. En el panel del sitio puedes
   ver sus versiones y volver a una anterior.

Pruebas automatizadas y tipos:

```bash
bunx tsc --noEmit
PEY_MODE=fixture bun test
```

Recorridos de punta a punta sobre HTTP:

```bash
bun run scripts/demo_payment_fixture.ts   # pedido -> QR -> webhook firmado -> pagado -> recibo
bun run scripts/demo_slice.ts             # mercado: encargo -> contrato -> entrega -> aceptación
```

## 3. Cobro CoDi real con Pey (evidencia)

El 7 de diciembre de 2026 hicimos un cobro real de **$0.01 MXN** con la cuenta de la
Integradora. Todo está en `evidence/golive_20261207/`:

- `RESULTADO.md`: el recorrido completo y su cronología.
- `qr_attempto2_vigente_1639-1739.png`: el QR real generado con el API de Pey.
- `webhook_verificado.json`: el webhook `codi.qr.payment_received` con su firma verificada.
- `transaccion.json`: la transacción `01M99BBWD1J9Y5YAPVRQ113VWP` confirmada con Pey.
- `receipt.json`: el recibo; su huella SHA-256 se puede recalcular.
- `dashboard-live.png`: el panel con el pedido **Pagado · Confirmado por el banco**.
- `SHA256SUMS.txt`: verifica que los archivos no cambiaron con `sha256sum -c SHA256SUMS.txt`.

También quedaron registrados los intentos que fallaron (un QR que venció sin pagarse y una clave
sin CoDi habilitado): ninguno se mostró como pagado.

## 4. Qué está demostrado y qué no

- **Demostrado:** tienda, Modo Fácil, Studio con CoDIA, caja, libreta de fiado y cobro CoDi
  simulado; cobro CoDi real de $0.01 con la cuenta de la Integradora.
- **Construido, no demostrado en vivo:** cobro real a la cuenta propia de un comerciante distinto
  de la Integradora (registro de su cuenta con `register-bank-account` y verificación de titular).
- **No existe todavía:** comerciantes reales usando el producto, precio o comisión, ni app móvil.

## 5. Para revisar el código

- `docs/PAYMENTS.md`: cómo se cobra con Pey y por qué nunca se marca un pago sin confirmarlo.
- `docs/THREAT_MODEL.md`: amenazas y su evidencia.
- `docs/CLIENTELA.md`: la libreta de fiado.
- `src/payments/` y `src/commerce/orders.ts`: integración con el API de Pey.

ISyMarket es un proyecto independiente desarrollado para el Hackatón México 2026; no tiene
afiliación oficial con Pey ni con Banco de México.
