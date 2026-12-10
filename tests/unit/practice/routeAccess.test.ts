// The practice route is an admin route like any other: no session, no answer,
// and a body it does not understand is refused before anything is read.

import { beforeAll, describe, expect, it } from "vitest";
import { NextRequest } from "next/server";
import * as practiceRoute from "@/app/api/admin/practice/route";

const SECRET = "unit-test-admin-secret";

beforeAll(() => {
  process.env.ADMIN_SESSION_SECRET = SECRET;
  // A project that does not exist: anything that got as far as the database would fail loudly.
  process.env.NEXT_PUBLIC_SUPABASE_URL = "http://127.0.0.1:9";
  process.env.SUPABASE_SERVICE_ROLE_KEY = "unit-test-service-key";
});

const request = (method: "GET" | "POST", body?: unknown, cookie?: string) => new NextRequest("http://localhost/api/admin/practice", {
  method, body: method === "GET" ? undefined : JSON.stringify(body ?? {}),
  headers: { "x-forwarded-for": "203.0.113.7", ...(cookie ? { cookie: `admin_session=${cookie}` } : {}) },
});

describe("the practice route", () => {
  it.each(["GET", "POST"] as const)("%s refuses a request with no admin session, or a wrong one", async (method) => {
    const handler = method === "GET" ? practiceRoute.GET : practiceRoute.POST;
    expect((await handler(request(method, { action: "reset" }))).status).toBe(401);
    expect((await handler(request(method, { action: "reset" }, "not-the-secret"))).status).toBe(401);
  });

  it.each([
    {}, { action: "start" }, { action: "start", kind: "receipt" }, { action: "send" },
  ])("refuses %j before reaching the database", async (body) => {
    const response = await practiceRoute.POST(request("POST", body, SECRET));
    expect(response.status).toBe(400);
    expect(await response.json()).toMatchObject({ code: "invoice_invalid_request" });
  });

  it("never takes a recipient from the request", async () => {
    // Extra keys are dropped by the schema; the address is resolved on the server from the connected Gmail account.
    const response = await practiceRoute.POST(request("POST", { action: "start", kind: "invoice", client_email: "someone-else@example.com", inbox: "someone-else@example.com" }, SECRET));
    const answer = await response.json() as { id?: string };
    expect(response.status).not.toBe(201);
    expect(answer.id).toBeUndefined();
  });
});
