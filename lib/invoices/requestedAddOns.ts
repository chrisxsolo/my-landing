// The add-ons a client asked for on the inquiry form or in their message,
// turned into invoice lines priced from the rate card.
//
// These are requests, not agreements: every line found here is added with a
// review reason, so an invoice is never sent with an add-on nobody confirmed.
// An outfit count is read as a TOTAL unless the client's own words say
// "extra" or "additional", because a session already includes one outfit.

import type { AddOnOption } from "../invoiceDraft/addOns";
import { additionalCount, addOnOptionsForService, addOnShortLabel, INCLUDED_LOCATIONS, INCLUDED_OUTFITS } from "./rateCard";
import type { InvoiceItemInput } from "./types";

const NUMBER_WORDS: Readonly<Record<string, number>> = {
  one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, a: 1, an: 1,
};

const OUTFIT_KEYS = ["extraOutfit"] as const;
const LOCATION_KEYS = ["extraLocation", "secondLocation"] as const;

const ADDITIONAL = /\b(\d+|one|two|three|four|five|six|an?)\s+(?:extra|additional|more|added)\s+(outfit|location|spot)s?\b/gi;
const TOTAL = /\b(\d+|one|two|three|four|five|six)\s+(?:different\s+|total\s+)?(outfit|look|location|spot)s?\b/gi;

export interface RequestedAddOn {
  line: InvoiceItemInput;
  /** How the quantity was worked out, for the reviewer. */
  basis: string;
}

type Countable = "outfit" | "location";

function countOf(token: string): number {
  return NUMBER_WORDS[token.toLowerCase()] ?? Number(token);
}

function nounOf(word: string): Countable {
  return /outfit|look/i.test(word) ? "outfit" : "location";
}

/** The additional outfits and locations the text asks for. A stated "additional" count wins over a stated total. */
export function additionalFromText(text: string): Partial<Record<Countable, { additional: number; basis: string }>> {
  const found: Partial<Record<Countable, { additional: number; basis: string }>> = {};
  for (const match of text.matchAll(ADDITIONAL)) {
    const noun = nounOf(match[2]);
    found[noun] = { additional: countOf(match[1]), basis: `"${match[0].trim()}" in the client's message` };
  }
  for (const match of text.matchAll(TOTAL)) {
    const noun = nounOf(match[2]);
    if (found[noun]) continue;
    const total = countOf(match[1]);
    const included = noun === "outfit" ? INCLUDED_OUTFITS : INCLUDED_LOCATIONS;
    const additional = additionalCount(total, included);
    if (additional > 0) found[noun] = { additional, basis: `${total} ${noun}s in total, ${included} included` };
  }
  return found;
}

/** The names on the estimator's "Add-ons:" line, as the client's inquiry message carries them. */
export function addOnNamesFromInquiry(message: string): string[] {
  const line = /^Add-ons:\s*(.+)$/im.exec(message)?.[1] ?? "";
  return line.split(",").map((name) => name.trim().toLowerCase()).filter(Boolean);
}

function optionLine(option: AddOnOption, quantity: number): InvoiceItemInput {
  return { kind: "add_on", catalog_key: option.key, name: option.label, description: "", quantity, unit_cents: option.unitCents };
}

/** Whether the form's "Add-ons:" line names this add-on, by its full label or the estimator's short one. */
function namedOnForm(serviceKey: string, option: AddOnOption, names: readonly string[]): boolean {
  const labels = [option.label, addOnShortLabel(serviceKey, option.key)].filter((label): label is string => !!label).map((label) => label.toLowerCase());
  return names.some((name) => labels.includes(name));
}

function statedQuantity(key: string, counted: ReturnType<typeof additionalFromText>) {
  if ((OUTFIT_KEYS as readonly string[]).includes(key)) return counted.outfit;
  if ((LOCATION_KEYS as readonly string[]).includes(key)) return counted.location;
  return undefined;
}

/**
 * Add-on lines for what the client asked for. `already` are catalog keys the
 * invoice carries from an email agreement (the Rush preview), which are never
 * added twice.
 */
export function requestedAddOns(serviceKey: string, message: string, already: readonly string[] = []): RequestedAddOn[] {
  const names = addOnNamesFromInquiry(message);
  const counted = additionalFromText(message);
  return addOnOptionsForService(serviceKey)
    .filter((option) => !already.includes(option.key))
    .flatMap((option) => {
      const stated = statedQuantity(option.key, counted);
      if (stated) return [{ line: optionLine(option, stated.additional), basis: stated.basis }];
      return namedOnForm(serviceKey, option, names) ? [{ line: optionLine(option, 1), basis: "selected on the inquiry form" }] : [];
    });
}
