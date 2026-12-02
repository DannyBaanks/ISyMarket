# Escrow — propuesta de extensión (fase 4, SIMULADO)

> **Ningún saldo de esta sección es dinero real.** No genera derechos de retiro ni dispara transferencias.

## Payment Provider Interface

```ts
interface PaymentProvider {
  readonly id: string;                 // "pey" | "mock-escrow"
  readonly real: boolean;              // pey: true; mock: false (lo muestra la UI)
  readonly capabilities: ReadonlySet<"charge"|"status"|"confirm"|"hold"|"release"|"refund"|"dispute">;
  charge?(req): Promise<ChargeRef>;    // pey
  status?(ref): Promise<ChargeStatus>;
  hold?(contract, amount): Promise<HoldRef>;   // mock
  release?(hold, authorization): Promise<Receipt>;
  refund?(hold, authorization): Promise<Receipt>;
}
```
El adaptador pey declara sólo `charge|status|confirm`. Pedir `hold` a pey es un error de tipos y de ejecución.

## MockEscrowProvider
- Base de datos **separada** (`data/escrow_sim.sqlite`), ids `sim_…`, montos en un campo `sim_amount_cents`. Ninguna tabla real referencia a la simulada ni al revés.
- Libro de doble entrada: cuentas `sim:buyer:<id>`, `sim:hold:<contract>`, `sim:provider:<id>`. Invariante: la suma de todos los asientos = 0 y ningún hold queda negativo (comprobado en cada transacción y en pruebas de propiedades).
- Estados: `CREATED → FUNDED → HELD → RELEASED | REFUNDED`, `HELD → DISPUTED → RELEASED | REFUNDED`.
- `release` exige: `work_status = ACCEPTED` **o** decisión registrada de un intermediario sin conflicto de interés, más una autorización humana (`HUMAN_ONLY`). Idempotente por `hold_id`: una segunda liberación devuelve el mismo recibo y no crea asientos.
- Un evaluador IA sólo escribe informes; no tiene ruta hacia `release`.

## Panel de intermediación
Contrato, partes, estado de pago real (separado), estado simulado (rotulado SIMULADO), entregas, informes, reclamaciones, historial. El botón de liberación se habilita según estado y permisos; el intermediario nunca recibe fondos y no puede ser parte del contrato.

## Futuro
Sustituir `MockEscrowProvider` por un proveedor financiero autorizado requiere revisión jurídica, técnica y regulatoria. **La custodia real no está resuelta.**
