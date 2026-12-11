import { afterEach, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { GET } from "@/app/api/followups/worker/route";
const mocks = vi.hoisted(() => ({ run: vi.fn() }));
vi.mock("@/lib/supabaseServer", () => ({ createSupabaseServerClient: () => ({}) }));
vi.mock("@/lib/followups/service", () => ({ runFollowups: mocks.run }));
afterEach(() => { vi.unstubAllEnvs(); vi.clearAllMocks(); });
it("fails closed when the cron secret is not configured", async () => {
  vi.stubEnv("CRON_SECRET", "");
  expect((await GET(new NextRequest("https://example.com/api/followups/worker", { headers: { authorization: "Bearer " } }))).status).toBe(401);
  expect(mocks.run).not.toHaveBeenCalled();
});
it("requires exact cron bearer authorization", async () => {
  vi.stubEnv("CRON_SECRET", "synthetic-secret");
  expect((await GET(new NextRequest("https://example.com/api/followups/worker"))).status).toBe(401);
});
it("never sends from previews sharing the production database", async () => {
  vi.stubEnv("CRON_SECRET", "synthetic-secret"); vi.stubEnv("VERCEL_ENV", "preview");
  expect((await GET(new NextRequest("https://example.com/api/followups/worker", { headers: { authorization: "Bearer synthetic-secret" } }))).status).toBe(409);
  expect(mocks.run).not.toHaveBeenCalled();
});
it("runs only authorized production cron requests", async () => {
  vi.stubEnv("CRON_SECRET", "synthetic-secret"); vi.stubEnv("VERCEL_ENV", "production");
  mocks.run.mockResolvedValue({ sent: 0, held: 0, scanned: 0, limited: false });
  expect((await GET(new NextRequest("https://example.com/api/followups/worker", { headers: { authorization: "Bearer synthetic-secret" } }))).status).toBe(200);
  expect(mocks.run).toHaveBeenCalledTimes(1);
});
