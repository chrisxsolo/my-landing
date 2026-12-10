import { describe, expect, it } from "vitest";
import { canOpenGallery, hashSecret, verifySecret, safeFilename, validateUpload, parseGalleryInput } from "@/lib/galleries/security";
import type { Gallery } from "@/lib/galleries/types";

const gallery = { status: "published", expires_at: null } as Gallery;
describe("gallery security boundaries", () => {
  it("denies unpublished, archived, deleted and expired galleries", () => {
    for (const status of ["draft", "archived", "deleted"] as const) expect(canOpenGallery({ ...gallery, status })).toBe(false);
    expect(canOpenGallery({ ...gallery, expires_at: "2000-01-01T00:00:00Z" })).toBe(false);
    expect(canOpenGallery(gallery)).toBe(true);
  });
  it("stores salted password hashes and rejects wrong passwords", async () => {
    const first = await hashSecret("a secure gallery password");
    expect(first).not.toContain("a secure gallery password");
    expect(first).not.toEqual(await hashSecret("a secure gallery password"));
    expect(await verifySecret("a secure gallery password", first)).toBe(true);
    expect(await verifySecret("wrong", first)).toBe(false);
    expect(await verifySecret("wrong", "malformed")).toBe(false);
  });
  it("rejects traversal, control characters and unsupported uploads", () => {
    for (const name of ["../photo.jpg", "a/b.jpg", "a\\b.jpg", "a\u0000.jpg"]) expect(() => safeFilename(name)).toThrow();
    expect(safeFilename("Family 001.JPG")).toBe("Family 001.JPG");
    expect(() => validateUpload({ filename: "a.jpg", mime_type: "text/html", size_bytes: 5, checksum: "a".repeat(64) })).toThrow();
    expect(() => validateUpload({ filename: "a.jpg", mime_type: "image/jpeg", size_bytes: 999999999, checksum: "a".repeat(64) })).toThrow();
    expect(validateUpload({ filename: "a.jpg", mime_type: "image/jpeg", size_bytes: 50, checksum: "a".repeat(64) }).filename).toBe("a.jpg");
  });
  it("creates private drafts and rejects unsafe or unknown properties", () => {
    const parsed = parseGalleryInput({ title: "Graduation", slug: "grad-2026", client_name: "Chris", client_email: "chris@example.com" });
    expect(parsed.privacy).toBe("client_only");
    expect(() => parseGalleryInput({ ...parsed, status: "published" })).toThrow();
    expect(() => parseGalleryInput({ ...parsed, slug: "../secret" })).toThrow();
  });
});
