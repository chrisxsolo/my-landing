// Builds the invoice the extension fills into Pixieset, from the inquiry and
// whatever the email thread settled. Nothing here guesses: a shoot somewhere
// the rate card has no fee for, a quoted figure that might or might not be the
// total, or a session with no catalog price all come back as "review".
// The money itself is worked out in ./totals.

import { resolveContractServices, type ContractServices } from "../contracts/serviceDescription";
import { formatReadable } from "../extension/sessionDates";
import type { KnownPlace } from "../locations/places";
import { resolveSessionPlace, sanFranciscoVerdict } from "../locations/sessionPlace";
import { BOOKING_POLICY, calculatePaymentScheduleCents } from "../pricingCatalog";
import { OUTSIDE_SAN_FRANCISCO } from "../travelResolution";
import { RUSH_PREVIEW_ADD_ON_KEY, addOnOptionsFor, addOnTotalCents, type AddOnLine } from "./addOns";
import { sessionDetailLines } from "./descriptionLines";
import { isRealDate } from "./localTime";
import { factsWithOverrides, overriddenKeys, type DraftOverrides } from "./overrides";
import { packageChoicesFor } from "./packageChoices";
import { resolveSession, sessionEvidenceFrom, type ResolvedSession } from "./session";
import { PHOTOGRAPHER_TIME_LABEL, resolveSessionTime, type ResolvedSessionTime } from "./sessionTime";
import { sunsetLocalityFor, type SunsetLocality, type SunsetResolution } from "./sunset";
import { priceSession, reviewDefaultedPackage } from "./totals";
import { isPlaceName, resolveInvoiceLocation, type InvoiceLocation } from "./travel";
import {
  invoiceDraftSchema, NO_FACTS, type InvoiceDraft, type InvoiceInquiry, type SessionFacts,
} from "./types";

type DateFacts = Pick<InvoiceDraft["session"], "date" | "dateConfidence" | "dateStatus"> & { warning: string | null };

export const DUE_DATE_UNCHANGED = "Pixieset's due date is left unchanged.";

/**
 * The session date and how it stands. Only a date both sides settled in
 * email is "confirmed" and may become the due date; one that was asked for
 * and not yet accepted is kept, labelled "proposed", so it can be reviewed
 * instead of vanishing. The date's standing is its own: nothing about the
 * price or the thread as a whole promotes or demotes it.
 */
function dateFacts(inquiry: InvoiceInquiry, facts: SessionFacts, setByPhotographer = false): DateFacts {
  // A date that is not on the calendar (February 30th) is no date at all.
  const date = isRealDate(facts.date) ? facts.date : null;
  if (setByPhotographer && date) return { date, dateConfidence: "confirmed", dateStatus: "confirmed", warning: null };
  const fromThread = date !== null && facts.source === "email" && facts.date_status !== null;
  if (fromThread && facts.date_status === "confirmed") return { date, dateConfidence: "confirmed", dateStatus: "confirmed", warning: null };
  if (fromThread) {
    const standing = facts.date_status === "conflicting"
      ? `more than one date is still on the table (latest: ${formatReadable(date)})`
      : `${formatReadable(date)} was requested and has not been accepted yet`;
    return { date, dateConfidence: "tentative", dateStatus: facts.date_status ?? "proposed", warning: `The session date is not confirmed in email: ${standing}. ${DUE_DATE_UNCHANGED}` };
  }
  if (date || inquiry.date_in_mind) {
    return { date, dateConfidence: "tentative", dateStatus: "inquiry", warning: `The session date is not confirmed in email. ${DUE_DATE_UNCHANGED}` };
  }
  return { date: null, dateConfidence: "unknown", dateStatus: "unknown", warning: `No session date is known. ${DUE_DATE_UNCHANGED}` };
}

function buildNote(name: string): string {
  const first = name.trim().split(/\s+/)[0] || "there";
  return `Thank you for booking, ${first}! A ${BOOKING_POLICY.retainerPercent}% ${BOOKING_POLICY.retainerRefundability} retainer reserves your session, and the remaining balance is due ${BOOKING_POLICY.remainingBalanceDeadline}.`;
}

function clientProblems(inquiry: InvoiceInquiry): string[] {
  const problems: string[] = [];
  if (!inquiry.name?.trim()) problems.push("The inquiry has no client name.");
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(inquiry.email ?? "")) problems.push("The inquiry has no usable email address, so the Pixieset client cannot be matched.");
  return problems;
}

/** What could not be read, said plainly: missing context is never passed off as "nothing was said". */
function evidenceProblems(facts: SessionFacts): string[] {
  const coverage = facts.email_coverage;
  switch (facts.email_status) {
    case "unavailable":
      return ["Gmail is not connected or its messages could not be loaded, so the email thread was not read. Location, date and price come from the inquiry form only; reconnect Gmail in the admin or confirm them by hand."];
    case "partial":
      return ["Part of the email thread could not be loaded, so a later change may be missing. Check the thread, or reload the draft, before filling."];
    case "unparsed":
      return ["The email thread was read but could not be interpreted, so date, location and price come from the inquiry form only. Reload the draft or confirm them by hand."];
    default:
      return coverage?.omitted ? [`The email thread is long: ${coverage.omitted} older message${coverage.omitted === 1 ? " was" : "s were"} not read. Confirm nothing agreed earlier changes this draft.`] : [];
  }
}

/** Everything about the client, the thread and the place that must be checked before a fill. */
/**
 * Why travel could not be priced. A place the tables put outside the city
 * needs a fee; a place they do not list at all is said to be unplaced, and
 * is never called out of town on no evidence.
 */
function unknownTravelReason(place: string | null, places?: readonly KnownPlace[]): string {
  const name = place ?? "The shoot location";
  const unplaced = sanFranciscoVerdict(place, places) === "unknown" && !OUTSIDE_SAN_FRANCISCO.test((place ?? "").toLowerCase());
  return unplaced
    ? `${name} is not a location on file and could not be looked up, so the travel policy could not be applied. Confirm where it is, and the travel fee if it is outside San Francisco, before filling.`
    : `${name} is outside San Francisco and has no approved travel fee. Confirm the travel fee before filling.`;
}

function contextProblems(inquiry: InvoiceInquiry, facts: SessionFacts, session: ResolvedSession, where: InvoiceLocation, places?: readonly KnownPlace[]): string[] {
  const reasons = [...clientProblems(inquiry), ...session.problems, ...evidenceProblems(facts)];
  const storedNote = (inquiry.location ?? "").trim();
  if (storedNote && !facts.location && !isPlaceName(storedNote, places)) {
    reasons.push(`The inquiry's location field is a note, not a place: "${storedNote.slice(0, 120)}". Confirm the shoot location before filling.`);
  }
  if (where.travel.kind === "unknown") reasons.push(unknownTravelReason(where.travel.place, places));
  // A school never stands in for the venue of a senior or team session, so no location means travel was never checked.
  if (session.serviceKey === "senior-portraits" && !where.location) {
    reasons.push("No shoot location is known for this session, so travel could not be checked. Confirm the location before filling.");
  }
  return reasons;
}

function evidenceWarnings(facts: SessionFacts): string[] {
  const cut = facts.email_coverage?.truncated ?? 0;
  return cut ? [`${cut} long message${cut === 1 ? " was" : "s were"} read only in part.`] : [];
}

export interface InvoiceDraftOptions {
  /** Sunset for the session date where the shoot is (draftSunsetLocality), looked up by the caller. Tests inject a fixture. */
  sunset?: SunsetResolution | null;
  /** The verified places a location is matched against; the caller adds the ones confirmed in the admin. */
  places?: readonly KnownPlace[];
  /** Said beside the location when a map lookup, not the verified list, placed it. */
  placeNote?: string | null;
  /** What the photographer set by hand in the panel; each wins over the thread. */
  overrides?: DraftOverrides;
}

const DESCRIPTION_MAX_CHARS = 1600;

/**
 * The invoice line's description: the same services paragraph the contract
 * gets, then where and (once confirmed) when the session is. With no
 * paragraph (a session a person describes by hand) the short summary stands
 * in; nothing else is added.
 */
function invoiceDescription(summary: string, services: ContractServices, details: Parameters<typeof sessionDetailLines>[0]): string {
  return [services.text || summary, ...sessionDetailLines(details)].filter(Boolean).join("\n").slice(0, DESCRIPTION_MAX_CHARS);
}

/** A time the photographer typed or approved says so, and never claims the email confirmed it. */
function labelledTime(time: ResolvedSessionTime, setByPhotographer: boolean): ResolvedSessionTime {
  if (!setByPhotographer || time.detail.status !== "confirmed") return time;
  const derived = time.detail.endDerived ? " · end from the session length" : "";
  return { ...time, detail: { ...time.detail, sourceLabel: `${PHOTOGRAPHER_TIME_LABEL}${derived}` } };
}

/** What the description says that nobody has confirmed: shown beside it, never a reason to block the price. */
function descriptionWarnings(services: ContractServices): string[] {
  return services.text ? services.reviewReasons.map((reason) => `Description: ${reason}`) : [];
}

/**
 * The booking's session, shoot location and place, resolved once. Travel,
 * the "Name, City" line, the county and the sunset locality are all read
 * from this one result, so no part of the draft places the shoot on its own.
 */
function resolvePlacedSession(inquiry: InvoiceInquiry, facts: SessionFacts, places?: readonly KnownPlace[]) {
  const session = resolveSession(inquiry, facts.session_type, facts.package, sessionEvidenceFrom(facts));
  const where = resolveInvoiceLocation({
    school: inquiry.school, location: inquiry.location, message: inquiry.message,
    emailLocation: facts.location, serviceKey: session.serviceKey, places,
  });
  const place = resolveSessionPlace(where.location, places);
  return { session, where, place, locality: sunsetLocalityFor(place.county.name) };
}

/** The shoot location as written, and where sunset is worked out for it: what the caller needs before the draft is built. */
export function draftPlace(inquiry: InvoiceInquiry, facts: SessionFacts = NO_FACTS, places?: readonly KnownPlace[]): { location: string | null; locality: SunsetLocality } {
  const { where, locality } = resolvePlacedSession(inquiry, facts, places);
  return { location: where.location, locality };
}

/** The retainer and what is left after it, when there is a total to split. */
function retainerSplit(totalCents: number | null): { depositCents: number | null; remainingCents: number | null } {
  if (totalCents === null) return { depositCents: null, remainingCents: null };
  const { retainer, remainingBalance } = calculatePaymentScheduleCents(totalCents);
  return { depositCents: retainer, remainingCents: remainingBalance };
}

export function buildInvoiceDraft(inquiry: InvoiceInquiry, threadFacts: SessionFacts = NO_FACTS, options: InvoiceDraftOptions = {}): InvoiceDraft {
  const facts = factsWithOverrides(threadFacts, options.overrides);
  const overridden = overriddenKeys(options.overrides);
  const { session, where, place, locality } = resolvePlacedSession(inquiry, facts, options.places);
  const priced = priceSession(session, where.travel, facts);
  const addOn = priced.rush.kind === "add" || priced.rush.kind === "included";
  const addOns: AddOnLine[] = addOn && priced.rush.amountCents ? [{ key: RUSH_PREVIEW_ADD_ON_KEY, label: priced.rush.label, quantity: 1, unitCents: priced.rush.amountCents }] : [];
  const pkg = reviewDefaultedPackage(session, priced.totals, where.travel, addOnTotalCents(addOns));
  const when = dateFacts(inquiry, facts, overridden.includes("date"));
  const time = labelledTime(resolveSessionTime({
    time: facts.time, timeStatus: facts.time_status, date: when.date, dateConfidence: when.dateConfidence,
    durationMinutes: session.durationMinutes, locality, sunset: options.sunset ?? null,
  }), overridden.includes("startTime"));
  const services = resolveContractServices({ session, facts, inquiryText: `${inquiry.session_type ?? ""} ${inquiry.message ?? ""}`, rush: priced.rush });
  const reviewReasons = [
    ...contextProblems(inquiry, facts, session, where, options.places), ...pkg.totals.problems, ...(pkg.problem ? [pkg.problem] : []), ...time.reviewReasons,
    ...(place.cityReason ? [place.cityReason] : []),
  ];
  const summary = addOn ? `${session.description} + ${priced.rush.label}` : session.description;
  return {
    status: reviewReasons.length ? "review" : "ready",
    reviewReasons,
    warnings: [...pkg.totals.notes, ...time.warnings, ...(when.warning ? [when.warning] : []), ...evidenceWarnings(facts), ...descriptionWarnings(services), ...(options.placeNote ? [options.placeNote] : [])],
    client: { inquiryId: inquiry.id, name: inquiry.name ?? "", email: inquiry.email ?? "" },
    session: {
      serviceKey: session.serviceKey ?? "unknown",
      itemName: session.itemName,
      description: invoiceDescription(summary, services, { location: place.location, date: when.date, dateStatus: when.dateStatus, timeDetail: time.detail }),
      quantity: 1,
      people: session.people,
      school: inquiry.school?.trim() || null,
      location: place.location,
      city: place.city,
      locationSource: where.locationSource,
      sunsetLocality: { name: locality.name, latitude: locality.latitude, longitude: locality.longitude },
      timeZone: locality.timeZone,
      county: place.county,
      date: when.date,
      dateConfidence: when.dateConfidence,
      dateStatus: when.dateStatus,
      time: time.time,
      timeDetail: time.detail,
      durationMinutes: session.durationMinutes,
      packageSource: session.packageSource,
      packageNote: overridden.includes("durationMinutes") && session.durationMinutes !== null ? `Set by you: ${session.itemName}, ${session.durationMinutes} minutes` : pkg.note,
      minimumImages: services.minimumImages,
      deliveryTurnaround: services.deliveryTurnaround,
      packageChoices: packageChoicesFor(session.serviceKey, session.people),
      overridden,
    },
    pricing: {
      currency: "USD",
      baseCents: pkg.totals.baseCents ?? 0,
      travel: where.travel,
      agreedTotalCents: pkg.totals.agreedTotalCents,
      totalCents: pkg.totals.totalCents,
      baseConfirmed: pkg.totals.baseConfirmed && !pkg.problem,
      addOnCents: addOnTotalCents(addOns),
      addOns,
      addOnOptions: addOnOptionsFor(session.serviceKey),
      ...retainerSplit(pkg.totals.totalCents),
      retainerPercent: BOOKING_POLICY.retainerPercent,
    },
    note: buildNote(inquiry.name ?? ""),
    dueDate: when.dateStatus === "confirmed" ? when.date : null,
  };
}

/** The draft as the extension must receive it, or the first reason it is malformed. */
export function validateInvoiceDraft(draft: unknown): { ok: true; draft: InvoiceDraft } | { ok: false; error: string } {
  const parsed = invoiceDraftSchema.safeParse(draft);
  if (parsed.success) return { ok: true, draft: parsed.data };
  const issue = parsed.error.issues[0];
  return { ok: false, error: `${issue.path.join(".") || "draft"}: ${issue.message}` };
}
