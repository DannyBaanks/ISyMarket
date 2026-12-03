import { invalid } from "../core/util";

/*
 Pure deterministic QuoteEngine for ISyMarket Commerce.
 Calculates line totals, discounts, shipping, and per-item tax (in basis points) strictly in integer centavos.
*/

export interface QuoteCatalogItem {
  sku: string;
  name: string;
  price_cents: number;
  tax_rate_bps?: number;
  shippable?: boolean;
}

export interface QuoteLineInput {
  sku: string;
  qty: number;
  variant?: Record<string, string>;
}

export interface QuoteLineResult {
  sku: string;
  name: string;
  unit_cents: number;
  qty: number;
  line_cents: number;
  tax_rate_bps: number;
  tax_cents: number;
  currency: "MXN";
  variant?: Record<string, string>;
}

export interface QuoteShippingRule {
  delivery_enabled?: boolean;
  flat_fee_cents?: number;
  free_over_cents?: number | null;
}

export interface OrderQuoteResult {
  currency: "MXN";
  items: QuoteLineResult[];
  subtotal_cents: number;
  discount_cents: number;
  tax_cents: number;
  shipping_cents: number;
  total_cents: number;
}

export function computeOrderQuote(input: {
  items: QuoteLineInput[];
  catalog: QuoteCatalogItem[];
  deliveryMode?: "PICKUP" | "DELIVERY";
  shippingRule?: QuoteShippingRule | null;
  discountCents?: number;
  /** "exclusive" adds tax_rate_bps on top of subtotal; "inclusive" extracts tax already inside price_cents (default MXN retail). */
  taxMode?: "exclusive" | "inclusive";
}): OrderQuoteResult {
  if (!Array.isArray(input.items) || !input.items.length) {
    throw invalid("items must be a non-empty list");
  }
  const bySku = new Map(input.catalog.map((c) => [c.sku, c]));
  const taxMode = input.taxMode ?? "inclusive";
  let subtotal = 0;
  let taxTotal = 0;
  const lines: QuoteLineResult[] = [];

  for (const raw of input.items) {
    const prod = bySku.get(raw.sku);
    if (!prod) throw invalid(`unknown sku: ${raw.sku}`);
    if (!Number.isInteger(raw.qty) || raw.qty < 1 || raw.qty > 99) {
      throw invalid(`qty for ${raw.sku} must be an integer 1..99`);
    }
    if (input.deliveryMode === "DELIVERY" && prod.shippable === false) {
      throw invalid(`${prod.name} solo está disponible para recoger en tienda`);
    }
    const lineCents = prod.price_cents * raw.qty;
    const rateBps = Number.isInteger(prod.tax_rate_bps) && (prod.tax_rate_bps ?? 0) > 0 ? prod.tax_rate_bps! : 0;
    const lineTax = rateBps === 0
      ? 0
      : taxMode === "exclusive"
        ? Math.round((lineCents * rateBps) / 10_000)
        : Math.round((lineCents * rateBps) / (10_000 + rateBps));
    subtotal += lineCents;
    taxTotal += lineTax;
    lines.push({
      sku: prod.sku,
      name: prod.name,
      unit_cents: prod.price_cents,
      qty: raw.qty,
      line_cents: lineCents,
      tax_rate_bps: rateBps,
      tax_cents: lineTax,
      currency: "MXN",
      ...(raw.variant && Object.keys(raw.variant).length ? { variant: raw.variant } : {}),
    });
  }

  const rawDiscount = input.discountCents ?? 0;
  if (!Number.isInteger(rawDiscount) || rawDiscount < 0) {
    throw invalid("discount_cents must be a non-negative integer");
  }
  const discount = Math.min(rawDiscount, subtotal);

  let shipping = 0;
  if (input.deliveryMode === "DELIVERY") {
    if (!input.shippingRule?.delivery_enabled) {
      throw invalid("home delivery is not enabled for this store");
    }
    const freeOver = input.shippingRule.free_over_cents ?? null;
    const flat = input.shippingRule.flat_fee_cents ?? 0;
    shipping = freeOver !== null && subtotal - discount >= freeOver ? 0 : flat;
  }

  const total = subtotal - discount + (taxMode === "exclusive" ? taxTotal : 0) + shipping;
  return {
    currency: "MXN",
    items: lines,
    subtotal_cents: subtotal,
    discount_cents: discount,
    tax_cents: taxTotal,
    shipping_cents: shipping,
    total_cents: total,
  };
}
