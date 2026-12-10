import { expect, it, vi, afterEach } from "vitest";
import { buildContentSecurityPolicy, default as nextConfig, PRIVATE_DOCUMENT_HEADERS } from "@/next.config";
afterEach(() => vi.unstubAllEnvs());
it("allows the configured private R2 origin for direct uploads", () => {
  vi.stubEnv("GALLERY_STORAGE_DRIVER", "r2");
  vi.stubEnv("GALLERY_R2_ENDPOINT", "https://account.r2.cloudflarestorage.com");
  const csp = buildContentSecurityPolicy();
  expect(csp.split("; ").find(s => s.startsWith("connect-src"))).toContain("https://account.r2.cloudflarestorage.com");
});
it("permits loopback storage only in development and does not upgrade it to HTTPS", () => {
  vi.stubEnv("GALLERY_STORAGE_DRIVER", "local"); vi.stubEnv("GALLERY_LOCAL_URL", "http://127.0.0.1:7331");
  expect(buildContentSecurityPolicy({ dev: true })).toContain("http://127.0.0.1:7331");
  expect(buildContentSecurityPolicy({ dev: true })).not.toContain("upgrade-insecure-requests");
  expect(buildContentSecurityPolicy()).not.toContain("http://127.0.0.1:7331");
});
it("applies private response headers to gallery pages and API responses", async () => {
  const headers = await nextConfig.headers!();
  expect(headers).toContainEqual({ source: "/gallery/:path*", headers: PRIVATE_DOCUMENT_HEADERS });
  expect(headers).toContainEqual({ source: "/api/galleries/:path*", headers: PRIVATE_DOCUMENT_HEADERS });
});
