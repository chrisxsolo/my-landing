import { beforeEach, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { z } from "zod";
const mocks = vi.hoisted(() => ({ archive: vi.fn() }));
vi.mock("@/lib/galleries/access", () => ({
  authorizeGallery: async () => ({ gallery: { access_version: 1 } }),
}));
vi.mock("@/lib/galleries/downloads", async (original) => ({
  ...(await original<typeof import("@/lib/galleries/downloads")>()),
  requestArchive: mocks.archive,
}));
vi.mock("@/lib/galleries/downloadReceipt", () => ({
  downloadReceipt: () => "receipt",
  receiptCookie: () => "download",
}));
vi.mock("@/lib/galleries/http", async (original) => {
  const actual = await original<typeof import("@/lib/galleries/http")>();
  return {
    ...actual,
    galleryRoute: async (_req: unknown, _admin: boolean, action: (db: unknown) => unknown) => {
      try { return await action({}); }
      catch (error) { return actual.galleryFailure(error); }
    },
  };
});
import { body } from "@/lib/galleries/http";
import { POST } from "@/app/api/galleries/[slug]/downloads/route";
const url = "http://localhost/api/galleries/portraits/downloads";
function request(value: string, length?: number) {
  return new NextRequest(url, {
    method: "POST",
    body: value,
    headers: length === undefined ? {} : { "content-length": String(length) },
  });
}
beforeEach(() => {
  vi.clearAllMocks();
  mocks.archive.mockResolvedValue({ job_id: "job", status: "ready" });
});
it("accepts the schema's maximum 10,000-photo selection through the download route", async () => {
  const photo_ids = Array.from({ length: 10_000 }, (_, i) =>
    `11111111-1111-4111-8111-${String(i).padStart(12, "0")}`);
  const value = JSON.stringify({ resolution: "original", photo_ids });
  expect(value.length).toBeGreaterThan(100_000);
  const response = await POST(request(value, value.length), {
    params: Promise.resolve({ slug: "portraits" }),
  });
  expect(response.status).toBe(202);
  expect(mocks.archive.mock.calls[0][3].photo_ids).toEqual(photo_ids);
});
it.each([undefined, 1, 400_001])("rejects an oversized download with content-length %s", async (length) => {
  const response = await POST(request(" ".repeat(400_001), length), {
    params: Promise.resolve({ slug: "portraits" }),
  });
  expect(response.status).toBe(413);
  expect(mocks.archive).not.toHaveBeenCalled();
});
it("keeps the default route cap and counts UTF-8 bytes without trusting Content-Length", async () => {
  await expect(body(request(JSON.stringify("é".repeat(50_000))), z.string()))
    .rejects.toMatchObject({ status: 413 });
  expect(await body(request(JSON.stringify({ title: "Portraits" })), z.object({ title: z.string() })))
    .toEqual({ title: "Portraits" });
});
it("returns validation errors for malformed JSON", async () => {
  await expect(body(request("{invalid"), z.object({ title: z.string() })))
    .rejects.toBeInstanceOf(z.ZodError);
});
