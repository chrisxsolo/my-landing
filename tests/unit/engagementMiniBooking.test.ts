// The reported booking, as a synthetic copy: a couple who are already
// engaged ask on the form for "your mini session" at Pier 7 around sunset,
// the photographer plans the mini with them by email, and the client locks
// in a date "around sunset". No price is ever written in the thread.
//
// Before this fix the draft was a $650 90-minute Engagement Session with a
// blank total, "Pier 7 is outside San Francisco" beside a location line that
// read "Pier 7, San Francisco", and no session time. Clients here are
// synthetic; the sunsets are injected fixtures and nothing touches the network.

import { describe, expect, it } from "vitest";
import { buildInvoiceDraft, draftPlace, validateInvoiceDraft } from "@/lib/invoiceDraft/build";
import { localToInstant } from "@/lib/invoiceDraft/localTime";
import { GOLDEN_HOUR_SUGGESTED_LABEL } from "@/lib/invoiceDraft/sessionTime";
import { SF_LOCALITY, calculatedSunset, sunsetLocalityFor, type SunsetLocality, type SunsetResolution } from "@/lib/invoiceDraft/sunset";
import { NO_FACTS, type InvoiceInquiry, type PackageEvidence, type SessionFacts } from "@/lib/invoiceDraft/types";
import { sanFranciscoVerdict } from "@/lib/locations/sessionPlace";
import { PRICING_CATALOG } from "@/lib/pricingCatalog";
import { travelForLocation } from "@/lib/travelResolution";

const LA = "America/Los_Angeles";

const MESSAGE = [
  "— Session request —", "Session type: Couples Session", "",
  "My fiancée and I recently got engaged! I had originally planned to propose at Pier 7, but it was closed that day. We'd love to go back and capture a few special photos together.",
  "We're interested in your mini session and were hoping to do it around sunset or shortly after, when the holiday lights along the Embarcadero are lit up.",
].join("\n");

const jordan: InvoiceInquiry = {
  id: 9157, name: "Jordan Example", email: "jordan@example.test", school: null, location: "Pier 7", people: "2",
  session_type: "Couples Session", message: MESSAGE, date_in_mind: "Any day this month after 430pm", created_at: "2026-12-06T18:09:41Z",
};

const selected = (minutes: number): PackageEvidence => ({ status: "selected", minutes, source_message: 1 });
const email = (facts: Partial<SessionFacts> = {}): SessionFacts => ({
  ...NO_FACTS, source: "email", email_status: "read", session_type: "engagement", location: "Pier 7",
  date: "2026-12-17", date_status: "confirmed", time: "golden hour", time_status: "confirmed", package: selected(30), ...facts,
});

function sunsetAt(date: string, clock: string, where: SunsetLocality = SF_LOCALITY): SunsetResolution {
  const [h, m] = clock.split(":").map(Number);
  const local = localToInstant(date, h * 60 + m, LA);
  if (local.status !== "ok") throw new Error("bad fixture");
  return { status: "resolved", date, locality: where.name, latitude: where.latitude, longitude: where.longitude, timeZone: LA, sunsetUtc: local.instant.toISOString(), source: "test sunset" };
}

const december = sunsetAt("2026-12-17", "16:53");
const build = (facts: Partial<SessionFacts> = {}, inquiry = jordan, sunset: SunsetResolution | null = december) =>
  buildInvoiceDraft(inquiry, email(facts), { sunset });

describe("the reported booking: an engagement mini at Pier 7 around sunset", () => {
  const draft = build();

  it("is ready to fill, with nothing to review and no warnings", () => {
    expect(draft).toMatchObject({ status: "ready", reviewReasons: [], warnings: [] });
    expect(validateInvoiceDraft(draft)).toMatchObject({ ok: true });
  });

  it("selects the Engagement Mini Session: 30 minutes, $350, travel included, $175 retainer and $175 balance", () => {
    expect(draft.client).toMatchObject({ name: "Jordan Example", email: "jordan@example.test" });
    expect(draft.session).toMatchObject({ serviceKey: "engagement", itemName: "Engagement Mini Session", durationMinutes: 30, packageSource: "email" });
    expect(draft.pricing).toMatchObject({
      currency: "USD", baseCents: 35000, travel: { kind: "included", amountCents: 0, place: "Pier 7" }, agreedTotalCents: null,
      totalCents: 35000, baseConfirmed: true, addOnCents: 0, addOns: [], depositCents: 17500, remainingCents: 17500, retainerPercent: 50,
    });
  });

  it("places Pier 7 once: San Francisco, San Francisco County, Pacific time", () => {
    expect(draft.session).toMatchObject({
      location: "Pier 7, San Francisco", city: "San Francisco", locationSource: "email", timeZone: LA,
      county: { name: "San Francisco County", status: "resolved" }, sunsetLocality: { name: "San Francisco" },
    });
  });

  it("writes the mini's own description, with no image count borrowed from the 90-minute session", () => {
    expect(draft.session.description).toBe(
      "30-minute engagement photography session, including one location and one outfit. Professionally edited images delivered within two weeks through a private online gallery.\nLocation: Pier 7, San Francisco\nDate: December 17, 2026",
    );
    expect(draft.session.description).not.toMatch(/70|Minimum of/);
    expect(draft.session).toMatchObject({ minimumImages: null, deliveryTurnaround: "two weeks" });
    expect(PRICING_CATALOG.couples.engagementMini.minimumImages).toBeNull();
  });

  it("suggests 4:00 to 4:30 pm from a 4:53 pm sunset, labelled as a suggestion and never as agreed", () => {
    expect(draft.session.time).toBe("4:00–4:30 pm");
    expect(draft.session.timeDetail).toMatchObject({
      status: "calculated", requested: "golden hour", start: "16:00", end: "16:30", zoneAbbreviation: "PST", timeZone: LA,
      sourceLabel: GOLDEN_HOUR_SUGGESTED_LABEL, sunset: { local: "4:53 pm", locality: "San Francisco" },
    });
    expect(draft.dueDate).toBe("2026-12-17");
  });

  it("agrees with the repository's own sunset calculation for that date", () => {
    const calculated = buildInvoiceDraft(jordan, email(), { sunset: calculatedSunset("2026-12-17") });
    expect(calculated.session.time).toBe("4:00–4:30 pm");
    expect(calculated.status).toBe("ready");
  });

  it("reaches the same package from the inquiry alone when the thread names no length", () => {
    const fromForm = build({ package: { status: "none", minutes: null, source_message: null } });
    expect(fromForm).toMatchObject({ status: "ready", session: { itemName: "Engagement Mini Session", packageSource: "inquiry" }, pricing: { totalCents: 35000 } });
  });
});

describe("the location decides travel through the same tables that write its city", () => {
  const SF_SPOTS = ["Pier 7", "Sutro Baths", "Legion of Honor", "Palace of Fine Arts", "Crissy Field", "Baker Beach", "Lovers' Lane", "Golden Gate Park", "San Francisco City Hall"];

  it("treats every known San Francisco spot as in the city, whatever the spelling", () => {
    for (const spot of [...SF_SPOTS, "pier 7", "PIER 7", "Lovers Lane", "sutro baths, SF", "Pier 7, San Francisco, CA"]) {
      expect(sanFranciscoVerdict(spot), spot).toBe("inside");
      expect(travelForLocation(spot), spot).toMatchObject({ kind: "included" });
      const draft = build({ location: spot });
      expect(draft.reviewReasons.join(" "), spot).not.toMatch(/travel|outside San Francisco/i);
      expect(draft.pricing, spot).toMatchObject({ travel: { kind: "included", amountCents: 0 }, totalCents: 35000 });
      expect(draft.session.county.name, spot).toBe("San Francisco County");
    }
  });

  it("reads a city written into the name before a landmark word: Oakland City Hall is Oakland", () => {
    expect(sanFranciscoVerdict("Oakland City Hall")).toBe("outside");
    expect(travelForLocation("Oakland City Hall")).toEqual({ kind: "unknown", place: "Oakland City Hall" });
    expect(travelForLocation("Richmond District")).toMatchObject({ kind: "included" });
  });

  it("prices an engagement mini outside San Francisco with its approved fee, or asks for one", () => {
    const berkeley = build({ location: "UC Berkeley" }, jordan, sunsetAt("2026-12-17", "16:52", sunsetLocalityFor("Alameda County")));
    const fee = PRICING_CATALOG.couples.travelFees.berkeley * 100;
    expect(berkeley).toMatchObject({
      status: "ready", session: { itemName: "Engagement Mini Session", location: "UC Berkeley, Berkeley", county: { name: "Alameda County" }, time: "3:45–4:15 pm" },
      pricing: { baseCents: 35000, travel: { kind: "verified", amountCents: fee }, totalCents: 35000 + fee },
    });
    expect(berkeley.pricing.depositCents! + berkeley.pricing.remainingCents!).toBe(35000 + fee);

    const sausalito = build({ location: "Sausalito" }, jordan, sunsetAt("2026-12-17", "16:54", sunsetLocalityFor("Marin County")));
    expect(sausalito).toMatchObject({ status: "review", pricing: { baseCents: 35000, totalCents: null, depositCents: null, remainingCents: null } });
    expect(sausalito.reviewReasons).toEqual(["Sausalito is outside San Francisco and has no approved travel fee. Confirm the travel fee before filling."]);
    expect(sausalito.session.timeDetail.status).toBe("calculated");
  });

  it("never calls an unlisted place out of town: it says the place could not be placed", () => {
    const draft = build({ location: "Bluebird Terrace" });
    expect(draft.status).toBe("review");
    expect(draft.reviewReasons.join(" ")).toMatch(/Bluebird Terrace is not a location on file/);
    expect(draft.reviewReasons.join(" ")).not.toMatch(/is outside San Francisco and has/);
    expect(draft.session.county).toMatchObject({ name: null, status: "review" });
  });

  it("leaves an ambiguous name for a person: two counties, or a name two cities share", () => {
    const two = build({ location: "Pier 7 and Sausalito" });
    expect(two.session.county).toMatchObject({ name: null, status: "review" });
    expect(two.pricing.totalCents).toBeNull();
    expect(sanFranciscoVerdict("Pier 7 and Sausalito")).toBe("outside");
    expect(draftPlace(jordan, email({ location: "Pier 7 and Sausalito" })).locality.name).toBe("San Francisco");
  });

  it("uses a place the photographer verified in the admin, and a looked-up one, like a listed place", () => {
    const pier14 = { key: "pier-14", name: "Pier 14", aliases: [], city: "San Francisco", county: "San Francisco County", state: "CA", searchArea: "San Francisco", region: "San Francisco", areaTerms: [], verifiedFacts: [] };
    const draft = buildInvoiceDraft(jordan, email({ location: "Pier 14" }), { sunset: december, places: [pier14], placeNote: "\"Pier 14\" is not on the verified list; a map lookup places it in San Francisco." });
    expect(draft).toMatchObject({ status: "ready", session: { location: "Pier 14, San Francisco" }, pricing: { travel: { kind: "included" }, totalCents: 35000 } });
    expect(draft.warnings).toEqual(["\"Pier 14\" is not on the verified list; a map lookup places it in San Francisco."]);
  });
});

describe("package selection follows the latest agreement, and a proposal is never an engagement mini", () => {
  it("keeps the standard engagement session at 90 minutes, $650 and its own image minimum", () => {
    const standard = build({ package: selected(90) }, { ...jordan, message: "We just got engaged and would love engagement photos at Pier 7!" });
    expect(standard).toMatchObject({ status: "ready", session: { itemName: "Engagement Session", durationMinutes: 90, minimumImages: 70 }, pricing: { totalCents: 65000, depositCents: 32500 } });
    expect(standard.session.description).toMatch(/^Engagement photography session\. Minimum of 70 edited images/);
    const unnamed = build({ package: { status: "none", minutes: null, source_message: null } }, { ...jordan, message: "We just got engaged and would love engagement photos!" });
    expect(unnamed).toMatchObject({ session: { itemName: "Engagement Session", packageSource: "catalog" }, pricing: { totalCents: 65000 } });
  });

  it("lets a later agreed 90 minutes replace the mini the inquiry first asked about", () => {
    const upgraded = build({ package: selected(90) });
    expect(upgraded).toMatchObject({ session: { itemName: "Engagement Session", durationMinutes: 90, packageSource: "email" }, pricing: { totalCents: 65000 } });
    expect(upgraded.reviewReasons).toEqual([]);
  });

  it("prices nothing while the thread is still weighing lengths, or agrees one neither package has", () => {
    const open = build({ package: { status: "conflicting", minutes: null, source_message: null } });
    expect(open).toMatchObject({ status: "review", pricing: { totalCents: null, baseConfirmed: false } });
    expect(open.reviewReasons.join(" ")).toMatch(/does not settle the engagement session length/);
    expect(open.reviewReasons.join(" ")).toMatch(/Engagement Mini Session \(30 min\) \$350 or Engagement Session \(90 min\) \$650/);
    const hour = build({ package: selected(60) });
    expect(hour.reviewReasons.join(" ")).toMatch(/60-minute engagement session, which the rate card does not sell \(30 or 90 minutes\)/);
    expect(hour.pricing.totalCents).toBeNull();
  });

  it("keeps a surprise proposal at its own price even when 30 minutes is asked for", () => {
    const proposal = build(
      { session_type: "proposal", package: selected(30) },
      { ...jordan, session_type: "Proposal", message: "I'm planning a surprise proposal at Pier 7 and only need about 30 minutes, like your mini session." },
    );
    expect(proposal.session).toMatchObject({ serviceKey: "proposal", itemName: "Proposal Session" });
    expect(proposal.pricing).toMatchObject({ baseCents: PRICING_CATALOG.couples.packages.proposal.price * 100, totalCents: 75000 });
    expect(proposal.session.description).not.toMatch(/engagement/i);
  });
});

describe("pricing precedence and add-ons", () => {
  const onRecord = { total_kind: "agreed_total" as const, total_status: "confirmed" as const };

  it("uses a custom price both sides agreed in email over the package price", () => {
    const custom = build({ total_fee: 300, ...onRecord });
    expect(custom).toMatchObject({ status: "ready", pricing: { baseCents: 30000, agreedTotalCents: 30000, totalCents: 30000, depositCents: 15000, remainingCents: 15000 } });
  });

  it("does not take a figure the photographer never confirmed", () => {
    const asked = build({ total_fee: 300, total_kind: "agreed_total", total_status: "proposed" });
    expect(asked).toMatchObject({ status: "review", pricing: { totalCents: null, depositCents: null } });
  });

  it("adds an approved Rush preview to the total and splits the new total", () => {
    const rush = build({ rush_preview: { selection: "selected", source: "email", source_message: 4, included_in_total: null, total_fee_message: null } });
    const addOn = PRICING_CATALOG.couples.addOns.rushPreview.price * 100;
    expect(rush).toMatchObject({ status: "ready", pricing: { baseCents: 35000 + addOn, addOnCents: addOn, totalCents: 35000 + addOn, depositCents: (35000 + addOn) / 2 } });
    expect(rush.session.description).toMatch(/Rush Preview: 5 edited images delivered within 48 hours\./);
  });
});

describe("session time: agreed times win, golden hour is calculated, and a missing date is a real gap", () => {
  it("keeps an explicitly agreed start time and derives the end from the 30-minute package", () => {
    const agreed = build({ time: "4:15 PM" });
    expect(agreed.session.time).toBe("4:15–4:45 pm");
    expect(agreed.session.timeDetail).toMatchObject({ status: "confirmed", start: "16:15", end: "16:45", endDerived: true, sunset: null });
    expect(agreed.status).toBe("ready");
  });

  it("works a suggestion out for a date that is only requested, without blocking the invoice", () => {
    const requested = build({ date_status: "proposed" });
    expect(requested).toMatchObject({ status: "ready", dueDate: null, session: { time: "4:00–4:30 pm", timeDetail: { status: "calculated" } }, pricing: { totalCents: 35000 } });
    expect(requested.warnings.join(" ")).toMatch(/not confirmed yet/);
  });

  it("with no date at all, leaves the time for a person and keeps the price", () => {
    const undated = build({ date: null, date_status: null }, { ...jordan, date_in_mind: null }, null);
    expect(undated.status).toBe("review");
    expect(undated.reviewReasons).toEqual(["Golden hour requested — time needs confirmation: no session date is known."]);
    expect(undated.pricing).toMatchObject({ totalCents: 35000, depositCents: 17500 });
  });

  it("follows daylight saving on either side of both changes", () => {
    const cases: [string, string, string, string][] = [
      ["2027-03-13", "18:15", "5:15–5:45 pm", "PST"],
      ["2027-03-14", "19:16", "6:15–6:45 pm", "PDT"],
      ["2027-11-06", "18:06", "5:00–5:30 pm", "PDT"],
      ["2027-11-07", "17:05", "4:00–4:30 pm", "PST"],
    ];
    for (const [date, sunset, time, zone] of cases) {
      const draft = build({ date }, jordan, sunsetAt(date, sunset));
      expect(draft.session.time, date).toBe(time);
      expect(draft.session.timeDetail.zoneAbbreviation, date).toBe(zone);
    }
  });

  it("follows a changed date: the suggestion is for the date that stands", () => {
    const moved = build({ date: "2026-12-21" }, jordan, sunsetAt("2026-12-21", "16:55"));
    expect(moved).toMatchObject({ dueDate: "2026-12-21", session: { date: "2026-12-21", time: "4:00–4:30 pm" } });
    // A sunset looked up for the old date is never reused for the new one.
    expect(build({ date: "2026-12-21" }).session.timeDetail.status).toBe("unresolved");
  });
});
