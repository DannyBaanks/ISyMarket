import { invalid, sha256Hex } from "../core/util";
import { VALIDATION_MODES } from "./catalog";

// Deterministic acceptance checks. They read the deliverable as inert bytes: nothing is executed,
// parsed as code, or forwarded to a model. Validators are fixed in the signed contract terms, so the
// provider cannot change the tests that judge its own work.

export type Validator =
  | { type: "min_bytes"; value: number }
  | { type: "max_bytes"; value: number }
  | { type: "contains"; value: string }
  | { type: "not_contains"; value: string }
  | { type: "sha256"; value: string }
  | { type: "json_keys"; value: string[] };

export interface Acceptance {
  mode: (typeof VALIDATION_MODES)[number];
  criteria: string[];
  validators: Validator[];
}

export function parseAcceptance(raw: unknown): Acceptance {
  const o = (raw ?? {}) as Record<string, unknown>;
  const mode = (o.mode ?? "HUMAN") as Acceptance["mode"];
  if (!VALIDATION_MODES.includes(mode)) throw invalid("acceptance.mode must be DETERMINISTIC, HUMAN or HYBRID");
  const criteria = Array.isArray(o.criteria) ? o.criteria.map((c) => String(c).slice(0, 500)).slice(0, 32) : [];
  const vs = Array.isArray(o.validators) ? o.validators : [];
  if (vs.length > 16) throw invalid("at most 16 validators");
  const validators = vs.map(parseValidator);
  if (mode !== "HUMAN" && validators.length === 0) throw invalid(`${mode} acceptance needs at least one validator`);
  if (mode === "HUMAN" && validators.length) throw invalid("HUMAN acceptance takes no validators (use HYBRID)");
  if (criteria.length === 0 && validators.length === 0) throw invalid("acceptance needs criteria or validators");
  return { mode, criteria, validators };
}

function parseValidator(v: unknown): Validator {
  const o = (v ?? {}) as Record<string, unknown>;
  switch (o.type) {
    case "min_bytes":
    case "max_bytes":
      if (typeof o.value !== "number" || !Number.isSafeInteger(o.value) || o.value < 0) throw invalid(`${o.type} needs a non-negative integer`);
      return { type: o.type, value: o.value };
    case "contains":
    case "not_contains":
      if (typeof o.value !== "string" || !o.value || o.value.length > 500) throw invalid(`${o.type} needs a 1..500 char string`);
      return { type: o.type, value: o.value };
    case "sha256":
      if (typeof o.value !== "string" || !/^[0-9a-f]{64}$/.test(o.value)) throw invalid("sha256 needs 64 lowercase hex chars");
      return { type: "sha256", value: o.value };
    case "json_keys":
      if (!Array.isArray(o.value) || !o.value.length || o.value.some((k) => typeof k !== "string")) throw invalid("json_keys needs string[]");
      return { type: "json_keys", value: o.value as string[] };
    default:
      throw invalid(`unknown validator type ${String(o.type)}`);
  }
}

export interface ValidationReport {
  passed: boolean;
  results: Array<{ validator: Validator; passed: boolean; detail: string }>;
}

export function runValidators(content: string, validators: Validator[]): ValidationReport {
  const bytes = Buffer.byteLength(content, "utf8");
  const results = validators.map((v) => {
    switch (v.type) {
      case "min_bytes":
        return { validator: v, passed: bytes >= v.value, detail: `${bytes} bytes` };
      case "max_bytes":
        return { validator: v, passed: bytes <= v.value, detail: `${bytes} bytes` };
      case "contains":
        return { validator: v, passed: content.includes(v.value), detail: content.includes(v.value) ? "found" : "missing" };
      case "not_contains":
        return { validator: v, passed: !content.includes(v.value), detail: content.includes(v.value) ? "present" : "absent" };
      case "sha256": {
        const h = sha256Hex(content);
        return { validator: v, passed: h === v.value, detail: h };
      }
      case "json_keys": {
        try {
          const j = JSON.parse(content);
          const ok = j && typeof j === "object" && !Array.isArray(j) && v.value.every((k) => Object.hasOwn(j, k));
          return { validator: v, passed: !!ok, detail: ok ? "keys present" : "missing keys" };
        } catch {
          return { validator: v, passed: false, detail: "not valid JSON" };
        }
      }
    }
  });
  return { passed: results.every((r) => r.passed), results };
}
