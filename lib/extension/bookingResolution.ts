// One resolution of a booking for both Pixieset documents. The contract
// preview (/api/extension/detect-date) and the invoice draft
// (/api/extension/invoice-draft) call this and nothing else, so the session
// type, date, time, place, headcount and total they show come from the same
// facts through the same rules, not from two readings that can drift apart.

import type { SupabaseClient } from "@supabase/supabase-js";
import { buildInvoiceDraft, draftPlace, validateInvoiceDraft } from "../invoiceDraft/build";
import { factsWithOverrides, type DraftOverrides } from "../invoiceDraft/overrides";
import { parseSessionTime } from "../invoiceDraft/sessionTime";
import { resolveSunset } from "../invoiceDraft/sunset";
import type { InvoiceDraft, InvoiceInquiry, SessionFacts } from "../invoiceDraft/types";
import { lookUpPlace } from "../locations/geocode";
import { KNOWN_PLACES, type KnownPlace } from "../locations/places";
import { loadKnownPlaces } from "../locations/registry";
import { sanFranciscoVerdict } from "../locations/sessionPlace";
import { OUTSIDE_SAN_FRANCISCO } from "../travelResolution";
import { bookingWindow } from "./emailThread";
import { sessionFactsForInquiry } from "./sessionFacts";

export const INQUIRIES_TABLE = "inquiries";
export const BOOKING_INQUIRY_COLUMNS = "id, name, email, school, location, people, session_type, message, date_in_mind, created_at";

export type BookingResolution =
  | { ok: true; facts: SessionFacts; draft: InvoiceDraft }
  | { ok: false; error: string };

/**
 * When the same client next submitted the form, if they did. A later booking
 * closes this one's stretch of mail. A failed lookup only leaves the window
 * open at the far end; it never blocks the draft.
 */
async function nextInquiryAt(supabase: SupabaseClient, inquiry: InvoiceInquiry): Promise<string | null> {
  if (!inquiry.created_at || !inquiry.email) return null;
  try {
    const { data, error } = await supabase
      .from(INQUIRIES_TABLE)
      .select("created_at")
      .eq("email", inquiry.email)
      .gt("created_at", inquiry.created_at)
      .order("created_at", { ascending: true })
      .limit(1);
    if (error) throw error;
    return (data?.[0] as { created_at?: string } | undefined)?.created_at ?? null;
  } catch (err) {
    console.error("Extension booking resolution: next-inquiry lookup failed", err instanceof Error ? err.name : "error");
    return null;
  }
}

/**
 * The verified places, with the ones confirmed in the admin. A failed read
 * only costs those extra places: their city and county are then flagged for
 * a person instead of filled in.
 */
async function verifiedPlaces(supabase: SupabaseClient): Promise<readonly KnownPlace[]> {
  try {
    return await loadKnownPlaces(supabase);
  } catch (err) {
    console.error("Extension booking resolution: verified places lookup failed", err instanceof Error ? err.name : "error");
    return KNOWN_PLACES;
  }
}

/**
 * The places for this booking: the verified ones, plus the shoot location
 * itself when the tables do not list it and a map lookup can place it. A
 * location the tables know, or one already known to be out of town, is
 * never looked up.
 */
async function placesForBooking(inquiry: InvoiceInquiry, facts: SessionFacts, verified: readonly KnownPlace[]): Promise<{ places: readonly KnownPlace[]; placeNote: string | null }> {
  const { location } = draftPlace(inquiry, facts, verified);
  const listed = !location || sanFranciscoVerdict(location, verified) !== "unknown" || OUTSIDE_SAN_FRANCISCO.test(location.toLowerCase());
  const found = listed ? null : await lookUpPlace(location);
  return found ? { places: [...verified, found.place], placeNote: found.note } : { places: verified, placeNote: null };
}

export interface BookingOptions {
  /** Facts from an earlier resolution of this booking: the thread is not read again. */
  facts?: SessionFacts;
  /** What the photographer set by hand in the panel. */
  overrides?: DraftOverrides;
}

/**
 * The booking's facts and the draft built from them. Throws only when the
 * thread could not be read at all (the caller answers 502); a draft that
 * fails its own contract is returned as an error, never sent to a browser.
 * The facts returned are the thread's own, without the overrides, so a later
 * recalculation starts from the same evidence.
 */
export async function resolveBooking(supabase: SupabaseClient, inquiry: InvoiceInquiry, options: BookingOptions = {}): Promise<BookingResolution> {
  const [threadFacts, verified] = await Promise.all([
    options.facts ?? nextInquiryAt(supabase, inquiry).then((next) => sessionFactsForInquiry(inquiry, { window: bookingWindow(inquiry.created_at, next) })),
    verifiedPlaces(supabase),
  ]);
  const facts = factsWithOverrides(threadFacts, options.overrides);
  const { places, placeNote } = await placesForBooking(inquiry, facts, verified);

  // Sunset is looked up only when the time needs it, and only by date and
  // the county seat's coordinates: nothing about the client leaves this
  // server. A failed lookup never fails the draft; the time is left
  // unresolved for the reviewer instead.
  const timeKind = parseSessionTime(facts.time).kind;
  const needsSunset = timeKind === "golden_hour" || timeKind === "clock";
  const sunset = needsSunset ? await resolveSunset(facts.date, draftPlace(inquiry, facts, places).locality) : null;

  const checked = validateInvoiceDraft(buildInvoiceDraft(inquiry, threadFacts, { sunset, places, placeNote, overrides: options.overrides }));
  return checked.ok ? { ok: true, facts: threadFacts, draft: checked.draft } : { ok: false, error: checked.error };
}
