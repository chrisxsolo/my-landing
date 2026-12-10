// Invoice arithmetic. Everything is integer cents; nothing here uses a
// floating-point dollar amount except to print or to read what a person typed.

import { MAX_INVOICE_CENTS } from "./constants";

export interface PricedLine {
  kind: string;
  quantity: number;
  unit_cents: number;
}

export interface InvoiceTotals {
  subtotalCents: number;
  discountCents: number;
  taxCents: number;
  totalCents: number;
}

const DISCOUNT_KIND = "discount";

/** "$1,234.50". Negative amounts print with a leading minus. */
export function formatCents(cents: number): string {
  const sign = cents < 0 ? "-" : "";
  const abs = Math.abs(Math.trunc(cents));
  const dollars = Math.floor(abs / 100).toLocaleString("en-US");
  return `${sign}$${dollars}.${String(abs % 100).padStart(2, "0")}`;
}

/**
 * Reads an amount a person typed ("$1,250", "212.5", "75.50") as cents.
 * Returns null for anything that is not a plain non-negative amount with at
 * most two decimals, so "12.345" or "1e3" is never silently rounded.
 */
export function parseMoneyToCents(input: string | number | null | undefined): number | null {
  const text = String(input ?? "").trim().replace(/^\$/, "").replace(/,/g, "");
  const match = /^(\d{1,7})(?:\.(\d{1,2}))?$/.exec(text);
  if (!match) return null;
  const cents = Number(match[1]) * 100 + Number((match[2] ?? "").padEnd(2, "0"));
  return cents <= MAX_INVOICE_CENTS ? cents : null;
}

export function lineAmountCents(line: Pick<PricedLine, "quantity" | "unit_cents">): number {
  return line.quantity * line.unit_cents;
}

/**
 * Subtotal, discounts, tax and total for a set of lines. The database
 * function save_invoice does the same sum; the two must agree, and a test
 * holds them together.
 */
export function computeInvoiceTotals(lines: readonly PricedLine[], taxRateBps = 0): InvoiceTotals {
  const sum = (kindIsDiscount: boolean) => lines
    .filter((line) => (line.kind === DISCOUNT_KIND) === kindIsDiscount)
    .reduce((total, line) => total + lineAmountCents(line), 0);
  const subtotalCents = sum(false);
  const discountCents = sum(true);
  const taxableCents = Math.max(subtotalCents - discountCents, 0);
  const taxCents = Math.round((taxableCents * taxRateBps) / 10_000);
  return { subtotalCents, discountCents, taxCents, totalCents: subtotalCents - discountCents + taxCents };
}
