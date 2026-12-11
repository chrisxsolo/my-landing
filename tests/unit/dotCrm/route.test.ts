import { createHash } from "node:crypto";
import { NextRequest } from "next/server";
import { afterEach, expect, it, vi } from "vitest";
import { POST } from "@/app/api/crm/dot/route";
const mocks = vi.hoisted(() => ({ db: vi.fn() }));
vi.mock("@/lib/supabaseServer", () => ({ createSupabaseServerClient: mocks.db }));
const token = "a".repeat(64);
const request = (body: string, authorized = true) => new NextRequest("https://www.soloxsnaps.com/api/crm/dot", { method: "POST", body,
  headers: authorized ? { authorization: `Bearer ${token}` } : {} });
afterEach(() => { vi.unstubAllEnvs(); vi.clearAllMocks(); });
it("rejects unauthenticated requests before reading CRM data", async () => {
  const response = await POST(request('{"action":"booking","inquiry_id":42}', false));
  expect(response.status).toBe(401); expect(mocks.db).not.toHaveBeenCalled();
});
it("reports restricted capabilities without opening a database client", async () => {
  vi.stubEnv("DOT_CRM_TOKEN_SHA256", createHash("sha256").update(token).digest("hex"));
  const response = await POST(request('{"action":"status"}'));
  expect(response.headers.get("cache-control")).toBe("no-store");
  expect(await response.json()).toMatchObject({ connected: true, can_send: false, can_sign: false, can_delete: false });
  expect(mocks.db).not.toHaveBeenCalled();
});
it("rejects malformed, oversized and unsupported operations", async () => {
  vi.stubEnv("DOT_CRM_TOKEN_SHA256", createHash("sha256").update(token).digest("hex"));
  expect((await POST(request("{"))).status).toBe(400);
  expect((await POST(request("x".repeat(40_001)))).status).toBe(413);
  expect((await POST(request('{"action":"send"}'))).status).toBe(400);
  expect(mocks.db).not.toHaveBeenCalled();
});
