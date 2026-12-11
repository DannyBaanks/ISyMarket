# Mi clientela · Libreta del fiado — contrato para el frontend

> Para: frontend del panel del comerciante (`/`, vista «Mi negocio»). P0 del compose
> `mi-clientela-fiado-fidelizacion-v01` (isymem). Backend: rama `feat/fiado-clientela`.
> Todo el texto de pantalla está ya decidido aquí; no hay que inventarlo.
>
> **Estado:** ya está implementado en el panel (pestaña «Mi clientela» en el sitio, fila de
> libreta en la Caja, tarjeta en el panel del negocio). Esto que sigue es el contrato que esa
> implementación respeta — pule sobre él, no lo reinventes.

## La idea en una línea

Doña Chonita se lleva la despensa hoy y paga el viernes. En ISyMarket eso es: un
pedido POS **anotado a su clienta**, con **fecha prometida opcional**, y cuando
paga, un **abono** — un cobro CoDi de monto elegido que baja la libreta centavo a
centavo. **ISyMarket nunca mueve dinero al fiar** (fiado ≠ cobrado) ni cobra
intereses: solo registra lo que el comerciante decide.

## Modelo (lo único que hay que entender)

- **Clienta** (`cus_…`): existe dentro de UNA tienda. Nombre o apodo; contacto y nota
  opcionales. Datos mínimos; no se necesita cuenta de plataforma para nadie.
- **Fiado**: un pedido POS normal con `customer_id` y (opcional) `due_at`. No hay
  entidad "fiado": es el pedido quien la lleva.
- **Saldo**: SIEMPRE derivado, nunca se edita: `Σ (total − pagado)` de los pedidos
  `OPEN` con esa clienta. Nadie puede teclear un saldo.
- **Abono**: cobra a la clienta un monto elegido sobre UN pedido (el que el
  comerciante señale); se confirma por el mismo camino que todo cobro (webhook
  firmado + verificación contra el banco) y solo entonces baja el saldo.
- **No existe en P0**: intereses/promociones/puntajes/recordatorios/apartados.
  Si sale en pantalla, es un bug.

## Errores que el frontend debe saber mostrar

| HTTP | code | Cuándo | Qué mostrar |
|---|---|---|---|
| 400 | `not "amount_cents must be 1..{saldo}"` | monto cero o mayor al saldo | «El abono no puede ser cero ni mayor a lo que debe.» |
| 404 | `site not found` / `customer not found` | tienda ajena o clienta de otro | «Ese negocio no es tuyo» / «Esa clienta no es de esta tienda.» |
| 409 | `INVALID_STATE` | ver cada caso | ver casos abajo |
| 409 | `PAYMENT_NOT_ELIGIBLE` | la tienda no puede cobrar todavía | el mensaje existente de la caja |

Casos 409 `INVALID_STATE` con su copy:
- `order is PAID` → «Este pedido ya está pagado.»
- `a payment is being settled for this order` → «Hay un cobro en camino; espera la confirmación del banco.»
- `this order already has settled payments; cancelling it requires a refund policy` → «Este fiado ya tiene abonos; no se puede cancelar así. Registra el problema con soporte.»
- `nothing left to charge on this order` → «A esta clienta ya no le debes cobrar nada aquí.»

## Endpoints

Autenticación: token humano del comerciante (Bearer), como el resto del panel.
Todo el texto de clienta entra y sale como **texto**: nunca se interpreta.

### 1. Alta de clienta

```
POST /v1/sites/{siteId}/customers
{ "display_name": "Chonita", "contact": "55 1234 5678", "note": "Vecina de la 5" }   // todo opcional menos display_name
→ 201 { id: "cus_…", site_id, display_name, contact, note, created_at, updated_at,
         outstanding_cents: 0, open_orders: 0, next_due_at: null }
```
Validaciones: nombre apodado 1–80 caracteres (se limpia de caracteres de control);
contacto ≤60; nota ≤200. Sin estos límites → 400 con el mensaje tal cual.

### 2. Libreta completa

```
GET /v1/sites/{siteId}/customers
→ 200 { customers: [ { id, display_name, contact, note, outstanding_cents, open_orders, next_due_at, … } ] }
```
Ordenada por `outstanding_cents` desc (la que más debe, primero). No paginado (≤500).

### 3. Ficha de la clienta

```
GET /v1/sites/{siteId}/customers/{customerId}
→ 200 { id, display_name, contact, note, outstanding_cents, open_orders, next_due_at,
        orders: [ { id, channel, concept, total_cents, status, due_at, created_at } ] }   // últimos 50, ya derivado
```

### 4. Anotar en su cuenta (venta de mostrador a fiado)

```
POST /v1/sites/{siteId}/pos-orders
{ "amount_cents": 21000, "concept": "Despensa", "customer_id": "cus_…", "due_at": "2026-12-12" }
→ 201 { order: { id, total_cents, status: "OPEN", paid_cents: 0, balance_cents: 21000,
                 customer_id, due_at, concept, … }, order_token }
```
- Igual que siempre si no pasa `customer_id`: venta de mostrador normal.
- `due_at` opcional (fecha ISO; el servidor la normaliza). Validar `customer_id` ajeno → 400.
- Con productos también funciona: pasa `items` en vez de `amount_cents` (precios del servidor, como hoy).

### 5. Pedidos con clienta (lista)

```
GET /v1/sites/{siteId}/orders
→ 200 [ { id, channel, total_cents, concept, status, customer_id, due_at, created_at }, … ]
```

### 6. Estado de un pedido

```
GET /v1/orders/{orderId}      (merchant token)
→ 200 { id, status, total_cents, paid_cents, balance_cents, customer_id, due_at,
        payment: { id, method, status, amount_cents, qr_string, qr_image, … } | null, … }
```
Campos nuevos: `paid_cents` (abonado verificado), `balance_cents`
(`total − pagado` si `OPEN`, si no `0`).

### 7. Pedir un abono (cobro de monto elegido)

```
POST /v1/orders/{orderId}/pay
{ "method": "QR", "amount_cents": 5000 }     // amount_cents OPCIONAL
→ 201 { …order con payment.status "REQUESTED", payment.amount_cents, qr_string, qr_image, expires_at… }
```
- Sin `amount_cents`: cobra **exactamente el saldo** (el servidor decide, no el cliente).
- Con `amount_cents`: 1 centavo … saldo. Fuera de rango → 400.
- Un solo cobro abierto por pedido: mientras haya un QR vivo, `pay` devuelve el
  existente (no crea otro). Si vence, `pay` ya crea uno nuevo sobre el mismo pedido.
- Confirmación: igual que hoy — poll con `POST /v1/orders/{orderId}/refresh`.
  «Confirmado por el banco» solo cuando `payment.status` llega a `CONFIRMED`.
  Un abono NO liquidado deja el pedido `OPEN` con `balance_cents` actualizado.

### 8. Recibo al liquidar el pedido

`GET /v1/orders/{orderId}/receipt` devuelve el recibo y su `receipt_sha256`. Si hubo varios
abonos, `receipt.settlements` enumera las transacciones acreditadas en el orden en que se
asentaron, con su importe en centavos, fecha y método. El desglose forma parte del hash.
`receipt.pey` identifica el pago que liquidó el saldo, incluso si su confirmación llegó después
de emitir otro QR. Los recibos de un solo pago conservan su formato y hash anteriores.

## Estados que pueden aparecer en la ficha del pedido

| Estado | paid_cents | balance_cents | Qué se muestra |
|---|---|---|---|
| `OPEN` recién anotado | 0 | = total | «Le anotaste $210.00» |
| `OPEN` con abono | > 0 | = total − paid | «Te ha pagado $50.00; le faltan $160.00» |
| `PAID` | = total | 0 | «Liquidado» |
| `CANCELLED` | 0 | 0 | «Cancelado» (con abonos NO se puede cancelar → 409) |

## Tres decisiones de mostrador (copy final de pantalla)

En «Nueva venta de mostrador», tras el monto/productos:

1. **«Cobrar ahora»** → flujo POS de siempre (sin clienta).
2. **«Cobrar antes del viernes»** (solo con clienta elegida y fecha) → POS con
   `customer_id` + `due_at`, y lanza el QR del total.
3. **«Anotar en su cuenta»** (solo con clienta elegida) → POS con `customer_id`,
   sin cobro. Aviso: «Ya está en su libreta. Nada se cobró.»

En «Mi clientela» (nueva vista dentro de Mi negocio):
- Tercios de estado: **«Me deben»** (outstanding > 0) · **«Por cobrar hoy»**
  (`next_due_at` ≤ hoy) · **«Al corriente»** (outstanding = 0).
- Ficha: saldo grande en cifras tabulares, **«Pedir abono»** (monto elegido → QR del
  abono), «Abrir libreta» (historial), fecha prometida si existe.

Frases prohibidas en pantalla: «crédito», «préstamo», «interés», «cobranza»,
«wallet», «saldo disponible para ti» (el saldo es del comerciante). Nunca sumar
cobros del modo prueba con los reales: el banner de modo ya existe y sigue mandando.

## Reglas de seguridad que el frontend debe respetar

- Todo lo que viene de la clienta o del comerciante se pinta como texto (textContent),
  igual que el resto del panel.
- `balance_cents` / `outstanding_cents` NUNCA se calculan en el cliente para escribirlos
  al servidor: se leen. El precio siempre es el del servidor.
- Si `payment.status` es `EXPIRED`, mostrar «El código venció» + botón «Generar código
  nuevo» (POST pay otra vez): la deuda no venció, solo el QR.
- «Confirmado por el banco» solo tras settlement; nunca por la palabra de nadie.

## Cómo probar hoy mismo

- **Backend local Bun** (recomendado): `ISYMARKET_DEV_SIGNUP=1 PEY_MODE=fixture
  PEY_ACCOUNT_OWNER_HANDLE=tu_handle ISYMARKET_DB=data/dev.sqlite bun run src/api/main.ts`
  — dos pasos por abono en fixture, como en la caja: `POST /v1/orders/{orderId}/pay`
  (crea el cobro y su QR) y luego `POST /v1/dev/fixture/orders/{orderId}/pay` (simula
  que el banco paga y entrega el webhook firmado).
- **Pruebas automatizadas de referencia**: `tests/clientela.test.ts` — cada gate con
  cantidades exactas (125+85=210, abono 50→160, liquidación→0).
- La **demo estática de Pages aún no** tiene estos endpoints en su shim; darlos de alta
  aquí es tarea aparte y no bloquea el panel.
