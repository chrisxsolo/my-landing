import { beforeEach, expect, it, vi } from "vitest";
import { NextRequest, NextResponse } from "next/server";
const mocks = vi.hoisted(() => ({
  auth: vi.fn(),
  load: vi.fn(),
  inquiry: vi.fn(),
  from: vi.fn(),
}));
vi.mock("@/lib/requireAdmin", () => ({ requireAdmin: mocks.auth }));
vi.mock("@/lib/clientResources", () => ({ loadClientResources: mocks.load }));
vi.mock("@/lib/clientSessions", () => ({
  todayInClientSessionTimeZone: () => "2026-12-10",
}));
vi.mock("@/lib/supabaseServer", () => ({
  createSupabaseServerClient: () => ({ from: mocks.from }),
}));
import { GET } from "@/app/api/admin/inquiries/[id]/resources/route";
const request = new NextRequest(
  "https://site.test/api/admin/inquiries/42/resources",
);
const context = (id = "42") => ({ params: Promise.resolve({ id }) });
beforeEach(() => {
  vi.clearAllMocks();
  mocks.auth.mockReturnValue(null);
  const query = {
    select: () => query,
    eq: () => query,
    maybeSingle: mocks.inquiry,
  };
  mocks.from.mockReturnValue(query);
  mocks.inquiry.mockResolvedValue({ data: { id: 42 }, error: null });
  mocks.load.mockResolvedValue({ invoices: [], contracts: [], galleries: [] });
});
it("requires admin authentication before reading client data", async () => {
  mocks.auth.mockReturnValue(
    NextResponse.json({ error: "Unauthorized" }, { status: 401 }),
  );
  expect((await GET(request, context())).status).toBe(401);
  expect(mocks.from).not.toHaveBeenCalled();
  expect(mocks.load).not.toHaveBeenCalled();
});
it("rejects invalid inquiry identifiers", async () => {
  expect((await GET(request, context("42,invoice_id.gt.0"))).status).toBe(400);
  expect(mocks.from).not.toHaveBeenCalled();
});
it("returns 404 for a missing client and never reads linked resources", async () => {
  mocks.inquiry.mockResolvedValue({ data: null, error: null });
  expect((await GET(request, context())).status).toBe(404);
  expect(mocks.load).not.toHaveBeenCalled();
});
it("returns private, uncached resources for the requested inquiry", async () => {
  const result = await GET(request, context());
  expect(result.status).toBe(200);
  expect(result.headers.get("cache-control")).toBe("private, no-store");
  expect(mocks.load).toHaveBeenCalledWith(expect.anything(), 42, "2026-12-10");
});
