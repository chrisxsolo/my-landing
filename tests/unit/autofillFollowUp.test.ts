// The v1.5.0 follow-up, as rules: one package catalog with separate public
// and internal visibility, the unpublished Engagement Mini offered by the
// email assistant only on request, one golden-hour rule, session details in
// the invoice description once confirmed, photographer overrides, and add-ons
// as their own lines. Clients are synthetic; sunsets are injected fixtures.

import { describe, expect, it } from "vitest";
import { buildPricingFacts } from "@/lib/ai/businessFacts";
import { GUIDE_PACKAGES } from "@/lib/couplesGuide/hubContent";
import { addOnOptionsFor } from "@/lib/invoiceDraft/addOns";
import { buildInvoiceDraft, validateInvoiceDraft } from "@/lib/invoiceDraft/build";
import { localToInstant } from "@/lib/invoiceDraft/localTime";
import { draftOverridesSchema, sessionFactsSchema, type DraftOverrides } from "@/lib/invoiceDraft/overrides";
import { GOLDEN_HOUR_SUGGESTED_LABEL } from "@/lib/invoiceDraft/sessionTime";
import { SF_LOCALITY, type SunsetResolution } from "@/lib/invoiceDraft/sunset";
import { NO_FACTS, type InvoiceInquiry, type SessionFacts } from "@/lib/invoiceDraft/types";
import { asksForShorterSession, couplesCatalogPackages, engagementBookingPackages } from "@/lib/packageCatalog";
import { COUPLES_PACKAGES } from "@/lib/pricing";
import { PRICING_CATALOG } from "@/lib/pricingCatalog";

const LA = "America/Los_Angeles";
const MINI = PRICING_CATALOG.couples.engagementMini;

function sunsetAt(date: string, clock: string): SunsetResolution {
  const [h, m] = clock.split(":").map(Number);
  const local = localToInstant(date, h * 60 + m, LA);
  if (local.status !== "ok") throw new Error("bad fixture");
  return { status: "resolved", date, locality: SF_LOCALITY.name, latitude: SF_LOCALITY.latitude, longitude: SF_LOCALITY.longitude, timeZone: LA, sunsetUtc: local.instant.toISOString(), source: "test sunset" };
}

const jordan: InvoiceInquiry = {
  id: 9157, name: "Jordan Example", email: "jordan@example.test", school: null, location: "Pier 7", people: "2",
  session_type: "Couples Session", message: "We just got engaged and are interested in your mini session around sunset.", date_in_mind: null, created_at: "2026-12-06T18:09:41Z",
};
const facts = (over: Partial<SessionFacts> = {}): SessionFacts => ({
  ...NO_FACTS, source: "email", email_status: "read", session_type: "engagement", location: "Pier 7",
  date: "2026-12-17", date_status: "confirmed", time: "golden hour", time_status: "confirmed", package: { status: "selected", minutes: 30, source_message: 1 }, ...over,
});
const december = sunsetAt("2026-12-17", "16:53");
const build = (overrides: DraftOverrides = {}, over: Partial<SessionFacts> = {}, inquiry = jordan) => buildInvoiceDraft(inquiry, facts(over), { sunset: december, overrides });

describe("one package catalog, with public visibility separate from internal availability", () => {
  it("publishes every entry of couples.packages and keeps the Engagement Mini internal", () => {
    for (const pkg of Object.values(PRICING_CATALOG.couples.packages)) expect(pkg.visibility).toEqual({ public: true, internal: true });
    expect(MINI.visibility).toEqual({ public: false, internal: true });
  });

  it("lists the mini for internal tools and never for the public pages", () => {
    const names = (audience: "public" | "internal") => couplesCatalogPackages(audience).map((pkg) => pkg.label);
    expect(names("internal")).toContain("Engagement Mini Session");
    expect(names("public")).not.toContain("Engagement Mini Session");
    expect(names("public")).toHaveLength(Object.keys(PRICING_CATALOG.couples.packages).length);
    expect(GUIDE_PACKAGES.map((pkg) => pkg.label)).not.toContain("Engagement Mini Session");
    expect(Object.values(COUPLES_PACKAGES).map((pkg) => pkg.label)).not.toContain("Engagement Mini Session");
  });

  it("configures the mini: $350, 30 minutes, one location, one outfit, two weeks, private gallery, no image guarantee", () => {
    expect(MINI).toMatchObject({ price: 350, durationMinutes: 30, locations: 1, outfits: 1, deliveryTurnaroundDays: 14, deliveryMethod: "a private online gallery", minimumImages: null });
    expect(PRICING_CATALOG.couples.packages.proposal).toMatchObject({ price: 750, maxDurationMinutes: 90 });
    expect(engagementBookingPackages().map((pkg) => [pkg.label, pkg.durationMinutes, pkg.price])).toEqual([["Engagement Mini Session", 30, 350], ["Engagement Session", 90, 650]]);
  });
});

describe("the email assistant offers the mini only when a shorter session is asked for", () => {
  const engagement = (message: string) => buildPricingFacts({ sessionType: "Engagement Session", message });

  it("says nothing of it to a client asking about the engagement session", () => {
    const card = engagement("We'd love engagement photos at Baker Beach in the spring. What are your rates?");
    expect(card.basePrices).toEqual([650]);
    expect(card.lines.join(" ")).not.toMatch(/Mini/);
  });

  it("offers it, with its own terms and no image count, when they ask for something shorter", () => {
    for (const message of ["Do you have a shorter engagement session?", "Could we do a 30 minute engagement shoot?", "We only need a quick session, something smaller than 90 minutes."]) {
      const card = engagement(message);
      expect(card.basePrices, message).toEqual([650, 350]);
      const text = card.lines.join(" ");
      expect(text, message).toMatch(/Engagement Mini Session: \$350, 30 minutes, 1 location and 1 outfit, delivered within 2 weeks through a private online gallery/);
      expect(text, message).toMatch(/Do not promise a number of images/);
      expect(text, message).toMatch(/not listed on the website/);
    }
  });

  it("recognises a request for less, and not a passing word", () => {
    expect(asksForShorterSession("is there a shorter option?")).toBe(true);
    expect(asksForShorterSession("our mini schnauzer will join us for the hour")).toBe(true);
    expect(asksForShorterSession("We want the full engagement session at sunset")).toBe(false);
    expect(asksForShorterSession(null)).toBe(false);
  });

  it("never adds it to a proposal or to the couples card", () => {
    expect(buildPricingFacts({ sessionType: "Proposal", message: "Can it be a shorter session? 30 minutes is plenty." }).basePrices).toEqual([750]);
    expect(buildPricingFacts({ sessionType: "Couples Session", message: "a mini session please" }).lines.join(" ")).not.toMatch(/Engagement Mini/);
  });
});

describe("session details in the invoice description", () => {
  it("writes the place and the confirmed date, and leaves a suggested time out", () => {
    const draft = build();
    expect(draft.session).toMatchObject({ time: "4:00–4:30 pm", timeDetail: { status: "calculated", sourceLabel: GOLDEN_HOUR_SUGGESTED_LABEL }, overridden: [] });
    expect(draft.session.description).toBe(
      "30-minute engagement photography session, including one location and one outfit. Professionally edited images delivered within two weeks through a private online gallery.\nLocation: Pier 7, San Francisco\nDate: December 17, 2026",
    );
  });

  it("adds the time, in the requested format, once the photographer approves the suggestion", () => {
    const draft = build({ startTime: "16:00" });
    expect(draft.session.timeDetail).toMatchObject({ status: "confirmed", start: "16:00", end: "16:30", endDerived: true, sourceLabel: "Set by you in the panel · end from the session length" });
    expect(draft.session.description).toBe(
      "30-minute engagement photography session, including one location and one outfit. Professionally edited images delivered within two weeks through a private online gallery.\nLocation: Pier 7, San Francisco\nDate: December 17, 2026\nTime: 4:00 pm – 4:30 pm",
    );
    expect(validateInvoiceDraft(draft)).toMatchObject({ ok: true });
  });

  it("writes a time the client agreed in email without any approval, and no date that was only requested", () => {
    const draft = build({}, { time: "4:15 pm", date_status: "proposed" });
    expect(draft.session.description).toMatch(/\nLocation: Pier 7, San Francisco\nTime: 4:15 pm – 4:45 pm$/);
    expect(draft.session.description).not.toMatch(/Date:/);
    expect(draft.session.timeDetail.sourceLabel).toMatch(/^Confirmed in email/);
  });
});

describe("photographer overrides win, and everything that depends on them follows", () => {
  it("a new length changes the package, the price, the split, the description and the end time", () => {
    const draft = build({ durationMinutes: 90 });
    expect(draft.session).toMatchObject({ itemName: "Engagement Session", durationMinutes: 90, time: "4:00–5:30 pm", overridden: ["durationMinutes"], packageNote: "Set by you: Engagement Session, 90 minutes" });
    expect(draft.session.description).toMatch(/^Engagement photography session\. Minimum of 70 edited images/);
    expect(draft.pricing).toMatchObject({ baseCents: 65000, totalCents: 65000, depositCents: 32500, remainingCents: 32500 });
  });

  it("a length the rate card does not sell is sent to review, never priced by guesswork", () => {
    const draft = build({ durationMinutes: 45 });
    expect(draft.status).toBe("review");
    expect(draft.pricing.totalCents).toBeNull();
    expect(draft.reviewReasons.join(" ")).toMatch(/45-minute engagement session, which the rate card does not sell/);
  });

  it("a new place re-resolves the city, the county and the travel fee, and keeps the package price", () => {
    const draft = build({ location: "UC Berkeley" });
    expect(draft.session).toMatchObject({ location: "UC Berkeley, Berkeley", county: { name: "Alameda County" }, overridden: ["location"] });
    expect(draft.pricing).toMatchObject({ baseCents: 35000, travel: { kind: "verified", amountCents: 4500 }, totalCents: 39500, depositCents: 19750, remainingCents: 19750 });
  });

  it("a date the photographer sets is confirmed, becomes the due date and goes in the description", () => {
    const requested = build({}, { date_status: "proposed" });
    expect(requested).toMatchObject({ dueDate: null, session: { dateStatus: "proposed" } });
    const accepted = build({ date: "2026-12-17" }, { date_status: "proposed" });
    expect(accepted).toMatchObject({ dueDate: "2026-12-17", session: { dateStatus: "confirmed", overridden: ["date"] } });
    expect(accepted.session.description).toMatch(/\nDate: December 17, 2026$/);
  });

  it("a typed start time beats the golden-hour suggestion and keeps an unrelated override", () => {
    const draft = build({ durationMinutes: 90, startTime: "15:30" });
    expect(draft.session).toMatchObject({ time: "3:30–5:00 pm", itemName: "Engagement Session", overridden: ["durationMinutes", "startTime"] });
    expect(draft.pricing.totalCents).toBe(65000);
  });

  it("offers the package lengths the service sells, the unpublished mini included", () => {
    expect(build().session.packageChoices).toEqual([{ label: "Engagement Mini Session", durationMinutes: 30 }, { label: "Engagement Session", durationMinutes: 90 }]);
  });

  it("accepts only well-formed overrides and facts", () => {
    expect(draftOverridesSchema.safeParse({ date: "2026-12-17", startTime: "16:00", durationMinutes: 30, location: "Pier 7" }).success).toBe(true);
    for (const bad of [{ startTime: "4pm" }, { date: "2026-02-30" }, { durationMinutes: 0 }, { location: " " }, { price: 5 }]) expect(draftOverridesSchema.safeParse(bad).success, JSON.stringify(bad)).toBe(false);
    expect(sessionFactsSchema.safeParse(JSON.parse(JSON.stringify(facts()))).success).toBe(true);
    expect(sessionFactsSchema.safeParse({ ...facts(), time_status: "agreed" }).success).toBe(false);
  });
});

describe("add-ons are their own lines, priced from the catalog", () => {
  it("lists the fixed-price add-ons each service sells and nothing quoted by hand", () => {
    expect(addOnOptionsFor("graduation")).toContainEqual({ key: "secondLocation", label: "Second nearby off-campus location", unitCents: 12500 });
    expect(addOnOptionsFor("elopement")).toEqual([{ key: "extraLocation", label: "Additional nearby location", unitCents: 12500 }]);
    expect(addOnOptionsFor("engagement").map((option) => option.key)).not.toContain("advancedRetouching");
    expect(addOnOptionsFor("senior-portraits")).toEqual([]);
  });

  it("keeps a Rush preview the client added as a line of its own, inside the same total", () => {
    const draft = build({}, { session_type: "proposal", package: { status: "none", minutes: null, source_message: null }, rush_preview: { selection: "selected", source: "email", source_message: 3, included_in_total: null, total_fee_message: null } });
    expect(draft.pricing).toMatchObject({ baseCents: 82500, addOnCents: 7500, totalCents: 82500, depositCents: 41250, remainingCents: 41250 });
    expect(draft.pricing.addOns).toEqual([{ key: "rushPreview", label: expect.stringMatching(/Rush preview/i), quantity: 1, unitCents: 7500 }]);
    expect(validateInvoiceDraft(draft)).toMatchObject({ ok: true });
  });
});
