// What the current rate card says a line should cost. Read-only lookups into
// PRICING_CATALOG: nothing here holds a price of its own, and nothing here
// ever changes an invoice. It exists so a line that drifted from the rate
// card (a typo, an old price) is pointed out before the invoice is sent.

import { ADD_ONS_BY_SERVICE, addOnOptionsFor, type AddOnOption } from "../invoiceDraft/addOns";
import type { InvoiceServiceKey } from "../invoiceDraft/session";
import { couplesCatalogPackages } from "../packageCatalog";
import { PRICING_CATALOG } from "../pricingCatalog";

const { graduation, families, maternity } = PRICING_CATALOG;

const dollarsToCents = (dollars: number) => Math.round(dollars * 100);

/** Packages with one fixed price, by the name they carry on an invoice. Group and hand-quoted sessions are not here. */
const FIXED_PACKAGES: ReadonlyMap<string, number> = new Map([
  ...Object.values(graduation.packages).map((pkg) => [pkg.label.toLowerCase(), dollarsToCents(pkg.price)] as const),
  ...couplesCatalogPackages("internal").map((pkg) => [pkg.label.toLowerCase(), dollarsToCents(pkg.price)] as const),
  ...Object.values(families.packages).map((pkg) => [pkg.label.toLowerCase(), dollarsToCents(pkg.price)] as const),
  [maternity.label.toLowerCase(), dollarsToCents(maternity.price)],
]);

export const INVOICE_SERVICE_LABELS: Readonly<Record<InvoiceServiceKey, string>> = {
  graduation: "Graduation photography",
  "senior-portraits": "Senior portraits",
  family: "Family photography",
  "extended-family": "Extended family photography",
  couples: "Couples photography",
  engagement: "Engagement photography",
  proposal: "Proposal photography",
  elopement: "Elopement photography",
  maternity: "Maternity photography",
};

export function isInvoiceServiceKey(value: string): value is InvoiceServiceKey {
  return value in INVOICE_SERVICE_LABELS;
}

export function serviceLabelFor(serviceKey: string): string {
  return isInvoiceServiceKey(serviceKey) ? INVOICE_SERVICE_LABELS[serviceKey] : "";
}

/** The rate-card price of a package sold at one fixed price, or null when the name is not such a package. */
export function fixedPackageCents(itemName: string): number | null {
  return FIXED_PACKAGES.get(itemName.trim().toLowerCase()) ?? null;
}

/** The fixed-price add-ons this service sells, with the rate card's current prices. */
export function addOnOptionsForService(serviceKey: string): AddOnOption[] {
  return isInvoiceServiceKey(serviceKey) ? addOnOptionsFor(serviceKey) : [];
}

/** The estimator's short wording for an add-on ("Extra outfit"), which is what an inquiry's "Add-ons:" line carries. */
export function addOnShortLabel(serviceKey: string, catalogKey: string): string | null {
  if (!isInvoiceServiceKey(serviceKey)) return null;
  const { shortLabel } = (ADD_ONS_BY_SERVICE[serviceKey][catalogKey] ?? {}) as { shortLabel?: unknown };
  return typeof shortLabel === "string" ? shortLabel : null;
}

export function addOnRateCents(serviceKey: string, catalogKey: string): number | null {
  return addOnOptionsForService(serviceKey).find((option) => option.key === catalogKey)?.unitCents ?? null;
}

/** How many outfits or locations a package includes before an "additional" one is charged. Always one today. */
export const INCLUDED_OUTFITS = 1;
export const INCLUDED_LOCATIONS = 1;

/** "Three outfits" on a session that includes one is two additional outfits, never three. */
export function additionalCount(total: number, included: number): number {
  return Math.max(0, Math.trunc(total) - included);
}
