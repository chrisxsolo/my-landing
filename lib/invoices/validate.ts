// What stops an invoice from being issued, and what a person should glance at
// first. One list for the editor, the Send button and the server, so the
// screen and the database never disagree about whether an invoice may go out.
// (issue_invoice in the migration refuses the same structural problems.)

import type { KnownPlace } from "../locations/places";
import { resolveSessionPlace, sanFranciscoVerdict } from "../locations/sessionPlace";
import { computeInvoiceTotals, formatCents } from "./money";
import { addOnRateCents, fixedPackageCents } from "./rateCard";
import { scheduleDifferenceCents } from "./schedule";
import type { InvoiceFieldsInput, InvoiceItemInput, InvoiceScheduleInput } from "./types";

export interface InvoiceCheckInput {
  fields: InvoiceFieldsInput;
  items: readonly InvoiceItemInput[];
  schedule: readonly InvoiceScheduleInput[];
}

export interface InvoiceCheck {
  /** Each of these must be fixed before the invoice can be issued or emailed. */
  blockers: string[];
  /** Worth a look; none of these stops a send. */
  warnings: string[];
}

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function clientBlockers(fields: InvoiceFieldsInput): string[] {
  return [
    fields.client_name.trim() ? null : "The invoice has no client name.",
    EMAIL.test(fields.client_email.trim()) ? null : "The invoice has no usable client email address.",
  ].filter((problem): problem is string => problem !== null);
}

function lineBlockers(items: readonly InvoiceItemInput[]): string[] {
  const problems = items.flatMap((item, index) => {
    const label = `Line ${index + 1}`;
    return [
      item.name.trim() ? null : `${label} has no item name.`,
      Number.isInteger(item.quantity) && item.quantity >= 1 ? null : `${label} has an invalid quantity.`,
      item.kind !== "discount" && item.unit_cents === 0 ? `${label}${item.name.trim() ? ` (${item.name.trim()})` : ""} has no price.` : null,
    ].filter((problem): problem is string => problem !== null);
  });
  return items.some((item) => item.kind !== "discount") ? problems : ["The invoice has no items.", ...problems];
}

function cityOf(place: string, places?: readonly KnownPlace[]): string | null {
  return place.trim() ? resolveSessionPlace(place, places).city : null;
}

/** A travel fee for one place on a session somewhere else, or any travel fee on a San Francisco session. */
function travelBlockers(fields: InvoiceFieldsInput, items: readonly InvoiceItemInput[], places?: readonly KnownPlace[]): string[] {
  const travel = items.filter((item) => item.kind === "travel" && item.unit_cents > 0);
  if (!travel.length) return [];
  const where = fields.location.trim() || fields.city.trim();
  const sessionCity = fields.city.trim() || cityOf(fields.location, places);
  const mismatched = travel.flatMap((item) => {
    const place = item.catalog_key.trim() || item.description.replace(/^travel to\s+/i, "").trim();
    const travelCity = cityOf(place, places);
    const differs = travelCity && sessionCity && travelCity.toLowerCase() !== sessionCity.toLowerCase();
    return differs ? [`The travel fee is for ${place}, but the session is at ${where} (${sessionCity}). Fix the location or the travel line.`] : [];
  });
  if (mismatched.length) return mismatched;
  return where && sanFranciscoVerdict(where, places) === "inside"
    ? [`A travel fee is charged, but ${where} is in San Francisco, where travel is included. Remove the travel line or correct the location.`]
    : [];
}

function totalBlockers(input: InvoiceCheckInput): string[] {
  const totals = computeInvoiceTotals(input.items, input.fields.tax_rate_bps);
  if (totals.discountCents > totals.subtotalCents) return ["The discounts are larger than the items they apply to."];
  if (totals.totalCents <= 0) return ["The invoice has no total."];
  if (!input.schedule.length) return ["The invoice has no payment schedule."];
  const difference = scheduleDifferenceCents(input.schedule, totals.totalCents);
  return difference === 0 ? [] : [
    `The payment schedule adds up to ${formatCents(totals.totalCents + difference)}, but the invoice total is ${formatCents(totals.totalCents)}.`,
  ];
}

function rateCardWarnings(fields: InvoiceFieldsInput, items: readonly InvoiceItemInput[]): string[] {
  return items.flatMap((item) => {
    const expected = item.kind === "package" ? fixedPackageCents(item.name)
      : item.kind === "add_on" ? addOnRateCents(fields.service_key, item.catalog_key) : null;
    return expected !== null && expected !== item.unit_cents
      ? [`${item.name} is ${formatCents(expected)} on the current rate card; this invoice charges ${formatCents(item.unit_cents)}. Keep it only if that price was agreed.`]
      : [];
  });
}

function scheduleWarnings(input: InvoiceCheckInput, today: string): string[] {
  const dated = input.schedule.filter((row) => row.due_date !== null);
  const outOfOrder = dated.some((row, index) => index > 0 && (row.due_date as string) < (dated[index - 1].due_date as string));
  return [
    input.fields.session_date ? null : "No session date is set, so the balance has no due date.",
    input.schedule.some((row) => row.due_date === null) && input.fields.session_date ? "A scheduled payment has no due date." : null,
    dated.some((row) => (row.due_date as string) < today) ? "A scheduled payment is already past its due date." : null,
    outOfOrder ? "The scheduled due dates are out of order." : null,
  ].filter((warning): warning is string => warning !== null);
}

/** `today` is the studio's calendar date (YYYY-MM-DD). `places` adds the admin's verified locations to the built-in ones. */
export function checkInvoice(input: InvoiceCheckInput, today: string, places?: readonly KnownPlace[]): InvoiceCheck {
  return {
    blockers: [
      ...clientBlockers(input.fields),
      ...lineBlockers(input.items),
      ...travelBlockers(input.fields, input.items, places),
      ...totalBlockers(input),
      ...input.fields.review_reasons.map((reason) => `Needs review: ${reason}`),
    ],
    warnings: [...rateCardWarnings(input.fields, input.items), ...scheduleWarnings(input, today)],
  };
}
