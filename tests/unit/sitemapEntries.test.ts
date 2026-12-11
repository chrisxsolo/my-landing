// The sitemap weights each campus spot guide by whether its spot sections
// show photos, lists published location guides, and leaves utility pages out.
import { describe, expect, it, vi } from "vitest";
import sitemap from "@/app/sitemap";

const SITE = "https://www.soloxsnaps.com";
const WITH_PHOTOS = new Set(["uc-berkeley", "sjsu", "usf", "sf-state"]);

vi.mock("@/lib/professionalData", () => ({ getBlogPostSummaries: async () => [
  { slug: "story", id: 123, published_at: "2020-04-05", content_modified_at: "2025-05-01", cover_image_url: "/images/cover.jpg",
    extra_image_urls: ["/images/cover.jpg","/images/extra.jpg","/gallery/private","https://outside.example/private.jpg"] },
  { slug: "legacy", published_at: null, extra_image_urls: [] },
] }));
vi.mock("@/lib/blog/journalServices", () => ({ getJournalServicesByPostId: async () => ({ 123: "couples" }) }));
vi.mock("@/lib/locations/guideListings", () => ({ indexableDbGuidePaths: async () => [] }));
vi.mock("@/lib/pagePhotos/publicPages", () => ({
  getSchoolSpotsGuidePhotos: async (slug: string) => ({
    hero: null,
    gallery: [],
    // USF's only tagged photos sit under child compositions (the wolf sculpture), which still count.
    bySpot: WITH_PHOTOS.has(slug) ? { "main-quad": [], [slug === "usf" ? "los-lobos-de-loyola" : "main-quad"]: [{ id: "p1" }] } : { "main-quad": [] },
  }),
}));

describe("sitemap entries", async () => {
  const entries = await sitemap();
  const priorityOf = (path: string) => entries.find((e) => e.url === `${SITE}${path}`)?.priority;

  it("uses real content dates and unique, public story images only", () => {
    const story = entries.find(e => e.url === SITE + "/blog/story");
    expect(story?.lastModified).toEqual(new Date("2025-05-01"));
    expect(story?.images).toEqual([SITE + "/images/cover.jpg", SITE + "/images/extra.jpg"]);
    expect(entries.find(e => e.url === SITE + "/blog/legacy")?.lastModified).toBeUndefined();
  });

  it("includes the archive identified by session data, omitting empty archives", () => {
    expect(priorityOf("/blog/category/couples-photography")).toBeDefined();
    expect(priorityOf("/blog/category/portrait-photography")).toBeUndefined();
  });

  it("lists every campus spot guide", () => {
    for (const slug of ["uc-berkeley", "sjsu", "usf", "sf-state", "csueb", "santa-clara", "stanford"]) {
      expect(priorityOf(`/grads/${slug}/spots`)).toBeDefined();
    }
  });

  it("weights spot guides with photos above text-only ones", () => {
    expect(priorityOf("/grads/sjsu/spots")).toBe(0.8);
    expect(priorityOf("/grads/usf/spots")).toBe(0.8);
    expect(priorityOf("/grads/csueb/spots")).toBe(0.5);
    expect(priorityOf("/grads/santa-clara/spots")).toBe(0.5);
    expect(priorityOf("/grads/stanford/spots")).toBe(0.5);
  });

  it("includes the published Palace of Fine Arts couples guide and no unpublished guide", () => {
    expect(priorityOf("/couples-guide/locations/palace-of-fine-arts")).toBe(0.7);
    expect(priorityOf("/portrait-guide/locations/palace-of-fine-arts")).toBeUndefined();
  });

  it("leaves the noindex link hub out", () => {
    expect(priorityOf("/links")).toBeUndefined();
  });
});
