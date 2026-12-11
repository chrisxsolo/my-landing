import { expect, it, vi, afterEach } from "vitest";
import { journalSearch, searchPeriods } from "@/lib/blog/journalSearch";
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});
it("never uses Gmail credentials or reports zero traffic without Search Console access", async () => {
  vi.stubEnv("GSC_REFRESH_TOKEN", "");
  const fetcher = vi.fn();
  vi.stubGlobal("fetch", fetcher);
  expect(await journalSearch()).toEqual({ connected: false });
  expect(fetcher).not.toHaveBeenCalled();
});
it("compares complete non-overlapping 28 day windows with a three-day reporting allowance", () => {
  expect(searchPeriods("2026-12-11")).toEqual([
    { startDate: "2026-11-11", endDate: "2026-12-08" },
    { startDate: "2026-10-14", endDate: "2026-11-10" },
  ]);
});
it("requests final web and image results for the journal and reuses the response", async () => {
  vi.stubEnv("GSC_REFRESH_TOKEN", "fake");
  vi.stubEnv("GSC_SITE_URL", "sc-domain:example.org");
  vi.stubEnv("GOOGLE_CLIENT_ID", "fixture");
  vi.stubEnv("GOOGLE_CLIENT_SECRET", "fixture");
  const fetcher = vi.fn(async (url: string, options: RequestInit) => {
    if (url.includes("oauth2")) return Response.json({ access_token: "test-only" });
    expect(url).toContain("sc-domain%3Aexample.org");
    expect(options.headers).toMatchObject({ Authorization: "Bearer test-only" });
    const body = JSON.parse(String(options.body));
    expect(body.dataState).toBe("final");
    expect(body.dimensionFilterGroups[0].filters[0].expression).toMatch(/\/blog\/$/);
    return Response.json({ rows: [{ keys: [body.type, ...body.dimensions] }] });
  });
  vi.stubGlobal("fetch", fetcher);
  const result = await journalSearch();
  expect(result).toMatchObject({
    connected: true,
    image: [{ keys: ["image", "page"] }],
    queries: [{ keys: ["web", "page", "query"] }],
  });
  expect(await journalSearch()).toBe(result);
  expect(fetcher).toHaveBeenCalledTimes(5);
});
