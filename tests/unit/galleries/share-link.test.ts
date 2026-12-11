import { beforeEach, afterEach, expect, it, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Gallery } from "@/lib/galleries/types";
const mocks = vi.hoisted(() => ({ password: vi.fn() }));
vi.mock("@/lib/galleries/shareEmailStore", () => ({
  sharePassword: mocks.password,
}));
import { shareGalleryLink } from "@/lib/galleries/shareLink";
import { sealPassword, openPassword } from "@/lib/galleries/sharePassword";
const gallery = {
  id: "gallery",
  slug: "portraits",
  status: "published",
  privacy: "client_only",
  expires_at: null,
  purging_at: null,
  updated_at: "2026-12-10T12:00:00Z",
  access_version: 1,
} as Gallery;
const rpc = vi.fn();
const db = { rpc } as unknown as SupabaseClient;
beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv("ADMIN_SESSION_SECRET", "test-key");
  mocks.password.mockResolvedValue({
    password: "Abc234Xyz9",
    hash: "hash",
    replaces: false,
  });
  rpc.mockResolvedValue({
    data: {
      slug: "portraits",
      password_ciphertext: sealPassword(gallery.id, "Abc234Xyz9"),
    },
    error: null,
  });
});
afterEach(() => vi.unstubAllEnvs());
it("installs password protection before returning a link and its working password", async () => {
  expect(await shareGalleryLink(db, gallery)).toEqual({
    path: "/gallery/portraits",
    password: "Abc234Xyz9",
  });
  const [name, args] = rpc.mock.calls[0];
  expect(name).toBe("gallery_share_password");
  expect(args).toMatchObject({
    p_gallery: gallery.id,
    p_updated_at: gallery.updated_at,
    p_hash: "hash",
  });
  expect(openPassword(gallery.id, args.p_ciphertext)).toBe("Abc234Xyz9");
});
it("reveals an existing generated password without rotating it", async () => {
  expect(
    (await shareGalleryLink(db, { ...gallery, privacy: "password" })).password,
  ).toBe("Abc234Xyz9");
  expect(rpc).not.toHaveBeenCalled();
});
it("does not silently replace an unrecoverable manual password", async () => {
  mocks.password.mockResolvedValue({
    password: "Abc234Xyz9",
    hash: "hash",
    replaces: true,
  });
  expect(
    (await shareGalleryLink(db, { ...gallery, privacy: "password" })).password,
  ).toBeNull();
  expect(rpc).not.toHaveBeenCalled();
  await shareGalleryLink(db, { ...gallery, privacy: "password" }, true);
  expect(rpc).toHaveBeenCalledOnce();
});
it("uses the atomic winner's password on simultaneous share requests", async () => {
  rpc.mockResolvedValue({
    data: {
      slug: "new-slug",
      password_ciphertext: sealPassword(gallery.id, "Other23456"),
    },
    error: null,
  });
  expect(await shareGalleryLink(db, gallery)).toEqual({
    path: "/gallery/new-slug",
    password: "Other23456",
  });
});
it("refuses to return a password if protection could not be installed", async () => {
  rpc.mockResolvedValue({
    error: { code: "P0001", message: "The gallery changed." },
  });
  await expect(shareGalleryLink(db, gallery)).rejects.toThrow(
    "The gallery changed.",
  );
});
it("refuses unavailable galleries before preparing any password", async () => {
  await expect(
    shareGalleryLink(db, { ...gallery, status: "draft" }),
  ).rejects.toThrow();
  expect(mocks.password).not.toHaveBeenCalled();
});
