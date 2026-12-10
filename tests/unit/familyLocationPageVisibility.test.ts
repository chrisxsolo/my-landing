// An unpublished family location with no photos is off the site (404); it
// renders once it has a photo, and a published location always renders.
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { FamilyPhoto } from "@/lib/familyGuide/photos";
import { getFamilyLocation } from "@/lib/familyGuide/locations";

const state = vi.hoisted(() => ({ photos: [] as FamilyPhoto[] }));
const NOT_FOUND = "NEXT_NOT_FOUND";

vi.mock("next/navigation", () => ({ notFound: () => { throw new Error(NOT_FOUND); } }));
vi.mock("@/lib/familyGuide/photos", () => ({ getFamilyLocationPhotos: async () => state.photos }));
vi.mock("@/lib/familyGuide/journalPosts", () => ({ familyJournalHasPosts: async () => false }));
vi.mock("@/lib/locations/guideListings", async () => {
  const { getFamilyLocation: find } = await import("@/lib/familyGuide/locations");
  return { findFamilyLocation: async (slug: string) => find(slug) };
});
vi.mock("@/app/(professional)/family-guide/locations/[slug]/FamilyLocationTemplate", () => ({ default: () => null }));

const PHOTO: FamilyPhoto = { id: 1, image_url: "https://x/a.jpg", alt_text: null, caption: null, featured: false };
const UNPUBLISHED = "crissy-field";
const PUBLISHED = "palace-of-fine-arts";

async function render(slug: string) {
  const { default: Page } = await import("@/app/(professional)/family-guide/locations/[slug]/page");
  return Page({ params: Promise.resolve({ slug }) });
}

describe("family location page visibility", () => {
  beforeEach(() => { state.photos = []; });

  it("uses one unpublished and one published location from the registry", () => {
    expect(getFamilyLocation(UNPUBLISHED)?.published).toBe(false);
    expect(getFamilyLocation(PUBLISHED)?.published).toBe(true);
  });

  it("404s an unpublished location that has no photos", async () => {
    await expect(render(UNPUBLISHED)).rejects.toThrow(NOT_FOUND);
  });

  it("renders the unpublished location once it has a photo", async () => {
    state.photos = [PHOTO];
    await expect(render(UNPUBLISHED)).resolves.toBeTruthy();
  });

  it("always renders a published location, even when the photo read comes back empty", async () => {
    await expect(render(PUBLISHED)).resolves.toBeTruthy();
  });

  it("404s an unknown slug", async () => {
    await expect(render("not-a-place")).rejects.toThrow(NOT_FOUND);
  });
});
