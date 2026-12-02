// Small primitives shared by every module: errors, ids, canonical JSON, hashing.

export class MarketError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string,
  ) {
    super(message);
  }
}

export const invalid = (m: string) => new MarketError(400, "INVALID_REQUEST", m);
export const unauthenticated = (m = "missing or invalid token") => new MarketError(401, "UNAUTHENTICATED", m);
export const forbidden = (m: string) => new MarketError(403, "FORBIDDEN", m);
export const notFound = (m: string) => new MarketError(404, "NOT_FOUND", m);
export const conflict = (m: string, code = "CONFLICT") => new MarketError(409, code, m);

const B32 = "0123456789abcdefghjkmnpqrstvwxyz";

/** Sortable id: prefix + 10 chars of ms time + 16 random chars (Crockford-ish base32). */
export function newId(prefix: string): string {
  let t = Date.now();
  let time = "";
  for (let i = 0; i < 10; i++) {
    time = B32[t % 32] + time;
    t = Math.floor(t / 32);
  }
  const rnd = crypto.getRandomValues(new Uint8Array(16));
  let r = "";
  for (const b of rnd) r += B32[b % 32];
  return `${prefix}_${time}${r}`;
}

/** Deterministic JSON: sorted keys, no undefined, finite numbers only. Basis of every hash. */
export function canonical(v: unknown): string {
  if (v === null) return "null";
  if (typeof v === "number") {
    if (!Number.isFinite(v)) throw invalid("non-finite number in canonical JSON");
    return JSON.stringify(v);
  }
  if (typeof v === "string" || typeof v === "boolean") return JSON.stringify(v);
  if (Array.isArray(v)) return "[" + v.map(canonical).join(",") + "]";
  if (typeof v === "object") {
    const o = v as Record<string, unknown>;
    return (
      "{" +
      Object.keys(o)
        .filter((k) => o[k] !== undefined)
        .sort()
        .map((k) => JSON.stringify(k) + ":" + canonical(o[k]))
        .join(",") +
      "}"
    );
  }
  throw invalid(`unsupported value in canonical JSON: ${typeof v}`);
}

export function sha256Hex(data: string | Uint8Array): string {
  return new Bun.CryptoHasher("sha256").update(data).digest("hex");
}

export const nowIso = () => new Date().toISOString();

// ---- tiny input validation (no dependency) ----

export function str(o: Record<string, unknown>, k: string, opts: { min?: number; max?: number; optional?: boolean } = {}): string {
  const v = o[k];
  if (v === undefined || v === null) {
    if (opts.optional) return "";
    throw invalid(`${k} is required`);
  }
  if (typeof v !== "string") throw invalid(`${k} must be a string`);
  const s = v.trim();
  if (s.length < (opts.min ?? (opts.optional ? 0 : 1))) throw invalid(`${k} is too short`);
  if (s.length > (opts.max ?? 2000)) throw invalid(`${k} is too long (max ${opts.max ?? 2000})`);
  return s;
}

export function int(o: Record<string, unknown>, k: string, opts: { min?: number; max?: number; optional?: boolean } = {}): number {
  const v = o[k];
  if (v === undefined || v === null) {
    if (opts.optional) return 0;
    throw invalid(`${k} is required`);
  }
  if (typeof v !== "number" || !Number.isSafeInteger(v)) throw invalid(`${k} must be an integer`);
  if (opts.min !== undefined && v < opts.min) throw invalid(`${k} must be >= ${opts.min}`);
  if (opts.max !== undefined && v > opts.max) throw invalid(`${k} must be <= ${opts.max}`);
  return v;
}

export function oneOf<T extends string>(o: Record<string, unknown>, k: string, allowed: readonly T[], dflt?: T): T {
  const v = o[k] ?? dflt;
  if (typeof v !== "string" || !(allowed as readonly string[]).includes(v)) {
    throw invalid(`${k} must be one of ${allowed.join(", ")}`);
  }
  return v as T;
}

export function strList(o: Record<string, unknown>, k: string, opts: { maxItems?: number; maxLen?: number } = {}): string[] {
  const v = o[k];
  if (v === undefined || v === null) return [];
  if (!Array.isArray(v)) throw invalid(`${k} must be an array of strings`);
  if (v.length > (opts.maxItems ?? 32)) throw invalid(`${k} has too many items`);
  return v.map((x, i) => {
    if (typeof x !== "string" || !x.trim()) throw invalid(`${k}[${i}] must be a non-empty string`);
    if (x.length > (opts.maxLen ?? 500)) throw invalid(`${k}[${i}] is too long`);
    return x.trim();
  });
}

export function asObject(v: unknown): Record<string, unknown> {
  if (v === null || typeof v !== "object" || Array.isArray(v)) throw invalid("body must be a JSON object");
  return v as Record<string, unknown>;
}
