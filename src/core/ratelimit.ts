// Fixed-window counters in process memory. Enough for a single-node MVP; a multi-node deployment
// needs a shared store (registered in ROADMAP). Keys never contain token values, only ids/IPs.

export interface Limit {
  max: number;
  windowS: number;
}

export interface Limits {
  /** Any request, per client IP. */
  global: Limit;
  /** POST /v1/users, per client IP. */
  signup: Limit;
  /** Failed authentications (401), per client IP. Over the limit every authenticated route answers 429. */
  authFail: Limit;
  /** Sensitive writes (tokens, awards, signatures, decisions, payments), per principal. */
  sensitive: Limit;
  /** pey webhooks, per client IP. */
  webhook: Limit;
  /** MCP over HTTP, per user. */
  mcp: Limit;
  /** Anonymous store actions (create order, ask for a charge), per client IP. */
  shop: Limit;
}

export const DEFAULT_LIMITS: Limits = {
  global: { max: 600, windowS: 60 },
  signup: { max: 10, windowS: 600 },
  authFail: { max: 30, windowS: 600 },
  sensitive: { max: 60, windowS: 60 },
  webhook: { max: 240, windowS: 60 },
  mcp: { max: 240, windowS: 60 },
  shop: { max: 30, windowS: 60 },
};

export class RateLimiter {
  private buckets = new Map<string, { start: number; n: number }>();
  constructor(
    public readonly limits: Limits = DEFAULT_LIMITS,
    private now: () => number = Date.now,
  ) {}

  private bucket(name: keyof Limits, key: string) {
    const lim = this.limits[name];
    const k = name + "\n" + key;
    const t = this.now();
    let b = this.buckets.get(k);
    if (!b || t - b.start >= lim.windowS * 1000) {
      b = { start: t, n: 0 };
      this.buckets.set(k, b);
      if (this.buckets.size > 50_000) this.sweep();
    }
    return { b, lim, t };
  }

  /** Count one hit. Returns seconds to wait when over the limit, else 0. */
  hit(name: keyof Limits, key: string): number {
    const { b, lim, t } = this.bucket(name, key);
    b.n++;
    return b.n > lim.max ? Math.max(1, Math.ceil((b.start + lim.windowS * 1000 - t) / 1000)) : 0;
  }

  /** Check without counting (used for the auth-failure gate). */
  blocked(name: keyof Limits, key: string): number {
    const { b, lim, t } = this.bucket(name, key);
    return b.n >= lim.max ? Math.max(1, Math.ceil((b.start + lim.windowS * 1000 - t) / 1000)) : 0;
  }

  private sweep() {
    const t = this.now();
    for (const [k, b] of this.buckets) if (t - b.start > 3600_000) this.buckets.delete(k);
  }
}
