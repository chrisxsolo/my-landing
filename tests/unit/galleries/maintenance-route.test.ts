import { afterEach, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
const maintenance = vi.hoisted(() => vi.fn());
vi.mock("@/lib/galleries/trashCleanup", () => ({
  maintainGalleryStorage: maintenance,
}));
vi.mock("@/lib/galleries/http", async (original) => ({
  ...(await original<typeof import("@/lib/galleries/http")>()),
  galleryDb: () => ({}),
}));
import { GET } from "@/app/api/admin/galleries/maintenance/route";
afterEach(() => {
  vi.unstubAllEnvs();
  vi.clearAllMocks();
});
it("fails closed with no cron secret or an invalid bearer", async () => {
  vi.stubEnv("CRON_SECRET", "");
  expect(
    (
      await GET(
        new NextRequest("https://site.test/api/admin/galleries/maintenance"),
      )
    ).status,
  ).toBe(401);
  vi.stubEnv("CRON_SECRET", "secret");
  expect(
    (
      await GET(
        new NextRequest("https://site.test/api/admin/galleries/maintenance", {
          headers: { authorization: "Bearer wrong" },
        }),
      )
    ).status,
  ).toBe(401);
  expect(maintenance).not.toHaveBeenCalled();
});
it("does not let a preview deployment clean production files", async () => {
  vi.stubEnv("CRON_SECRET", "secret");
  vi.stubEnv("VERCEL_ENV", "preview");
  expect(
    (
      await GET(
        new NextRequest("https://site.test/api/admin/galleries/maintenance", {
          headers: { authorization: "Bearer secret" },
        }),
      )
    ).status,
  ).toBe(409);
  expect(maintenance).not.toHaveBeenCalled();
});
it("runs cleanup for an authenticated production cron", async () => {
  vi.stubEnv("CRON_SECRET", "secret");
  vi.stubEnv("VERCEL_ENV", "production");
  maintenance.mockResolvedValue({ deleted_count: 5 });
  const result = await GET(
    new NextRequest("https://site.test/api/admin/galleries/maintenance", {
      headers: { authorization: "Bearer secret" },
    }),
  );
  expect(result.status).toBe(200);
  expect(await result.json()).toEqual({ deleted_count: 5 });
});
