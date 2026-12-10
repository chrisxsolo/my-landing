import { beforeEach, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import type { SupabaseClient } from "@supabase/supabase-js";
const mocks = vi.hoisted(() => ({ gallery: vi.fn(), activity: vi.fn() }));
vi.mock("@/lib/galleries/store", () => ({
  galleryBySlug: mocks.gallery,
  activity: mocks.activity,
}));
import { openGallery } from "@/lib/galleries/access";
import { hashSecret } from "@/lib/galleries/security";
const req = new NextRequest(
  "https://studio.example/api/galleries/test/access",
  { method: "POST" },
);
function db() {
  const q = {
    select: () => q,
    eq: () => q,
    gt: () => q,
    delete: () => q,
    insert: () => q,
    maybeSingle: async () => ({
      data: { email: "client@example.com", verified_client: false },
      error: null,
    }),
    then: (resolve: (v: unknown) => unknown) =>
      Promise.resolve({ data: null, error: null }).then(resolve),
  };
  return {
    from: () => q,
    rpc: async () => ({ data: true, error: null }),
  } as unknown as SupabaseClient;
}
beforeEach(async () =>
  mocks.gallery.mockResolvedValue({
    id: "gallery",
    status: "published",
    privacy: "password",
    expires_at: null,
    access_version: 2,
    password_hash: await hashSecret("Abc234Xyz9"),
  }),
);
it("does not let an invitation token bypass the collection password", async () => {
  await expect(
    openGallery(db(), req, "test", { token: "valid-invite" }),
  ).rejects.toMatchObject({ status: 401 });
});
it("accepts the emailed password even when an old invitation fragment is present", async () => {
  expect(
    (
      await openGallery(db(), req, "test", {
        token: "old-invite",
        password: "Abc234Xyz9",
      })
    ).status,
  ).toBe(200);
});
it("rejects an incorrect collection password", async () => {
  await expect(
    openGallery(db(), req, "test", { password: "wrong" }),
  ).rejects.toMatchObject({ status: 403 });
});
it("preserves private invitation access for client-only galleries", async () => {
  mocks.gallery.mockResolvedValue({
    id: "gallery",
    status: "published",
    privacy: "client_only",
    expires_at: null,
    access_version: 2,
  });
  expect(
    (await openGallery(db(), req, "test", { token: "valid-invite" })).status,
  ).toBe(200);
});
