// Places a shoot location the tables do not list, by asking OpenStreetMap's
// geocoder where it is. Used only as a fallback: a location the verified
// places or ./cityCounties.ts already know never leaves the server. Only the
// location's own text is sent, never a name, an email or anything from the
// thread. The answer is accepted only when it lands in a county the
// documents can name; anything else leaves the place for a person.

import { CITY_COUNTIES, COUNTY_NAMES } from "./cityCounties";
import { normalizePlaceName, slugifyPlace } from "./match";
import type { KnownPlace } from "./places";

const GEOCODER_ENDPOINT = "https://nominatim.openstreetmap.org/search";
const GEOCODER_NAME = "OpenStreetMap";
const LOOKUP_TIMEOUT_MS = 3_000;
/** West, north, east, south: Sonoma down to Big Sur, the coast to the Central Valley's edge. */
const SERVICE_AREA_VIEWBOX = "-123.6,38.9,-121.2,36.0";
const CLIENT_NAME = "session-location-lookup/1.0";
const MAX_QUERY_CHARS = 80;
const CACHE_LIMIT = 300;

export type GeocodeFetch = (url: string, init: { signal: AbortSignal; headers: Record<string, string> }) => Promise<{ ok: boolean; json: () => Promise<unknown> }>;

export interface LookedUpPlace {
  place: KnownPlace;
  /** What the reviewer is told: where the lookup put the place, and that it was a lookup. */
  note: string;
}

const cache = new Map<string, LookedUpPlace | null>();

const record = (value: unknown): Record<string, unknown> => (value && typeof value === "object" ? value as Record<string, unknown> : {});
const text = (value: unknown): string => (typeof value === "string" ? value.replace(/\s+/g, " ").trim() : "");

/** The county for a geocoder's address, checked against the counties on file; a city on file supplies it when the address has none. */
function countyOf(address: Record<string, unknown>, city: string): string | null {
  const named = text(address.county).replace(/\s+County$/i, "");
  const fromCity = CITY_COUNTIES.find(([name]) => normalizePlaceName(name) === normalizePlaceName(city))?.[1].county ?? null;
  const county = COUNTY_NAMES.find((name) => normalizePlaceName(name) === normalizePlaceName(named));
  return county ? `${county} County` : fromCity;
}

/** The geocoder's first answer as a place, or null when it is not a usable California address. */
export function parseGeocodedPlace(body: unknown, query: string): LookedUpPlace | null {
  const first = Array.isArray(body) ? record(body[0]) : {};
  const address = record(first.address);
  const latitude = Number(first.lat), longitude = Number(first.lon);
  const city = text(address.city) || text(address.town) || text(address.village) || text(address.hamlet);
  if (text(address.state) !== "California" || !city || !Number.isFinite(latitude) || !Number.isFinite(longitude)) return null;
  const county = countyOf(address, city);
  if (!county) return null;
  const place: KnownPlace = {
    key: `lookup-${slugifyPlace(query)}`, name: query, aliases: [], city, county, state: "CA",
    searchArea: city, region: county, areaTerms: [], latitude, longitude, verifiedFacts: [],
  };
  return { place, note: `"${query}" is not on the verified list; a map lookup (${GEOCODER_NAME}) places it in ${city}, ${county}. Check that before filling.` };
}

/**
 * Where an unlisted location is, or null when the lookup fails, times out or
 * answers with somewhere the documents cannot name. Never throws: a failed
 * lookup only leaves the place for the reviewer, as before.
 */
export async function lookUpPlace(location: string, fetcher: GeocodeFetch = fetch): Promise<LookedUpPlace | null> {
  const query = location.replace(/\s+/g, " ").trim();
  if (!query || query.length > MAX_QUERY_CHARS) return null;
  const key = normalizePlaceName(query);
  if (cache.has(key)) return cache.get(key) ?? null;
  const params = new URLSearchParams({ q: query, format: "jsonv2", addressdetails: "1", limit: "1", countrycodes: "us", viewbox: SERVICE_AREA_VIEWBOX, bounded: "1" });
  try {
    const response = await fetcher(`${GEOCODER_ENDPOINT}?${params}`, { signal: AbortSignal.timeout(LOOKUP_TIMEOUT_MS), headers: { "User-Agent": CLIENT_NAME, Accept: "application/json" } });
    if (!response.ok) return null;
    const found = parseGeocodedPlace(await response.json(), query);
    if (cache.size >= CACHE_LIMIT) cache.clear();
    cache.set(key, found);
    return found;
  } catch (err) {
    console.error("Location lookup failed; the place is left for review:", err instanceof Error ? err.name : "error");
    return null;
  }
}

/** For tests: forget every cached lookup. */
export function clearPlaceLookupCache(): void {
  cache.clear();
}
