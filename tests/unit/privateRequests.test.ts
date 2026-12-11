import { afterEach, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { POST, DELETE } from "@/app/api/admin/login/route";
import { requireAdmin } from "@/lib/requireAdmin";
import { isPrivateClientPath } from "@/app/SiteAnalytics";
import config from "@/next.config";
import robots from "@/app/robots";

afterEach(() => vi.unstubAllEnvs());

function mutation(origin?: string, body = "{}", method = "POST") {
  vi.stubEnv("ADMIN_PASSWORD", "fixture");
  vi.stubEnv("ADMIN_SESSION_SECRET", "synthetic");
  return new NextRequest("https://studio.test/api/admin/login", {
    method, body, headers: { cookie: "admin_session=synthetic", ...(origin ? { origin } : {}) },
  });
}

it.each(["https://other.test", "null", "http://studio.test"])("denies unrelated browser writes from %s", async origin => {
  expect(requireAdmin(mutation(origin))?.status).toBe(403);
  expect((await POST(mutation(origin, '{"password":"fixture"}'))).status).toBe(403);
  expect((await DELETE(mutation(origin, "{}", "DELETE"))).status).toBe(403);
});

it("preserves same-origin mutations and non-browser integrations with valid cookies", () => {
  expect(requireAdmin(mutation("https://studio.test"))).toBeNull();
  expect(requireAdmin(mutation())).toBeNull();
});

it("rejects malformed login payloads without an internal error", async () => {
  expect((await POST(mutation(undefined, "null"))).status).toBe(400);
});

it.each(["/admin?invoice=42", "/login?next=/dashboard", "/dashboard/sessions/id", "/auth/callback?code=x",
  "/api/booking/token", "/design-draft", "/%67allery/x", "/booking/token", "/blog?preview=1"])(
  "omits private navigation from analytics %s", path => expect(isPrivateClientPath(path)).toBe(true),
);

it("keeps public booking guides measurable", () => expect(isPrivateClientPath("/booking-process")).toBe(false));

it.each(["booking", "api/booking", "api/client-sessions", "dashboard", "api/admin", "auth", "login", "design-draft"])(
  "protects private response family %s", async family => {
    const headers = (await config.headers!()).filter(rule => rule.source === "/" + family + "/:path*").flatMap(rule => rule.headers);
    expect(headers).toEqual(expect.arrayContaining([
      { key: "Referrer-Policy", value: "no-referrer" },
      { key: "Cache-Control", value: expect.stringContaining("no-store") },
      { key: "X-Robots-Tag", value: expect.stringContaining("noindex") },
    ]));
  },
);
it("excludes client gallery and booking links from crawling", () => {
  expect(robots().rules).toMatchObject({ disallow: expect.arrayContaining(["/booking/", "/gallery/"]) });
});
