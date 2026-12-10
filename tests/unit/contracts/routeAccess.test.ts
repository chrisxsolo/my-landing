// Who can reach a contract. Every admin route refuses a request without the
// admin session before it touches anything; the public routes tell a bad
// link nothing, slow down an address that keeps trying, and never let the
// signed-in photographer act as the client.

import { beforeAll, describe, expect, it } from "vitest";
import { NextRequest } from "next/server";
import * as settingsRoute from "@/app/api/admin/contract-settings/route";
import * as templateRoute from "@/app/api/admin/contract-templates/[id]/route";
import * as templatesRoute from "@/app/api/admin/contract-templates/route";
import * as emailRoute from "@/app/api/admin/contracts/[id]/email/route";
import * as adminPdfRoute from "@/app/api/admin/contracts/[id]/pdf/route";
import * as detailRoute from "@/app/api/admin/contracts/[id]/route";
import * as countersignRoute from "@/app/api/admin/contracts/[id]/sign/route";
import * as statusRoute from "@/app/api/admin/contracts/[id]/status/route";
import * as bookingsRoute from "@/app/api/admin/contracts/bookings/route";
import * as listRoute from "@/app/api/admin/contracts/route";
import * as declineRoute from "@/app/api/contract/[token]/decline/route";
import * as clientPdfRoute from "@/app/api/contract/[token]/pdf/route";
import * as signRoute from "@/app/api/contract/[token]/sign/route";
import * as verifyRoute from "@/app/api/contract/[token]/verify/route";
import * as viewedRoute from "@/app/api/contract/[token]/viewed/route";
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
type TokenHandler = (req: NextRequest, context: { params: Promise<{ token: string }> }) => Promise<Response>;
const request = (method: string, cookie?: string, ip = "198.51.100.7", body: unknown = {}) => new NextRequest("http://localhost/api/x", {
  method, body: method === "GET" || method === "DELETE" ? undefined : JSON.stringify(body),
  headers: { "x-forwarded-for": ip, ...(cookie ? { cookie: `admin_session=${cookie}` } : {}) },
});
const context = { params: Promise.resolve({ id: ID }) };
const tokenContext = (token: string) => ({ params: Promise.resolve({ token }) });
const as = (handler: unknown) => handler as Handler;

const ADMIN_ROUTES: [string, string, Handler][] = [
  ["list", "GET", as(listRoute.GET)], ["create", "POST", as(listRoute.POST)], ["bookings", "GET", as(bookingsRoute.GET)],
  ["detail", "GET", detailRoute.GET], ["save", "PUT", detailRoute.PUT], ["refresh", "POST", detailRoute.POST], ["delete", "DELETE", detailRoute.DELETE],
  ["status", "POST", statusRoute.POST], ["countersign", "POST", countersignRoute.POST], ["email", "POST", emailRoute.POST], ["pdf", "GET", adminPdfRoute.GET],
  ["templates", "GET", as(templatesRoute.GET)], ["new template", "POST", as(templatesRoute.POST)],
  ["template", "GET", templateRoute.GET], ["save template", "PUT", templateRoute.PUT], ["template action", "POST", templateRoute.POST],
  ["settings read", "GET", as(settingsRoute.GET)], ["settings write", "PUT", as(settingsRoute.PUT)],
];

describe("admin contract routes", () => {
  it.each(ADMIN_ROUTES)("%s refuses a request with no admin session", async (_name, method, handler) => {
    const response = await handler(request(method), context);
    expect(response.status).toBe(401);
    expect(await response.json()).toEqual({ error: "Unauthorized" });
  });

  it.each(ADMIN_ROUTES)("%s refuses a wrong admin session", async (_name, method, handler) => {
    expect((await handler(request(method, "not-the-secret"), context)).status).toBe(401);
  });

  it("rejects a malformed signature before reaching the database", async () => {
    const response = await countersignRoute.POST(request("POST", SECRET), context);
    expect(response.status).toBe(400);
  });

  it("treats an id that is not a contract id as not found", async () => {
    const response = await detailRoute.GET(request("GET", SECRET), { params: Promise.resolve({ id: "3001" }) });
    expect(response.status).toBe(404);
  });
});

describe("public contract routes", () => {
  // The last is a genuine invoice link with its signature cut short.
  const badTokens = () => ["3001", ID, "a".repeat(43) + "!", "..%2F..%2Fadmin", mintDocumentToken("invoice", ID, 1).slice(0, -2)];
  const ROUTES: [string, string, TokenHandler][] = [
    ["pdf", "GET", clientPdfRoute.GET], ["verify", "POST", verifyRoute.POST], ["sign", "POST", signRoute.POST], ["decline", "POST", declineRoute.POST],
  ];

  it.each(ROUTES)("%s answers a malformed link with a 404 that says nothing and cannot be cached or indexed", async (name, method, handler) => {
    for (const [index, token] of badTokens().entries()) {
      const response = await handler(request(method, undefined, `198.51.100.${20 + index}`), tokenContext(token));
      expect(response.status, `${name} ${token}`).toBe(404);
      expect(await response.json()).toEqual({ error: "Not found." });
      expect(response.headers.get("cache-control")).toBe("private, no-store");
      expect(response.headers.get("x-robots-tag")).toContain("noindex");
      expect(response.headers.get("referrer-policy")).toBe("no-referrer");
    }
  });

  it("never confirm or deny a link from the view route", async () => {
    const bad = await viewedRoute.POST(request("POST", undefined, "198.51.100.40"), tokenContext("not-a-token"));
    const wellFormed = await viewedRoute.POST(request("POST", undefined, "198.51.100.40"), tokenContext(mintDocumentToken("contract", ID, 1)));
    const photographer = await viewedRoute.POST(request("POST", SECRET, "198.51.100.41"), tokenContext(mintDocumentToken("contract", ID, 1)));
    expect([bad.status, wellFormed.status, photographer.status]).toEqual([204, 204, 204]);
  });

  it("answer a failure without saying what failed", async () => {
    // A well-formed link whose contract cannot be looked up: the database here does not exist.
    const response = await clientPdfRoute.GET(request("GET", undefined, "198.51.100.42"), tokenContext(mintDocumentToken("contract", ID, 1)));
    expect(response.status).toBeGreaterThanOrEqual(404);
    const text = await response.text();
    expect(text).not.toMatch(/127\.0\.0\.1|supabase|fetch|ECONN/i);
  });

  it("slow down an address that keeps trying links", async () => {
    const statuses: number[] = [];
    for (let attempt = 0; attempt < 45; attempt += 1) statuses.push((await clientPdfRoute.GET(request("GET", undefined, "198.51.100.99"), tokenContext("nope"))).status);
    expect(statuses.slice(0, 40).every((status) => status === 404)).toBe(true);
    expect(statuses.slice(40).every((status) => status === 429)).toBe(true);
  });

  it("limit the steps that send a code or sign far more tightly than reading", async () => {
    const statuses: number[] = [];
    for (let attempt = 0; attempt < 13; attempt += 1) statuses.push((await signRoute.POST(request("POST", undefined, "198.51.100.98"), tokenContext("nope"))).status);
    expect(statuses.slice(0, 10).every((status) => status === 404)).toBe(true);
    expect(statuses.slice(10).every((status) => status === 429)).toBe(true);
  });
});
