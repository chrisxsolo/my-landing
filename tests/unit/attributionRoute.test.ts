import { NextRequest } from "next/server";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { GET } from "@/app/api/admin/attribution/route";
import { normalizeEventPath } from "@/lib/contentEngine/trackEventRules";
import { journalSearch } from "@/lib/blog/journalSearch";

vi.mock("@/lib/blog/journalSearch", async (original) => ({
  ...await original<typeof import("@/lib/blog/journalSearch")>(), journalSearch: vi.fn(),
}));

const request = (authorized = true) => new NextRequest("http://localhost/api/admin/attribution?search=1", {
  headers: authorized ? { cookie: "admin_session=demo" } : {},
});

const sid = { anonymous_session_id: "private-visitor-id" };
const inquiry = { ...sid, id: 1, created_at: "2026-11-02T07:00:00Z", message: "", session_type: "couples" };
const payment = { id: 1, amount_cents: 1200, status: "active", inquiry_id: 1, paid_at: inquiry.created_at };
const tables: Record<string, unknown[]> = {
  inquiries: [inquiry, { ...inquiry, id: 2, created_at: "2026-11-02T08:00:00Z" }],
  visitor_sessions: [{ ...sid, first_seen_at: "2026-10-25T12:00:00Z", landing_page: "/blog/test" }],
  payments: [payment, { ...payment, id: 2, amount_cents: 300 }],
  content_events: [],
};
beforeEach(() => {
  vi.stubEnv("ADMIN_SESSION_SECRET", "demo");
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://example.invalid");
  vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "test-only");
  vi.stubGlobal("fetch", async (url: string) => {
    const { pathname, searchParams } = new URL(url);
    const offset = Number(searchParams.get("offset"));
    const table = pathname.split("/").at(-1)!;
    return Response.json(tables[table].slice(offset, offset + 1));
  });
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.resetAllMocks();
});

it("tracks public category pages without allowing private collections", () => {
  expect(normalizeEventPath("/portfolio/grads?utm_source=ig")).toBe("/portfolio/grads");
  expect(normalizeEventPath("/portfolio/families/")).toBe("/portfolio/families");
  expect(normalizeEventPath("/portfolio/private")).toBeNull();
  expect(normalizeEventPath("/gallery/demo")).toBeNull();
});

it("refuses anonymous access before invoking the search provider", async () => {
  expect((await GET(request(false))).status).toBe(401);
  expect(journalSearch).not.toHaveBeenCalled();
});

it("paginates beyond the server cap and distinguishes disconnected search from zero traffic", async () => {
  vi.mocked(journalSearch).mockResolvedValue({ connected: false });
  const response = await GET(request());
  expect(await response.json()).toMatchObject({
    report: { totals: { inquiries: 2, totalRevenueCents: 1500 } }, search: { status: "disconnected" },
  });
  expect(response.headers.get("cache-control")).toContain("no-store");
});

it("compares public journal metrics with all-source inquiry cohorts in Pacific time without exposing queries", async () => {
  const row = { keys: ["https://www.soloxsnaps.com/blog/test?tag=demo"], clicks: 1, impressions: 500, ctr: 0.002, position: 8 };
  vi.mocked(journalSearch).mockResolvedValue({
    connected: true, startDate: "2026-10-05", endDate: "2026-11-01",
    web: [row, { ...row, keys: ["https://other.invalid/blog/test"] }],
    image: [], previous: [], queries: [{ ...row, keys: [...row.keys, "private-query"] }],
  });
  const response = await GET(request());
  const result = await response.json();
  expect(result.search).toMatchObject({
    status: "available",
    pages: [{
      path: "/blog/test", web: { impressions: 500, clicks: 1, position: 8, ctr: 0.002 },
      previousWeb: null, image: null,
      current: { inquiries: 1, collectedCents: 1500, paidInquiries: 1 },
      previous: { inquiries: 0, collectedCents: 0, paidInquiries: 0 },
      opportunities: ["review-snippet"],
    }],
  });
  expect(JSON.stringify(result)).not.toMatch(/private-query|private-visitor-id|other.invalid/);
});

it("retains the report and suppresses private diagnostic text on provider failure", async () => {
  vi.mocked(journalSearch).mockRejectedValue(new Error("sensitive details"));
  const result = await (await GET(request())).json();
  expect(result).toMatchObject({ report: { totals: { inquiries: 2 } }, search: { status: "unavailable" } });
  expect(JSON.stringify(result)).not.toContain("sensitive details");
});

it("keeps the default report independent of Search Console and free of raw IDs", async () => {
  const response = await GET(new NextRequest("http://localhost/api/admin/attribution", {
    headers: { cookie: "admin_session=demo" },
  }));
  const body = await response.json();
  expect(Object.keys(body)).toEqual(["report"]);
  expect(body.report.byLandingPage).toMatchObject([{ key: "/blog/test", inquiries: 2, revenueCents: 1500 }]);
  expect(journalSearch).not.toHaveBeenCalled();
  expect(JSON.stringify(body)).not.toContain("private-visitor-id");
});

it("combines URL variants with impression-weighted position and avoids low-sample alerts", async () => {
  const row = { keys: ["https://www.soloxsnaps.com/blog/test"], clicks: 0, impressions: 30, ctr: 0, position: 3 };
  vi.mocked(journalSearch).mockResolvedValue({
    connected: true, startDate: "2026-10-05", endDate: "2026-11-01",
    web: [row, { ...row, position: 7, impressions: 90, keys: ["https://www.soloxsnaps.com/blog/test/"] }],
    image: [], previous: [{ ...row, impressions: 300 }], queries: [],
  });
  const { search } = await (await GET(request())).json();
  expect(search.current.byService).toEqual({ couples: 1 });
  expect(search.previous).toMatchObject({ startDate: "2026-09-07", endDate: "2026-10-04" });
  expect(search.pages).toMatchObject([{
    path: "/blog/test", web: { impressions: 120, position: 6 }, opportunities: ["review-visibility"],
  }]);
});
