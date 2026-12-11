import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
const mocks = vi.hoisted(() => ({ resolve: vi.fn(), submit: vi.fn() }));
vi.mock("@/lib/supabaseServer", () => ({ createSupabaseServerClient: () => ({}) }));
vi.mock("@/lib/bookingJourney/access", () => ({ resolveBookingInvoice: mocks.resolve }));
vi.mock("@/lib/bookingBundles/preparation", () => ({ submitQuestionnaire: mocks.submit }));
const route = await import("@/app/api/booking/[token]/questionnaire/route");
let request = 0;
const invoice = { id: "11111111-1111-4111-8111-111111111111", status: "sent", is_practice: false, link_version: 3 };
function post(body: unknown = { expected_revision: 1, answers: { q1: "Campus" } }, headers: Record<string, string> = {}) {
  return route.POST(new NextRequest("http://localhost/api/booking/example/questionnaire", { method: "POST", body: JSON.stringify(body), headers: {
    "content-type": "application/json", "sec-fetch-site": "same-origin", "x-forwarded-for": `192.0.2.${++request}`, ...headers,
  } }), { params: Promise.resolve({ token: "example" }) });
}
beforeEach(() => {
  process.env.ADMIN_SESSION_SECRET = "unit-bundle-admin";
  mocks.resolve.mockReset().mockResolvedValue({ access: "granted", record: { invoice }, preview: false });
  mocks.submit.mockReset().mockResolvedValue({ answers: { q1: "Campus" }, revision: 2 });
});
describe("booking questionnaire access", () => {
  it("rejects cross-site requests before resolving a token", async () => {
    expect((await post(undefined, { "sec-fetch-site": "cross-site" })).status).toBe(404);
    expect(mocks.resolve).not.toHaveBeenCalled();
  });
  it("never accepts client answers from a photographer preview", async () => {
    expect((await post(undefined, { cookie: "admin_session=unit-bundle-admin" })).status).toBe(403);
    expect(mocks.submit).not.toHaveBeenCalled();
  });
  it.each(["denied", "expired"])("refuses %s booking links", async (access) => {
    mocks.resolve.mockResolvedValue({ access });
    expect((await post()).status).toBe(access === "expired" ? 410 : 404);
    expect(mocks.submit).not.toHaveBeenCalled();
  });
  it.each([{ status: "draft" }, { status: "void" }, { is_practice: true }])("refuses an inactive invoice: %j", async (override) => {
    mocks.resolve.mockResolvedValue({ access: "granted", record: { invoice: { ...invoice, ...override } } });
    expect((await post()).status).toBe(404); expect(mocks.submit).not.toHaveBeenCalled();
  });
  it("gets invoice authority from the verified link and returns uncached saved answers", async () => {
    const result = await post(); expect(result.status).toBe(200);
    expect(mocks.resolve).toHaveBeenCalledWith({}, "example", false);
    expect(mocks.submit).toHaveBeenCalledWith({}, invoice.id, 3, 1, { q1: "Campus" });
    expect(result.headers.get("Cache-Control")).toContain("no-store");
  });
  it("rejects a forged invoice selector in the submitted body", async () => {
    expect((await post({ expected_revision: 1, answers: {}, invoice_id: invoice.id })).status).toBe(400);
    expect(mocks.submit).not.toHaveBeenCalled();
  });
});
