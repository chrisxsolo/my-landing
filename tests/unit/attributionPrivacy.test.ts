import { NextRequest } from "next/server";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { POST } from "@/app/api/track-visitor/route";
import { captureVisitor, trackEvent } from "@/lib/analytics/visitor";

const received: unknown[] = [];

beforeEach(() => {
  received.length = 0;
  vi.stubEnv("VERCEL_ENV", "production");
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "http://127.0.0.1:12345");
  vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "test-only");
  vi.stubGlobal("fetch", async (_url: string, init: RequestInit) => {
    received.push(JSON.parse(String(init.body)));
    return new Response(null, { status: 204 });
  });
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

function capture(landingPage: string) {
  return POST(new NextRequest("http://localhost/api/track-visitor", {
    method: "POST", headers: { "user-agent": "Mozilla/5.0" },
    body: JSON.stringify({
      id: "visitor", landingPage, referrer: "https://example.invalid/search?query=private",
      utmSource: "instagram", utmCampaign: "Winter 26-27", utmMedium: "private@example.invalid",
      utmContent: "tel:5555555555",
    }),
  }));
}

it("rejects private landings without creating sessions or revealing filtering", async () => {
  expect((await capture("/contract/private")).status).toBe(202);
  expect(received).toEqual([]);
});

it("retains public campaign information without storing email, telephone, URLs or fragments", async () => {
  expect((await capture("/portfolio/grads?private=1")).status).toBe(202);
  expect(received[0]).toMatchObject({
    landing_page: "/portfolio/grads", first_referrer: "example.invalid",
    utm_source: "instagram", utm_campaign: "Winter 26-27", utm_medium: null, utm_content: null,
  });
  expect(JSON.stringify(received)).not.toContain("private");
});

it("discards private paths and strips contact information before a browser beacon leaves", async () => {
  const bodies: Blob[] = [];
  const location = { pathname: "/gallery/private", search: "?utm_source=ig&utm_campaign=private@example.invalid" };
  vi.stubGlobal("navigator", { sendBeacon: (_url: string, body: Blob) => bodies.push(body) });
  vi.stubGlobal("window", { location });
  vi.stubGlobal("document", { cookie: "sx_vid=visitor", referrer: "https://ref.example.invalid/private?q=secret" });
  captureVisitor();
  trackEvent({ event: "page_view" });
  expect(bodies).toHaveLength(0);
  location.pathname = "/portfolio";
  captureVisitor();
  trackEvent({ event: "page_view" });
  const payloads = await Promise.all(bodies.map((body) => body.text()));
  expect(payloads).toHaveLength(2);
  expect(payloads.join("")).not.toMatch(/private|secret/);
  expect(JSON.parse(payloads[0])).toMatchObject({ utmSource: "ig", referrer: "https://ref.example.invalid" });
});
