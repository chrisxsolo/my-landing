import { expect, it, vi } from "vitest";
import { getFamilyLocationHero } from "@/lib/familyGuide/photos";
import { loadRelatedContent } from "@/lib/locationLibrary/related";
import type { LibraryLocation } from "@/lib/locationLibrary/load";
import type { SupabaseClient } from "@supabase/supabase-js";

vi.mock("@/lib/locations/registry", () => ({ loadPublishedDbGuides: async () => [] }));
vi.mock("@/lib/familyGuide/photos", () => ({ getFamilyLocationHero: vi.fn() }));

it("links to published or photographed family guides and keeps other guides for the same place", async () => {
  vi.mocked(getFamilyLocationHero).mockImplementation(async (slug) => slug === "crissy-field"
    ? { id: 1, image_url: "/photo.jpg", alt_text: null, caption: null, featured: true }
    : null);
  const locations = ["lovers-lane", "crissy-field", "palace-of-fine-arts"].map((key, id) => ({
    row: { id, location_key: key, alias_keys: [key] }, links: [],
  } as unknown as LibraryLocation));
  const links = await loadRelatedContent({} as SupabaseClient, locations);
  const urls = (id: number) => links[id].map((link) => link.href);
  expect(urls(0)).not.toContain("/family-guide/locations/lovers-lane");
  expect(urls(0)).toContain("/couples-guide/locations/lovers-lane");
  expect(urls(1)).toContain("/family-guide/locations/crissy-field");
  expect(urls(2)).toContain("/family-guide/locations/palace-of-fine-arts");
  expect(getFamilyLocationHero).toHaveBeenCalledTimes(2);
});
