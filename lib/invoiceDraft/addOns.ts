// The add-ons an invoice can carry as their own line items. Every label and
// price is read from PRICING_CATALOG; an add-on the rate card only quotes
// ("Custom quote", "$25 / image") has no fixed price and is not offered here,
// so a person enters it in Pixieset by hand.

import { PRICING_CATALOG } from "../pricingCatalog";
import type { InvoiceServiceKey } from "./session";

export interface AddOnOption { key: string; label: string; unitCents: number }
export interface AddOnLine extends AddOnOption { quantity: number }

/** The catalog key of the couples Rush preview, the one add-on the thread can settle. */
export const RUSH_PREVIEW_ADD_ON_KEY = "rushPreview";

const { graduation, couples, families, maternity, elopement } = PRICING_CATALOG;

export const ADD_ONS_BY_SERVICE: Readonly<Record<InvoiceServiceKey, Readonly<Record<string, object>>>> = {
  graduation: graduation.addOns,
  "senior-portraits": {},
  family: families.addOns,
  "extended-family": families.addOns,
  couples: couples.addOns,
  engagement: couples.addOns,
  proposal: couples.addOns,
  elopement: elopement.addOns,
  maternity: maternity.addOns,
};

function priced(key: string, addOn: object): AddOnOption[] {
  const { label, price } = addOn as { label?: unknown; price?: unknown };
  return typeof label === "string" && typeof price === "number" && price > 0 ? [{ key, label, unitCents: Math.round(price * 100) }] : [];
}

/** The fixed-price add-ons this service's rate card sells. */
export function addOnOptionsFor(serviceKey: InvoiceServiceKey | null): AddOnOption[] {
  if (!serviceKey) return [];
  return Object.entries(ADD_ONS_BY_SERVICE[serviceKey]).flatMap(([key, addOn]) => priced(key, addOn));
}

/** What the add-on lines come to. */
export function addOnTotalCents(lines: readonly AddOnLine[]): number {
  return lines.reduce((sum, line) => sum + line.quantity * line.unitCents, 0);
}
