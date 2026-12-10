// Server-only: the family locations the guide lists. A location is listed only
// once it has at least one family photo (its own uploads or public photos
// matched to the place), so the hubs never show an empty card. Locations with
// no photos yet keep their page and appear here as soon as a photo is tagged.
import { getFamilyLocationListing } from "@/lib/locations/guideListings";
import { getFamilyLocationHero } from "@/lib/familyGuide/photos";
import type { FamilyLocationSummary } from "@/lib/familyGuide/types";

export type PhotographedFamilyLocation = FamilyLocationSummary & {
  cover: { image_url: string; alt: string };
};

export async function getPhotographedFamilyLocations(): Promise<PhotographedFamilyLocation[]> {
  const locations = await getFamilyLocationListing();
  const heroes = await Promise.all(locations.map((loc) => getFamilyLocationHero(loc.slug)));
  return locations.flatMap((loc, i) => {
    const hero = heroes[i];
    return hero ? [{ ...loc, cover: { image_url: hero.image_url, alt: hero.alt_text || loc.heroAlt } }] : [];
  });
}
