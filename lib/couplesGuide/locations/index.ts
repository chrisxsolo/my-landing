// lib/couplesGuide/locations/index.ts
// Registry of the hand-written couples-photo locations. Every entry is a place
// Chris has photographed couples at, with a published gallery and journal post
// behind it — a location with no session photos does not get a page. New places
// normally arrive as database guides (an approved Content Engine proposal), which
// the hubs and the [slug] route merge in. To hand-write one instead:
//   1. Create a new ./<slug>.ts exporting a CouplesLocationData object.
//   2. Import it and add it to COUPLES_LOCATIONS below.
// The locations hub, the [slug] route (generateStaticParams), the sitemap, and the
// admin photo dropdown all read from here. Mirrors lib/familyGuide/locations/index.ts.

import type { CouplesLocationData, CouplesLocationSummary } from "@/lib/couplesGuide/types";
import palaceOfFineArts from "./palace-of-fine-arts";
import crissyField from "./crissy-field";
import loversLane from "./lovers-lane";
import montalvoArtsCenter from "./montalvo-arts-center";

// Order here is the display order on the locations hub.
export const COUPLES_LOCATIONS: CouplesLocationData[] = [
  palaceOfFineArts,
  crissyField,
  loversLane,
  montalvoArtsCenter,
];

// `published` controls SEARCH visibility only: a location is in the sitemap and
// indexable when published === true, and renders with a noindex robots tag when
// false. Every location here has a real gallery and is published.

/** All locations — used for routing/static params and the hub listings. */
export function getAllCouplesLocations(): CouplesLocationData[] {
  return COUPLES_LOCATIONS;
}

/** Only locations marked published — used for the sitemap + indexability gating. */
export function getPublishedCouplesLocations(): CouplesLocationData[] {
  return COUPLES_LOCATIONS.filter((loc) => loc.published);
}

/** Look up a single location by slug regardless of publish state. Null if unknown. */
export function getCouplesLocation(slug: string): CouplesLocationData | null {
  return COUPLES_LOCATIONS.find((loc) => loc.slug === slug) ?? null;
}

/** Lightweight summaries for the locations hub grid and JSON-LD (all locations). */
export function getCouplesLocationSummaries(): CouplesLocationSummary[] {
  return getAllCouplesLocations().map((loc) => ({
    slug: loc.slug,
    name: loc.name,
    displayName: loc.displayName,
    area: loc.area,
    region: loc.region,
    cardSummary: loc.cardSummary,
    bestFor: loc.bestFor,
    lightingChar: loc.lightingChar,
    accessNote: loc.accessNote,
    heroAlt: loc.heroAlt,
    canonicalPath: loc.canonicalPath,
  }));
}
