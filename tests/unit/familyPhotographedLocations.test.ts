// The family hubs list a location only when it has family photos, each with a
// real cover, so no card ever shows a "photos coming soon" placeholder.
import { describe, expect, it, vi } from "vitest";
import type { FamilyPhoto } from "@/lib/familyGuide/photos";

const photo = (url: string, alt: string | null): FamilyPhoto => ({ id: url, image_url: url, alt_text: alt, caption: null, featured: false });
const HEROES: Record<string, FamilyPhoto | null> = {
  "palace-of-fine-arts": photo("https://x/palace.jpg", "Family by the lagoon"),
  "redwood-grove-nature-preserve": photo("https://x/redwood.jpg", null),
};

vi.mock("@/lib/familyGuide/photos", () => ({
  getFamilyLocationHero: async (slug: string) => HEROES[slug] ?? null,
}));
vi.mock("@/lib/locations/guideListings", async () => {
  const { getFamilyLocationSummaries } = await import("@/lib/familyGuide/locations");
  return { getFamilyLocationListing: async () => getFamilyLocationSummaries() };
});

describe("photographed family locations", () => {
  it("lists only locations that have a photo, in registry order", async () => {
    const { getPhotographedFamilyLocations } = await import("@/lib/familyGuide/photographedLocations");
    const listed = await getPhotographedFamilyLocations();
    expect(listed.map((l) => l.slug)).toEqual(["palace-of-fine-arts", "redwood-grove-nature-preserve"]);
  });

  it("gives each listed location its cover, falling back to the page's hero alt", async () => {
    const { getPhotographedFamilyLocations } = await import("@/lib/familyGuide/photographedLocations");
    const [palace, redwood] = await getPhotographedFamilyLocations();
    expect(palace.cover).toEqual({ image_url: "https://x/palace.jpg", alt: "Family by the lagoon" });
    expect(redwood.cover.alt).toBe(redwood.heroAlt);
  });
});
