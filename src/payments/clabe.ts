// Mexican 18-digit CLABE validation (Banxico check-digit algorithm).
// Only digits are retained; full CLABE numbers are never persisted or exposed publicly by ISyMarket.

import { MarketError } from "../core/util";

const WEIGHTS = [3, 7, 1] as const;

export function normalizeClabe(raw: string): string {
  return String(raw || "").replace(/[\s-]+/g, "").trim();
}

export function isValidClabe(raw: string): boolean {
  const digits = normalizeClabe(raw);
  if (!/^\d{18}$/.test(digits)) return false;
  let sum = 0;
  for (let i = 0; i < 17; i++) {
    sum += (Number(digits[i]) * WEIGHTS[i % 3]!) % 10;
  }
  const checkDigit = (10 - (sum % 10)) % 10;
  return checkDigit === Number(digits[17]);
}

export function assertValidClabe(raw: string): string {
  const digits = normalizeClabe(raw);
  if (!/^\d{18}$/.test(digits)) {
    throw new MarketError(400, "INVALID_CLABE", "La CLABE debe tener exactamente 18 dígitos.");
  }
  if (!isValidClabe(digits)) {
    throw new MarketError(400, "INVALID_CLABE", "El dígito verificador de la CLABE no es válido. Revisa los 18 dígitos.");
  }
  return digits;
}
