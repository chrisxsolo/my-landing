import { expect, it, vi } from "vitest";
import { storyPhotos } from "@/app/(professional)/blog/[slug]/storyPhotos";

const publicUrl = (hash: string) =>
  "https://photos.example/storage/v1/object/public/grad-photos/engine/4106166e-57c6-46ea-8105-95b811a1756c/" +
  "c75bf65c-b6a9-47de-94df-0c3b7fd9b551/" + hash.repeat(64) + ".jpg";

vi.mock("@/lib/publicContentCache", () => ({ cachePublicContent: (fn: unknown) => fn }));
vi.mock("@/lib/supabaseServer", () => ({
  createSupabaseServerClient: () => ({
    from: () => ({ select: () => ({ in: () => ({
      not: async () => ({ data: [{ public_derivative_url: publicUrl("a"), width: 1600, height: 2400 }] }),
    }) }) }),
  }),
}));

it("uses only exact public derivatives for layout, retaining alt order for replaced and legacy photos", async () => {
  const { cover, gallery } = await storyPhotos({
    id: 4, slug: "sample", title: "Sample", body: "Body", published_at: "2026-10-01T00:00:00Z",
    cover_image_url: publicUrl("a"), extra_image_urls: [publicUrl("b"), "/manual.jpg"],
    extra_image_alts: ["Replaced photo", "Handpicked photo"],
  });
  expect(cover?.ratio).toBeCloseTo(2 / 3);
  expect(gallery.map(photo => photo.ratio)).toEqual([undefined, undefined]);
  expect(gallery.map(photo => photo.description)).toEqual(["Replaced photo", "Handpicked photo"]);
});
