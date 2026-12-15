/** Pedido en línea tal como lo devuelve GET /v1/sites/:id/orders (lista del comerciante). */
export interface CronoOrder {
  id?: string;
  channel?: string | null;
  paid_at?: string | null;
  negotiation_status?: string | null;
  prep_minutes?: number | null;
  fulfillment_status?: string | null;
  [key: string]: unknown;
}

export declare const CRONO_WARN_MS: number;
export declare const CRONO_HOT_MS: number;

export declare function cronoPending(order: CronoOrder | null | undefined): boolean;

export declare function cronoRemainingMs(order: CronoOrder, now?: number): number;

export declare function cronoTone(remainingMs: number): "ok" | "warn" | "hot" | "late";

export declare function cronoClock(remainingMs: number): { late: boolean; time: string; label: string };

export declare function cronoProgress(remainingMs: number, prepMinutes: number | null | undefined): number;
