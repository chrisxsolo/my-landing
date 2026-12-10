import { afterEach, expect, it, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import { BUILTIN_PRESETS } from "@/lib/galleries/presetCatalog";
import { parseGalleryInput } from "@/lib/galleries/security";
import { GALLERY_TABLES } from "@/lib/galleries/constants";

vi.mock("@/lib/galleries/store", () => ({
  activity: vi.fn(),
  adminGallery: (row: unknown) => row,
}));
import { createGallery } from "@/lib/galleries/create";

afterEach(() => vi.useRealTimers());
it("creates a draft from the selected preset with fresh expiration and the submitted client identity", async () => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-12-10T12:00:00Z"));
  const insert = vi.fn().mockImplementation((row) => ({
    select: () => ({
      single: async () => ({
        data: { ...row, id: "new-gallery" },
        error: null,
      }),
    }),
  }));
  const db = {
    from: (table: string) =>
      table === GALLERY_TABLES.galleries
        ? { insert }
        : {
            select: () => ({
              order: async () => ({
                data: [
                  {
                    id: "saved",
                    name: "Saved",
                    is_default: false,
                    settings: {
                      ...BUILTIN_PRESETS[0].settings,
                      privacy: "unlisted",
                      expiration_policy: "6mo",
                    },
                  },
                ],
                error: null,
              }),
            }),
          },
  } as unknown as SupabaseClient;
  await createGallery(
    db,
    parseGalleryInput({
      title: "Client gallery",
      slug: "client-gallery",
      preset_id: "saved",
      client_email: "specific@example.invalid",
      client_name: "Specific client",
    }),
  );
  expect(insert.mock.calls[0][0]).toMatchObject({
    status: "draft",
    privacy: "unlisted",
    expires_at: "2027-06-10T12:00:00.000Z",
    client_email: "specific@example.invalid",
    client_name: "Specific client",
    password_hash: null,
    download_pin_hash: null,
  });
  expect(insert.mock.calls[0][0]).not.toHaveProperty("expiration_policy");
  expect(insert.mock.calls[0][0]).not.toHaveProperty("preset_id");
});
