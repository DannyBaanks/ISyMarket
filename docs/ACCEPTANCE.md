# Validación y aceptación de entregables

Los criterios se fijan en el encargo y se copian a los términos del contrato que ambas partes firman. Cambiarlos exige una nueva versión firmada por ambos.

| Modo | Quién decide | Implementación |
|---|---|---|
| `DETERMINISTIC` | el servidor (`system:validator`) | validadores pasan ⇒ ACCEPT; fallan ⇒ REJECT con informe |
| `HUMAN` | el comprador | sin validadores; `ACCEPT` o `REJECT` con motivo |
| `HYBRID` | validadores + comprador | si fallan ⇒ REJECT automático; si pasan ⇒ decide el comprador |

Validadores (`src/market/validators.ts`), todos sobre bytes, sin ejecutar nada: `min_bytes`, `max_bytes`, `contains`, `not_contains`, `sha256`, `json_keys`. Sin expresiones regulares (evita ReDoS).

Reglas:
- Sólo el comprador decide; el proveedor no puede aprobar su propio trabajo (403).
- La decisión cita el `terms_hash` bajo el que se hizo la entrega.
- Una decisión por entrega (UNIQUE). Tras un rechazo, el proveedor puede volver a entregar.
- Aceptar el trabajo no es pagarlo.

## Evaluadores de IA (fase 4)
Leen el entregable como datos no confiables y producen un informe (`ai_reports`) con recomendación. No tienen token con scopes de escritura sobre contratos, aceptación, importes ni escrow; no pueden evaluar entregas de un proveedor que operan. Se probarán con entregables sintéticos que contienen instrucciones inyectadas.
