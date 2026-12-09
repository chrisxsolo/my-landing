// The map lookup for a shoot location the tables do not list. The geocoder
// is injected; nothing here touches the network.

import { beforeEach, describe, expect, it } from "vitest";
import { clearPlaceLookupCache, lookUpPlace, parseGeocodedPlace, type GeocodeFetch } from "@/lib/locations/geocode";
import { resolveSessionPlace, sanFranciscoVerdict } from "@/lib/locations/sessionPlace";
import { KNOWN_PLACES } from "@/lib/locations/places";

const answer = (address: Record<string, string>, lat = "37.7955", lon = "-122.3937") => [{ lat, lon, address }];
const fetcherFor = (body: unknown, seen: string[] = [], ok = true): GeocodeFetch => async (url) => { seen.push(url); return { ok, json: async () => body }; };

beforeEach(() => clearPlaceLookupCache());

describe("lookUpPlace", () => {
  it("places an unlisted San Francisco spot, sending only the place's own name", async () => {
    const seen: string[] = [];
    const found = await lookUpPlace("Pier 14", fetcherFor(answer({ city: "San Francisco", state: "California" }), seen));
    expect(found?.place).toMatchObject({ name: "Pier 14", city: "San Francisco", county: "San Francisco County" });
    expect(found?.note).toMatch(/"Pier 14" is not on the verified list; a map lookup \(OpenStreetMap\) places it in San Francisco, San Francisco County/);
    expect(seen).toHaveLength(1);
    expect(new URL(seen[0]).searchParams.get("q")).toBe("Pier 14");
    const places = [...KNOWN_PLACES, found!.place];
    expect(sanFranciscoVerdict("Pier 14", places)).toBe("inside");
    expect(resolveSessionPlace("Pier 14", places)).toMatchObject({ location: "Pier 14, San Francisco", county: { name: "San Francisco County" } });
  });

  it("reads the county from the answer outside San Francisco", () => {
    const found = parseGeocodedPlace(answer({ town: "Los Gatos", county: "Santa Clara County", state: "California" }), "Oak Meadow Park");
    expect(found?.place).toMatchObject({ city: "Los Gatos", county: "Santa Clara County" });
  });

  it("refuses an answer it cannot stand behind: another state, no city, a county not on file, nothing at all", () => {
    expect(parseGeocodedPlace(answer({ city: "Portland", state: "Oregon" }), "x")).toBeNull();
    expect(parseGeocodedPlace(answer({ state: "California" }), "x")).toBeNull();
    expect(parseGeocodedPlace(answer({ city: "Fresno", county: "Fresno County", state: "California" }), "x")).toBeNull();
    expect(parseGeocodedPlace([], "x")).toBeNull();
    expect(parseGeocodedPlace({ error: "nope" }, "x")).toBeNull();
  });

  it("returns nothing, and never throws, when the lookup fails or the text is not a place name", async () => {
    expect(await lookUpPlace("Pier 14", fetcherFor(null, [], false))).toBeNull();
    expect(await lookUpPlace("Pier 14", async () => { throw new Error("offline"); })).toBeNull();
    const seen: string[] = [];
    expect(await lookUpPlace("x".repeat(200), fetcherFor(answer({ city: "San Francisco", state: "California" }), seen))).toBeNull();
    expect(seen).toEqual([]);
  });

  it("asks once for the same place", async () => {
    const seen: string[] = [];
    const fetcher = fetcherFor(answer({ city: "San Francisco", state: "California" }), seen);
    await lookUpPlace("Pier 14", fetcher);
    await lookUpPlace("pier 14", fetcher);
    expect(seen).toHaveLength(1);
  });
});
