// Who can reach what. Every admin invoice route refuses a request without
// the admin session before it touches anything; the public routes answer a
// bad link exactly as they answer a missing invoice, and tell it nothing.

import { beforeAll, describe, expect, it } from "vitest";
import { NextRequest } from "next/server";
import { isPrivateClientPath } from "@/app/SiteAnalytics";
import * as settingsRoute from "@/app/api/admin/invoice-settings/route";
import * as detailRoute from "@/app/api/admin/invoices/[id]/route";
import * as duplicateRoute from "@/app/api/admin/invoices/[id]/duplicate/route";
import * as emailRoute from "@/app/api/admin/invoices/[id]/email/route";
import * as reportsRoute from "@/app/api/admin/invoices/[id]/payment-reports/route";
import * as paymentsRoute from "@/app/api/admin/invoices/[id]/payments/route";
import * as adminPdfRoute from "@/app/api/admin/invoices/[id]/pdf/route";
import * as statusRoute from "@/app/api/admin/invoices/[id]/status/route";
import * as bookingsRoute from "@/app/api/admin/invoices/bookings/route";
import * as exportRoute from "@/app/api/admin/invoices/export/route";
import * as listRoute from "@/app/api/admin/invoices/route";
import * as clientPdfRoute from "@/app/api/invoice/[token]/pdf/route";
import * as viewedRoute from "@/app/api/invoice/[token]/viewed/route";
import { mintDocumentToken } from "@/lib/invoices/accessToken";

const ID = "11111111-1111-4111-8111-111111111111";
const SECRET = "unit-test-admin-session";

beforeAll(() => {
  process.env.ADMIN_SESSION_SECRET = SECRET;
  process.env.CLIENT_LINK_SECRET = "unit-test-secret";
  // A project that does not exist: anything that got as far as the database would fail loudly.
  process.env.NEXT_PUBLIC_SUPABASE_URL = "http://127.0.0.1:9";
  process.env.SUPABASE_SERVICE_ROLE_KEY = "unit-test-service-key";
});

type Handler = (req: NextRequest, context: { params: Promise<{ id: string }> }) => Promise<Response>;
const request = (method: string, cookie?: string, ip = "203.0.113.7") => new NextRequest("http://localhost/api/x", {
  method, body: method === "GET" || method === "DELETE" ? undefined : JSON.stringify({}),
  headers: { "x-forwarded-for": ip, ...(cookie ? { cookie: `admin_session=${cookie}` } : {}) },
});
const context = { params: Promise.resolve({ id: ID }) };

const ADMIN_ROUTES: [string, string, Handler][] = [
  ["list", "GET", listRoute.GET as unknown as Handler], ["create", "POST", listRoute.POST as unknown as Handler],
  ["bookings", "GET", bookingsRoute.GET as unknown as Handler], ["export", "GET", exportRoute.GET as unknown as Handler],
  ["detail", "GET", detailRoute.GET], ["save", "PUT", detailRoute.PUT], ["recalculate", "POST", detailRoute.POST], ["delete", "DELETE", detailRoute.DELETE], ["duplicate", "POST", duplicateRoute.POST],
  ["status", "POST", statusRoute.POST], ["payments", "POST", paymentsRoute.POST], ["payment reports", "POST", reportsRoute.POST], ["email", "POST", emailRoute.POST], ["pdf", "GET", adminPdfRoute.GET],
  ["settings read", "GET", settingsRoute.GET as unknown as Handler], ["settings write", "PUT", settingsRoute.PUT as unknown as Handler],
];

describe("admin invoice routes", () => {
  it.each(ADMIN_ROUTES)("%s refuses a request with no admin session", async (_name, method, handler) => {
    const response = await handler(request(method), context);
    expect(response.status).toBe(401);
    expect(await response.json()).toEqual({ error: "Unauthorized" });
  });

  it.each(ADMIN_ROUTES)("%s refuses a wrong admin session", async (_name, method, handler) => {
    expect((await handler(request(method, "not-the-secret"), context)).status).toBe(401);
  });

  it("rejects a malformed body before reaching the database", async () => {
    const response = await paymentsRoute.POST(request("POST", SECRET), context);
    expect(response.status).toBe(400);
    expect(await response.json()).toMatchObject({ code: "invoice_invalid_request" });
  });

  it("rejects a malformed payment-report action before reaching the database", async () => {
    const response = await reportsRoute.POST(request("POST", SECRET), context);
    expect(response.status).toBe(400);
    expect(await response.json()).toMatchObject({ code: "invoice_invalid_request" });
  });

  it("offers no way to read or change a payment report except the one admin POST", () => {
    expect(Object.keys(reportsRoute).filter((name) => /^(GET|PUT|PATCH|DELETE)$/.test(name))).toEqual([]);
  });

  it("treats an id that is not an invoice id as not found", async () => {
    const response = await detailRoute.GET(request("GET", SECRET), { params: Promise.resolve({ id: "2001" }) });
    expect(response.status).toBe(404);
  });
});

describe("public invoice routes", () => {
  const tokenContext = (token: string) => ({ params: Promise.resolve({ token }) });

  it("answer a malformed link with a bare 404 and no cacheable, indexable body", async () => {
    for (const token of ["2001", ID, "a".repeat(44).replace(/a$/, "!"), "..%2F..%2Fadmin"]) {
      const response = await clientPdfRoute.GET(request("GET", undefined, "203.0.113.8"), tokenContext(token));
      expect(response.status, token).toBe(404);
      expect(await response.text()).toBe("");
      expect(response.headers.get("cache-control")).toBe("private, no-store");
      expect(response.headers.get("x-robots-tag")).toContain("noindex");
      expect(response.headers.get("referrer-policy")).toBe("no-referrer");
    }
  });

  it("never confirm or deny a link from the view route", async () => {
    const bad = await viewedRoute.POST(request("POST", undefined, "203.0.113.9"), tokenContext("not-a-token"));
    const wellFormed = await viewedRoute.POST(request("POST", undefined, "203.0.113.9"), tokenContext(mintDocumentToken("invoice", ID, 1)));
    expect([bad.status, wellFormed.status]).toEqual([204, 204]);
  });

  it("does not count the photographer's own visit", async () => {
    // With the admin cookie the route answers before it would look anything up.
    const response = await viewedRoute.POST(request("POST", SECRET, "203.0.113.10"), tokenContext(mintDocumentToken("invoice", ID, 1)));
    expect(response.status).toBe(204);
  });

  it("slows down an address that keeps trying links", async () => {
    const statuses: number[] = [];
    for (let attempt = 0; attempt < 45; attempt += 1) {
      statuses.push((await clientPdfRoute.GET(request("GET", undefined, "203.0.113.99"), tokenContext("nope"))).status);
    }
    expect(statuses.slice(0, 40).every((status) => status === 404)).toBe(true);
    expect(statuses.slice(40).every((status) => status === 429)).toBe(true);
  });
});

describe("analytics", () => {
  it("never reports a private client link", () => {
    expect(isPrivateClientPath("https://www.soloxsnaps.com/invoice/abcDEF123")).toBe(true);
    expect(isPrivateClientPath("/contract/abc")).toBe(true);
    expect(isPrivateClientPath("/booking/abc?x=1")).toBe(true);
    expect(isPrivateClientPath("https://www.soloxsnaps.com/grads")).toBe(false);
    expect(isPrivateClientPath("https://www.soloxsnaps.com/")).toBe(false);
    expect(isPrivateClientPath("http://[broken")).toBe(true);
  });
});
