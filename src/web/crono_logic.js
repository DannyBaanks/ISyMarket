/**
 * ISyMarket — cronómetro de pedidos en línea: lógica pura, sin DOM.
 * Compartida entre el panel (/app, vista «Mi negocio») y las pruebas automatizadas.
 *
 * El plazo se deriva SIEMPRE del servidor: `paid_at` (fecha de pago confirmado) más los
 * `prep_minutes` que la clienta aceptó. Por eso el reloj sobrevive recargas y pestañas:
 * nada del estado local define el plazo, sólo lo pinta.
 */

/** Umbrales del reloj: amarillo a ≤15 min, naranja a ≤10 min, rojo (atraso) al llegar a 0. */
export const CRONO_WARN_MS = 15 * 60_000;
export const CRONO_HOT_MS = 10 * 60_000;

/**
 * ¿Este pedido pertenece al cronómetro del panel?
 * En línea, con pago confirmado (`paid_at` sólo se llena cuando el estado es PAID), tiempo
 * aceptado por la clienta y aún sin estar LISTO o ENTREGADO (la entrega vive en su propia tabla).
 */
export function cronoPending(order) {
  if (!order || order.channel !== "ONLINE" || typeof order.paid_at !== "string") return false;
  if (order.negotiation_status !== "ACCEPTED" || !(Number(order.prep_minutes) > 0)) return false;
  return order.fulfillment_status !== "READY" && order.fulfillment_status !== "DELIVERED";
}

/** Milisegundos que faltan del plazo acordado (negativo = atraso), medidos desde el pago. */
export function cronoRemainingMs(order, now = Date.now()) {
  const paid = Date.parse(order.paid_at);
  if (!Number.isFinite(paid) || !(Number(order.prep_minutes) > 0)) return NaN;
  return paid + Number(order.prep_minutes) * 60_000 - now;
}

/** Tono del reloj: verde >15 min, amarillo ≤15, naranja ≤10, rojo al llegar a 0. */
export function cronoTone(remainingMs) {
  if (!(remainingMs > 0)) return "late";
  if (remainingMs <= CRONO_HOT_MS) return "hot";
  if (remainingMs <= CRONO_WARN_MS) return "warn";
  return "ok";
}

const mmss = (ms) => {
  const s = Math.floor(Math.abs(ms) / 1000);
  return `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;
};

/** Texto del reloj: cuenta regresiva («quedan 08:32»); en 0, el atraso crece («atraso 03:12»). */
export function cronoClock(remainingMs) {
  const late = !(remainingMs > 0);
  return { late, time: mmss(remainingMs), label: (late ? "atraso " : "quedan ") + mmss(remainingMs) };
}

/** Fracción 0..1 del plazo que AÚN QUEDA desde el pago (ancho del carril de tiempo
 * restante): 1 al pagar (casi lleno), 0 al vencer (vacío). Se vacía con el reloj. */
export function cronoProgress(remainingMs, prepMinutes) {
  const total = Number(prepMinutes) * 60_000;
  if (!(total > 0) || !Number.isFinite(remainingMs)) return 0;
  return Math.min(1, Math.max(0, remainingMs / total));
}
