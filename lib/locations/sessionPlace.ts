// The shoot location as both Pixieset documents write it ("Sutro Baths, San
// Francisco") and the county the contract's closing clause names. Read from
// fixed tables (./cityCounties.ts and the verified places), never inferred:
// a place the tables do not know is left as written and flagged, and
// locations in different counties leave the county for a person to choose.

import { CITY_COUNTIES, COUNTY_NAMES, LANDMARK_COUNTIES, SAN_FRANCISCO, type CityCounty } from "./cityCounties";
import { normalizePlaceName } from "./match";
import { KNOWN_PLACES, type KnownPlace } from "./places";

export interface SessionCounty {
  /** "San Francisco County"; null when a person has to enter it. */
  name: string | null;
  status: "resolved" | "review";
  /** Why the county needs a person; null when resolved. */
  reason: string | null;
}

export interface SessionPlace {
  /** Each location as "Name, City"; null when no location is known. */
  location: string | null;
  /** The one city every location is in; null when there is none, or more than one. */
  city: string | null;
  /** Why a city could not be added; null when every location carries one. */
  cityReason: string | null;
  county: SessionCounty;
}

/** Tier 0 is a city named in the text, 1 a landmark in one city, 2 an area or county with no single city. */
interface Candidate extends CityCounty { phrase: string; tier: 0 | 1 | 2 }
interface Hit extends Candidate { start: number; end: number }

const STATE_SEGMENT = /^(?:ca|calif|california|usa?)\.?$/i;
const SEPARATORS = /\s+(?:and|&|\+|then)\s+|\s*[;/]\s*/i;
const NO_LOCATION_REASON = "No shoot location is known, so the county is not filled in. Enter it by hand.";

const candidate = (name: string, place: CityCounty, tier: Candidate["tier"]): Candidate => ({ ...place, phrase: normalizePlaceName(name), tier });

const FIXED_CANDIDATES: readonly Candidate[] = [
  ...CITY_COUNTIES.map(([name, place]) => candidate(name, place, 0)),
  ...LANDMARK_COUNTIES.map(([name, place]) => candidate(name, place, place.city ? 1 : 2)),
  ...COUNTY_NAMES.map((name) => candidate(`${name} County`, { city: null, county: `${name} County` }, 2)),
];

function placeCandidates(places: readonly KnownPlace[]): Candidate[] {
  return places.flatMap((place) => [place.name, ...place.aliases].map((name) => candidate(name, { city: place.city, county: countyName(place.county) }, 1)));
}

/** "Marin" and "Marin County" both read "Marin County"; never "County County". */
export function countyName(raw: string): string {
  const name = raw.replace(/\s+/g, " ").trim().replace(/(?:\s+county)+$/i, "");
  return name ? `${name} County` : "";
}

/** Every table entry named in the text as whole words, minus any that sit inside a longer one ("Richmond" in "Outer Richmond"). */
function hitsIn(text: string, candidates: readonly Candidate[]): Hit[] {
  const padded = ` ${normalizePlaceName(text)} `;
  const hits = candidates.flatMap((entry) => {
    const start = entry.phrase ? padded.indexOf(` ${entry.phrase} `) : -1;
    return start < 0 ? [] : [{ ...entry, start, end: start + entry.phrase.length }];
  });
  return hits.filter((hit) => !hits.some((other) => other.end - other.start > hit.end - hit.start && other.start <= hit.start && other.end >= hit.end));
}

/** The last comma-separated piece, a bare state aside: in "Golden Gate Bridge, Sausalito" the city the writer added. */
function lastSegment(text: string): string {
  return normalizePlaceName(text.split(",").map((part) => part.trim()).filter((part) => part && !STATE_SEGMENT.test(part)).at(-1) ?? "");
}

/**
 * Where one named location is. The most specific evidence decides; when it
 * names two cities, the one written after the last comma wins, and failing
 * that the city is left open while a county they share still stands.
 */
function locate(text: string, candidates: readonly Candidate[]): { city: string | null; county: string | null } {
  const hits = hitsIn(text, candidates);
  if (!hits.length) return { city: null, county: null };
  const best = Math.min(...hits.map((hit) => hit.tier));
  const top = hits.filter((hit) => hit.tier === best);
  const cities = [...new Set(top.map((hit) => hit.city))];
  const counties = [...new Set(top.map((hit) => hit.county))];
  if (cities.length === 1) return { city: cities[0], county: counties[0] };
  const written = top.find((hit) => hit.city && normalizePlaceName(hit.city) === lastSegment(text));
  if (written) return { city: written.city, county: written.county };
  return { city: null, county: counties.length === 1 ? counties[0] : null };
}

/** "Name, City", leaving a city that is already written alone and dropping a bare state. */
export function withCity(text: string, city: string | null): string {
  const trimmed = text.replace(/\s+/g, " ").trim();
  if (!city) return trimmed;
  const segments = trimmed.split(",").map((part) => part.trim()).filter((part) => part && !STATE_SEGMENT.test(part));
  const target = normalizePlaceName(city);
  if (segments.some((part) => normalizePlaceName(part) === target)) return trimmed;
  if (city !== SAN_FRANCISCO.city) return [...segments, city].join(", ");
  // "Baker Beach, SF" and "Baker Beach SF" already name the city, in shorthand.
  const spelled = segments.map((part) => (/^sf$/i.test(part) ? city : part.replace(/\s+SF$/i, `, ${city}`)));
  const shorthand = spelled.some((part, index) => part !== segments[index]);
  return shorthand ? spelled.join(", ") : [...segments, city].join(", ");
}

/** The separate locations a string names. One verified place ("Embarcadero & Ferry Building") is never split. */
function partsOf(text: string, places: readonly KnownPlace[], candidates: readonly Candidate[]): string[] {
  const whole = normalizePlaceName(text);
  if (places.some((place) => [place.name, ...place.aliases].some((name) => normalizePlaceName(name) === whole))) return [text];
  const parts = text.split(SEPARATORS).map((part) => part.trim()).filter(Boolean);
  // Split only when each piece is a place the tables know: "Bride and Groom Cove" stays whole.
  return parts.length > 1 && parts.every((part) => locate(part, candidates).county) ? parts : [text];
}

function joinLocations(parts: string[]): string {
  return parts.length === 2 ? parts.join(" and ") : parts.join("; ");
}

function countyFor(located: { text: string; county: string | null }[]): SessionCounty {
  const unknown = located.filter((part) => !part.county).map((part) => `"${part.text}"`);
  if (unknown.length) {
    return { name: null, status: "review", reason: `The county for ${unknown.join(" and ")} could not be determined. Enter it by hand.` };
  }
  const counties = [...new Set(located.map((part) => part.county as string))];
  if (counties.length > 1) {
    return { name: null, status: "review", reason: `The session locations are in different counties (${counties.join("; ")}). Enter the county the contract should name.` };
  }
  return { name: counties[0], status: "resolved", reason: null };
}

/** The location line and county for a booking's shoot location, as resolved by the invoice draft. */
export function resolveSessionPlace(location: string | null | undefined, places: readonly KnownPlace[] = KNOWN_PLACES): SessionPlace {
  const text = (location ?? "").replace(/\s+/g, " ").trim();
  if (!text) return { location: null, city: null, cityReason: null, county: { name: null, status: "review", reason: NO_LOCATION_REASON } };
  const candidates = [...FIXED_CANDIDATES, ...placeCandidates(places)];
  const located = partsOf(text, places, candidates).map((part) => ({ text: part, ...locate(part, candidates) }));
  const missing = located.filter((part) => !part.city).map((part) => `"${part.text}"`);
  const cities = [...new Set(located.map((part) => part.city))];
  return {
    city: cities.length === 1 ? cities[0] : null,
    location: joinLocations(located.map((part) => withCity(part.text, part.city))),
    cityReason: missing.length ? `The city for ${missing.join(" and ")} is not known, so it is not added to the location. Add it by hand if it belongs there.` : null,
    county: countyFor(located),
  };
}

/** "inside" and "outside" are read off the tables; "unknown" is a place they do not list. */
export type SanFranciscoVerdict = "inside" | "outside" | "unknown";

/**
 * Whether a shoot location is in San Francisco, from the same tables that
 * write its city and county. Travel pricing asks this, so a place the
 * documents call "Pier 7, San Francisco" is never billed as out of town.
 * Several locations are "inside" only when every one of them is.
 */
export function sanFranciscoVerdict(location: string | null | undefined, places: readonly KnownPlace[] = KNOWN_PLACES): SanFranciscoVerdict {
  const text = (location ?? "").replace(/\s+/g, " ").trim();
  if (!text) return "unknown";
  const candidates = [...FIXED_CANDIDATES, ...placeCandidates(places)];
  const counties = partsOf(text, places, candidates).map((part) => locate(part, candidates).county);
  if (counties.some((county) => !county)) return "unknown";
  return counties.every((county) => county === SAN_FRANCISCO.county) ? "inside" : "outside";
}
