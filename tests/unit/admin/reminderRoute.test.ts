import { beforeEach, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { POST } from "@/app/api/admin/document-reminders/route";
const mocks = vi.hoisted(() => ({ preview: vi.fn(), send: vi.fn(), db: vi.fn() }));
vi.mock("@/lib/supabaseServer", () => ({ createSupabaseServerClient: mocks.db }));
vi.mock("@/lib/admin/reminderService", () => ({ loadReminder: mocks.preview, sendReviewedReminder: mocks.send }));
vi.mock("@/lib/locations/registry", () => ({ loadKnownPlaces: async () => [] }));
beforeEach(() => { vi.resetAllMocks(); process.env.ADMIN_SESSION_SECRET = "route-test-secret"; });
const request = (body: unknown, authenticated = false) => new NextRequest("https://example.com/api/admin/document-reminders", {
  method: "POST", headers: { "Content-Type": "application/json", ...(authenticated ? { Cookie: "admin_session=route-test-secret" } : {}) }, body: JSON.stringify(body),
});
it("denies unauthenticated preview and sends before loading any record or Gmail", async () => {
  for (const action of ["preview", "send"]) expect((await POST(request({ action, type: "invoices" }))).status).toBe(401);
  expect(mocks.db).not.toHaveBeenCalled(); expect(mocks.preview).not.toHaveBeenCalled(); expect(mocks.send).not.toHaveBeenCalled();
});
it("rejects malformed send and empty previews before accessing records", async () => {
  expect((await POST(request({ action: "send", type: "invoices", id: "bad" }, true))).status).toBe(400);
  expect((await POST(request({ action: "preview", type: "invoices", ids: [] }, true))).status).toBe(400);
  expect(mocks.preview).not.toHaveBeenCalled(); expect(mocks.send).not.toHaveBeenCalled();
});
it("returns a private preview only and deduplicates repeated records", async () => {
  const id = "11111111-1111-4111-8111-111111111111";
  mocks.preview.mockResolvedValue({ preview: { id, to: "one@example.com" } });
  const result = await POST(request({ action: "preview", type: "invoices", ids: [id, id] }, true));
  expect(result.status).toBe(200); expect(result.headers.get("cache-control")).toBe("private, no-store");
  expect(mocks.preview).toHaveBeenCalledTimes(1); expect(mocks.send).not.toHaveBeenCalled();
});
