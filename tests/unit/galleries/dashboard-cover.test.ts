import { beforeEach, expect, it, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Gallery } from "@/lib/galleries/types";
const mocks = vi.hoisted(() => ({ cover: vi.fn(), photoUrl: vi.fn() }));
vi.mock("@/lib/galleries/media", () => ({
  galleryCover: mocks.cover,
  photoUrl: mocks.photoUrl,
}));
import { galleryDashboard } from "@/lib/galleries/dashboard";
function database(gallery: Gallery) {
  return {
    from: (table: string) => {
      const result = { data: table === "client_galleries" ? [gallery] : [], count: 1, error: null };
      const q = {
        select: () => q, eq: () => q, neq: () => q, order: () => q,
        range: () => q, limit: () => q,
        then: (resolve: (value: unknown) => unknown) => Promise.resolve(result).then(resolve),
      };
      return q;
    },
    rpc: async () => ({ data: { per_gallery: [], storage_bytes: 0 }, error: null }),
  } as unknown as SupabaseClient;
}
beforeEach(() => {
  vi.clearAllMocks();
  mocks.photoUrl.mockResolvedValue("signed:preview.webp");
});
it("uses the shared automatic-cover selection for dashboard cards", async () => {
  const gallery = { id: "gallery", cover_photo_id: null } as Gallery;
  const cover = { id: "first-visible-ready-photo" };
  mocks.cover.mockResolvedValue(cover);
  const db = database(gallery);
  const result = await galleryDashboard(db, new URLSearchParams());
  expect(result.galleries[0].cover_url).toBe("signed:preview.webp");
  expect(mocks.cover).toHaveBeenCalledWith(db, gallery);
  expect(mocks.photoUrl).toHaveBeenCalledWith(cover, "preview");
});
it("keeps an empty dashboard gallery without a cover", async () => {
  mocks.cover.mockResolvedValue(null);
  const result = await galleryDashboard(database({ id: "empty" } as Gallery), new URLSearchParams());
  expect(result.galleries[0].cover_url).toBeNull();
  expect(mocks.photoUrl).not.toHaveBeenCalled();
});
