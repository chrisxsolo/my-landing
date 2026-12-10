import { afterEach, expect, it, vi } from "vitest";
import { S3Client } from "@aws-sdk/client-s3";
import type { SupabaseClient } from "@supabase/supabase-js";
import { R2GalleryStorage } from "@/lib/galleries/storage/r2";
import { browserDerivativeAction } from "@/lib/galleries/browserDerivatives";
import { DERIVATIVE_KINDS, type BeginDerivatives } from "@/lib/galleries/browserDerivativeSchema";
import type { Gallery, GalleryPhoto } from "@/lib/galleries/types";
const mocks = vi.hoisted(() => ({ storage: vi.fn(), photo: vi.fn() }));
vi.mock("@/lib/galleries/storage", async importOriginal => ({
  ...await importOriginal<object>(), getGalleryStorage: mocks.storage,
}));
vi.mock("@/lib/galleries/store", async importOriginal => ({
  ...await importOriginal<object>(), requirePhoto: mocks.photo,
}));
afterEach(() => vi.unstubAllEnvs());
it("keeps derivative checksum only in the signed query, avoiding R2 duplicate-header signature failures", async () => {
  vi.stubEnv("GALLERY_PROCESSING_MODE", "browser");
  const client = new S3Client({ region: "auto", forcePathStyle: true,
    endpoint: "https://example.r2.cloudflarestorage.com",
    credentials: { accessKeyId: "test", secretAccessKey: "test" },
    requestChecksumCalculation: "WHEN_REQUIRED" });
  mocks.storage.mockReturnValue(new R2GalleryStorage(client, "test"));
  const gallery = { id: "11111111-1111-4111-8111-111111111111", status: "draft" } as Gallery;
  const photo = { id: "22222222-2222-4222-8222-222222222222", version: 1, status: "processing" } as GalleryPhoto;
  mocks.photo.mockResolvedValue(photo);
  const derivative = { width: 100, height: 60, bytes: 20, checksum: "0".repeat(64) };
  const input: BeginDerivatives = { action: "begin", width: 100, height: 60, capture_date: null,
    derivatives: { fullscreen: derivative, preview: derivative, thumbnail: derivative, web: derivative } };
  const rpc = vi.fn(async (_name, args) => ({ error: null,
    data: { ...args.p_attempt, version: 1, expires_at: new Date(Date.now() + 900_000).toISOString() } }));
  try {
    const result = await browserDerivativeAction({ rpc } as unknown as SupabaseClient, gallery, photo.id, input);
    expect(result).toHaveProperty("uploads");
    const uploads = (result as { uploads: Record<string, { upload_url: string; headers: Record<string, string> }> }).uploads;
    for (const kind of DERIVATIVE_KINDS) {
      const url = new URL(uploads[kind].upload_url);
      expect(url.searchParams.get("x-amz-checksum-sha256")).toBe(Buffer.from(derivative.checksum, "hex").toString("base64"));
      expect(uploads[kind].headers).not.toHaveProperty("x-amz-checksum-sha256");
      expect(uploads[kind].headers["Cache-Control"]).toBe("private, no-store");
      expect(url.searchParams.get("X-Amz-SignedHeaders")).toContain("content-length");
      expect(url.searchParams.get("X-Amz-SignedHeaders")).toContain("if-none-match");
    }
  } finally { client.destroy(); }
});
