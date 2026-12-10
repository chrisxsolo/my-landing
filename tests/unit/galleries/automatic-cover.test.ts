import { beforeEach, expect, it, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Gallery, GalleryPhoto } from "@/lib/galleries/types";
const signGet = vi.hoisted(() => vi.fn(async (key: string) => `signed:${key}`));
vi.mock("@/lib/galleries/storage", () => ({
  getGalleryStorage: () => ({ signGet }),
}));
import { publicGallery } from "@/lib/galleries/media";
const ready = {
  id: "photo",
  gallery_id: "gallery",
  status: "ready",
  hidden: false,
  derivatives: { fullscreen: { key: "cover.jpg" } },
} as unknown as GalleryPhoto;
function database(
  selected: GalleryPhoto | null,
  fallback: GalleryPhoto | null,
) {
  const queries: Record<string, unknown>[] = [];
  const db = {
    from: (table: string) => {
      const filters: Record<string, unknown> = { table };
      queries.push(filters);
      const q = {
        select: () => q,
        eq: (key: string, value: unknown) => {
          filters[key] = value;
          return q;
        },
        order: () => q,
        limit: () => q,
        maybeSingle: async () => ({
          data: filters.id ? selected : fallback,
          error: null,
        }),
        then: (resolve: (result: unknown) => unknown) =>
          Promise.resolve({ data: [], error: null }).then(resolve),
      };
      return q;
    },
  } as unknown as SupabaseClient;
  return { db, queries };
}
beforeEach(() => vi.clearAllMocks());
it("automatically covers a gallery with its first visible ready photograph", async () => {
  const { db, queries } = database(null, ready);
  const result = await publicGallery(db, {
    id: "gallery",
    cover_photo_id: null,
  } as Gallery);
  expect(result.cover_url).toBe("signed:cover.jpg");
  expect(queries).toContainEqual({
    table: "gallery_photos",
    gallery_id: "gallery",
    status: "ready",
    hidden: false,
  });
});
it("keeps a manually chosen ready cover", async () => {
  const { db } = database(ready, null);
  const result = await publicGallery(db, {
    id: "gallery",
    cover_photo_id: "11111111-1111-4111-8111-111111111111",
  } as Gallery);
  expect(result.cover_url).toBe("signed:cover.jpg");
});
it.each([null, { ...ready, hidden: true }, { ...ready, status: "processing" }])(
  "replaces an unavailable selected cover (%j)",
  async (selected) => {
    const { db } = database(selected as GalleryPhoto | null, ready);
    const result = await publicGallery(db, {
      id: "gallery",
      cover_photo_id: "11111111-1111-4111-8111-111111111111",
    } as Gallery);
    expect(result.cover_url).toBe("signed:cover.jpg");
  },
);
it("supports galleries without any ready photos", async () => {
  const { db } = database(null, null);
  expect(
    (await publicGallery(db, { id: "gallery" } as Gallery)).cover_url,
  ).toBeNull();
  expect(signGet).not.toHaveBeenCalled();
});
