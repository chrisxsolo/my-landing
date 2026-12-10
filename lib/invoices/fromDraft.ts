// Turns the booking resolver's draft (lib/extension/bookingResolution.ts, the
// same one the Pixieset extension fills from) into a native invoice. The
// resolver stays the only place a booking is priced; this only lays its
// answer out as lines, a schedule and the reasons a person must look first.

import { DUE_DATE_UNCHANGED } from "../invoiceDraft/build";
import { DESCRIPTION_LINE_LABELS } from "../invoiceDraft/descriptionLines";
import type { InvoiceDraft } from "../invoiceDraft/types";
import { retainerSchedule, type ScheduleLine } from "./schedule";
import { requestedAddOns } from "./requestedAddOns";
import { serviceLabelFor } from "./rateCard";
import type { InvoiceContent, InvoiceItemInput } from "./types";

export const TRAVEL_ITEM_NAME = "Travel Fee";

export interface FromDraftOptions {
  /** The studio's calendar date, YYYY-MM-DD: the issue date, and the day the retainer clock starts. */
  today: string;
  /** The inquiry's own words, searched for requested add-ons. */
  inquiryMessage?: string | null;
  clientPhone?: string | null;
  retainerDueDays?: number;
  taxRateBps?: number;
}

const BALANCE_DUE_UNSET = "The balance has no due date until you set one.";

/** The resolver words its notes for the Pixieset form; on a native invoice the same fact is about the balance. */
const nativeWording = (notes: readonly string[]) => notes.map((note) => note.replace(DUE_DATE_UNCHANGED, BALANCE_DUE_UNSET));

const DETAIL_LINE = new RegExp(`^(?:${DESCRIPTION_LINE_LABELS.join("|")}):`);

/** The services paragraph without the Location / Date / Time lines: a native invoice has fields for those. */
function servicesText(description: string): string {
  return description.split("\n").filter((line) => !DETAIL_LINE.test(line.trim())).join("\n").trim();
}

function addDays(isoDate: string, days: number): string {
  const date = new Date(`${isoDate}T12:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

function packageLine(draft: InvoiceDraft): InvoiceItemInput {
  const { pricing, session } = draft;
  return {
    kind: "package",
    catalog_key: session.serviceKey,
    name: session.itemName,
    description: servicesText(session.description),
    quantity: 1,
    // An unsettled price is left at zero for a person to enter: the resolver's
    // reference figure is never passed off as the price.
    unit_cents: pricing.baseConfirmed ? Math.max(pricing.baseCents - pricing.addOnCents, 0) : 0,
  };
}

function agreedAddOnLines(draft: InvoiceDraft): InvoiceItemInput[] {
  return draft.pricing.addOns.map((addOn) => ({
    kind: "add_on" as const, catalog_key: addOn.key, name: addOn.label, description: "", quantity: addOn.quantity, unit_cents: addOn.unitCents,
  }));
}

function travelLines(draft: InvoiceDraft): InvoiceItemInput[] {
  const { travel } = draft.pricing;
  if (travel.kind !== "verified" || !travel.amountCents) return [];
  const place = travel.place ?? "";
  return [{ kind: "travel", catalog_key: place, name: TRAVEL_ITEM_NAME, description: place ? `Travel to ${place}` : "", quantity: 1, unit_cents: travel.amountCents }];
}

function requestedLines(draft: InvoiceDraft, message: string): { lines: InvoiceItemInput[]; reasons: string[] } {
  const found = requestedAddOns(draft.session.serviceKey, message, draft.pricing.addOns.map((addOn) => addOn.key));
  return {
    lines: found.map((add) => add.line),
    reasons: found.map((add) => `${add.line.name} × ${add.line.quantity} was added from the client's request (${add.basis}), not from an agreement in email. Confirm it or remove the line.`),
  };
}

function scheduleFor(totalCents: number, draft: InvoiceDraft, options: FromDraftOptions): ScheduleLine[] {
  const retainerDue = addDays(options.today, options.retainerDueDays ?? 0);
  // The balance is due by the session, and only a confirmed session date is a date.
  const balanceDue = draft.dueDate && draft.dueDate >= retainerDue ? draft.dueDate : null;
  return retainerSchedule(totalCents, { retainerDue, balanceDue }, draft.pricing.retainerPercent);
}

/** A confirmed time only: a suggested golden-hour window is the photographer's to approve, not the client's agreed time. */
function confirmedTime(draft: InvoiceDraft): string {
  return draft.session.timeDetail.status === "confirmed" ? draft.session.time ?? "" : "";
}

export function invoiceFromDraft(draft: InvoiceDraft, options: FromDraftOptions): InvoiceContent {
  const requested = requestedLines(draft, options.inquiryMessage ?? "");
  const items = [packageLine(draft), ...agreedAddOnLines(draft), ...requested.lines, ...travelLines(draft)];
  const taxRateBps = options.taxRateBps ?? 0;
  const subtotal = items.reduce((total, item) => total + item.quantity * item.unit_cents, 0);
  const totalCents = subtotal + Math.round((subtotal * taxRateBps) / 10_000);
  const priced = draft.pricing.baseConfirmed && draft.pricing.totalCents !== null;

  return {
    fields: {
      inquiry_id: draft.client.inquiryId,
      client_session_id: null,
      client_name: draft.client.name.trim(),
      client_email: draft.client.email.trim().toLowerCase(),
      client_phone: (options.clientPhone ?? "").trim(),
      service_key: draft.session.serviceKey,
      service_label: serviceLabelFor(draft.session.serviceKey),
      session_date: draft.session.date,
      session_time: confirmedTime(draft),
      location: draft.session.location ?? "",
      city: draft.session.city ?? "",
      county: draft.session.county.name ?? "",
      issue_date: options.today,
      due_date: draft.dueDate,
      notes: draft.note,
      internal_notes: "",
      tax_rate_bps: taxRateBps,
      review_reasons: [...nativeWording(draft.reviewReasons), ...requested.reasons],
    },
    items,
    schedule: priced ? scheduleFor(totalCents, draft, options) : [],
    pricingSnapshot: { source: "booking_resolver", generatedAt: new Date().toISOString(), warnings: nativeWording(draft.warnings), draft },
  };
}

/** An empty invoice for a client entered by hand. */
export function blankInvoice(today: string, taxRateBps = 0): InvoiceContent {
  return {
    fields: {
      inquiry_id: null, client_session_id: null, client_name: "", client_email: "", client_phone: "",
      service_key: "", service_label: "", session_date: null, session_time: "", location: "", city: "", county: "",
      issue_date: today, due_date: null, notes: "", internal_notes: "", tax_rate_bps: taxRateBps, review_reasons: [],
    },
    items: [{ kind: "custom", catalog_key: "", name: "", description: "", quantity: 1, unit_cents: 0 }],
    schedule: [],
    pricingSnapshot: null,
  };
}
