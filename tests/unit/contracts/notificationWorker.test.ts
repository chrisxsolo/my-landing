import { afterEach, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { GET, POST } from "@/app/api/contract-notifications/worker/route";
afterEach(() => vi.unstubAllEnvs());
it("refuses unauthenticated retries even when no cron secret is configured", async () => {
  vi.stubEnv("CRON_SECRET", "");
  expect((await GET(new NextRequest("https://example.com/api/contract-notifications/worker"))).status).toBe(401);
  expect((await POST(new NextRequest("https://example.com/api/contract-notifications/worker", { method: "POST" }))).status).toBe(401);
});
it("refuses to send from a preview deployment", async () => {
  vi.stubEnv("CRON_SECRET", "fake-secret"); vi.stubEnv("VERCEL_ENV", "preview");
  const req = new NextRequest("https://example.com/api/contract-notifications/worker", { headers: { authorization: "Bearer fake-secret" } });
  expect((await GET(req)).status).toBe(409);
});
