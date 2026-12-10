// The "Location Name, City" line and the contract's county, from fixed tables.
import { describe, expect, it } from "vitest";
import { buildInvoiceDraft, validateInvoiceDraft } from "@/lib/invoiceDraft/build";
import { NO_FACTS, type InvoiceInquiry, type SessionFacts } from "@/lib/invoiceDraft/types";
import { KNOWN_PLACES, type KnownPlace } from "@/lib/locations/places";
import { countyName, resolveSessionPlace, withCity } from "@/lib/locations/sessionPlace";

const resolved = (name: string) => ({ name, status: "resolved", reason: null });

describe("location with its city", () => {
  it.each([
    ["Sutro Baths", "Sutro Baths, San Francisco"],
    ["Legion of Honor", "Legion of Honor, San Francisco"],
    ["Gamble Garden", "Gamble Garden, Palo Alto"],
    ["Palace of Fine Arts", "Palace of Fine Arts, San Francisco"],
    ["Stanford University", "Stanford University, Stanford"],
    ["UC Berkeley", "UC Berkeley, Berkeley"],
    ["San Francisco City Hall", "San Francisco City Hall, San Francisco"],
  ])("%s → %s", (written, expected) => {
    const place = resolveSessionPlace(written);
    expect(place.location).toBe(expected);
    expect(place.cityReason).toBeNull();
  });

  it.each([
    "Sutro Baths, San Francisco", "Gamble Garden, Palo Alto, CA", "Half Moon Bay", "San Francisco", "Muir Beach", "South San Francisco",
  ])("never repeats a city that is already written: %s", (written) => {
    expect(resolveSessionPlace(written).location).toBe(written);
  });

  it("spells out the city shorthand instead of adding the city a second time", () => {
    expect(withCity("Baker Beach SF", "San Francisco")).toBe("Baker Beach, San Francisco");
    expect(withCity("Baker Beach, SF", "San Francisco")).toBe("Baker Beach, San Francisco");
    expect(withCity("Baker Beach, CA", "San Francisco")).toBe("Baker Beach, San Francisco");
  });

  it("formats each of several locations on its own, and never splits one verified place", () => {
    expect(resolveSessionPlace("Lands End and Sutro Baths").location).toBe("Lands End, San Francisco and Sutro Baths, San Francisco");
    expect(resolveSessionPlace("Sutro Baths / Baker Beach / Gamble Garden").location).toBe("Sutro Baths, San Francisco; Baker Beach, San Francisco; Gamble Garden, Palo Alto");
    expect(resolveSessionPlace("Embarcadero & Ferry Building").location).toBe("Embarcadero & Ferry Building, San Francisco");
  });

  it("leaves an unknown place as written and flags it, guessing no city", () => {
    const place = resolveSessionPlace("Harbor Practice Field");
    expect(place.location).toBe("Harbor Practice Field");
    expect(place.cityReason).toMatch(/city for "Harbor Practice Field" is not known/);
    expect(place.county).toMatchObject({ name: null, status: "review" });
    expect(place.county.reason).toMatch(/county for "Harbor Practice Field" could not be determined/);
  });

  it("lets a city written in the text decide over a landmark of the same name elsewhere", () => {
    expect(resolveSessionPlace("Oakland City Hall")).toMatchObject({ location: "Oakland City Hall, Oakland", county: resolved("Alameda County") });
    expect(resolveSessionPlace("Lovers Lane, Los Gatos").county).toEqual(resolved("Santa Clara County"));
    expect(resolveSessionPlace("Outer Richmond").county).toEqual(resolved("San Francisco County"));
    expect(resolveSessionPlace("Golden Gate Bridge, Sausalito").county).toEqual(resolved("Marin County"));
  });
});

describe("county", () => {
  it.each([
    ["Sutro Baths", "San Francisco County"], ["Legion of Honor", "San Francisco County"], ["Gamble Garden", "Santa Clara County"],
    ["Stanford University", "Santa Clara County"], ["UC Berkeley", "Alameda County"], ["Baker Beach", "San Francisco County"],
    ["Oakland City Hall", "Alameda County"], ["Santa Cruz Beach", "Santa Cruz County"], ["Half Moon Bay", "San Mateo County"],
    ["Muir Beach", "Marin County"],
  ])("%s is in %s", (written, county) => {
    expect(resolveSessionPlace(written).county).toEqual(resolved(county));
  });

  it("is left for a person when the locations are in different counties", () => {
    const { county } = resolveSessionPlace("Sutro Baths and Gamble Garden");
    expect(county).toMatchObject({ name: null, status: "review" });
    expect(county.reason).toMatch(/different counties \(San Francisco County; Santa Clara County\)/);
  });

  it("is left for a person when no location is known: it never defaults to Santa Clara County", () => {
    expect(resolveSessionPlace(null).county).toMatchObject({ name: null, status: "review" });
    expect(resolveSessionPlace("  ").location).toBeNull();
  });

  it("knows an area's county even where no single city can be named", () => {
    const place = resolveSessionPlace("Point Reyes");
    expect(place.county).toEqual(resolved("Marin County"));
    expect(place.location).toBe("Point Reyes");
    expect(place.cityReason).toMatch(/not known/);
  });

  it("uses a place confirmed in the admin", () => {
    const confirmed: KnownPlace = { key: "wilder-ranch", name: "Wilder Ranch", aliases: [], city: "Santa Cruz", county: "Santa Cruz", state: "CA", searchArea: "Santa Cruz", region: "Santa Cruz County", areaTerms: [], verifiedFacts: [] };
    expect(resolveSessionPlace("Wilder Ranch").county.status).toBe("review");
    expect(resolveSessionPlace("Wilder Ranch", [...KNOWN_PLACES, confirmed])).toMatchObject({ location: "Wilder Ranch, Santa Cruz", county: resolved("Santa Cruz County") });
  });

  it("never writes the word County twice", () => {
    expect(countyName("San Francisco County County")).toBe("San Francisco County");
    expect(countyName("Marin")).toBe("Marin County");
  });
});

describe("a couples session at Sutro Baths", () => {
  const inquiry: InvoiceInquiry = {
    id: 7001, name: "Riley Example", email: "riley@example.test", school: null, location: null, people: "2",
    session_type: "Couples", message: "We'd love the one hour session at sunset.", date_in_mind: null,
  };
  const facts: SessionFacts = { ...NO_FACTS, source: "email", email_status: "read", location: "Sutro Baths", date: "2027-03-06", date_status: "confirmed" };
  const draft = buildInvoiceDraft(inquiry, facts);

  it("gives both documents the same location, county and description", () => {
    expect(draft.status).toBe("ready");
    expect(draft.session.location).toBe("Sutro Baths, San Francisco");
    expect(draft.session.county).toEqual(resolved("San Francisco County"));
    expect(draft.session.description).toBe(
      "Couples photography session — 1 hour. Minimum of 40 edited images delivered within two weeks through an online gallery.\nLocation: Sutro Baths, San Francisco\nDate: March 6, 2027",
    );
    expect(draft.pricing.travel).toEqual({ kind: "included", amountCents: 0, place: "Sutro Baths" });
    expect(validateInvoiceDraft(draft)).toMatchObject({ ok: true });
  });

  it("sends a location with no known city to review, and still fills nothing it cannot stand behind", () => {
    const elsewhere = buildInvoiceDraft(inquiry, { ...facts, location: "Harbor Practice Field" });
    expect(elsewhere.status).toBe("review");
    expect(elsewhere.reviewReasons.join(" ")).toMatch(/city for "Harbor Practice Field" is not known/);
    expect(elsewhere.session.county).toMatchObject({ name: null, status: "review" });
    expect(validateInvoiceDraft(elsewhere)).toMatchObject({ ok: true });
  });
});
