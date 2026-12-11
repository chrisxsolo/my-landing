import { getPortraitLocationListing } from "@/lib/locations/guideListings";
import { getPortraitLocationHero } from "@/lib/portraitGuide/photos";

export async function getIllustratedPortraitLocations() {
  const locations = await getPortraitLocationListing();
  return Promise.all(locations.map(async (location) => ({
    ...location,
    cover: await getPortraitLocationHero(location.slug),
  })));
}

export type IllustratedPortraitLocation = Awaited<ReturnType<typeof getIllustratedPortraitLocations>>[number];
