// Exercise every exported method, including handlers behind route wrappers.
// Imports and requests run locally. Network and provider calls are forbidden.
import { afterAll, beforeAll, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { readdirSync } from "node:fs";
import path from "node:path";

const root = path.resolve("app/api/admin");
const routes = readdirSync(root, { recursive: true, encoding: "utf8" })
  .filter(name => name.endsWith("/route.ts") || name === "route.ts");
const outbound = vi.fn(() => { throw Error("Unexpected network request"); });
beforeAll(() => {
  vi.stubEnv("ADMIN_SESSION_SECRET", "synthetic");
  vi.stubEnv("CRON_SECRET", "synthetic");
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "http://127.0.0.1:1");
  vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "fixture");
  vi.stubGlobal("fetch", outbound);
});
afterAll(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); });

it.each(routes)("requires credentials before business operations in %s", async name => {
  const handlers = await import(path.join(root, name));
  const methods = Object.keys(handlers).filter(key => /^(POST|GET|PUT|PATCH|DELETE|HEAD)$/.test(key));
  expect(methods.length).toBeGreaterThan(0);
  for (const method of methods) {
    if (name === "login/route.ts" && method !== "GET") continue;
    const req = new NextRequest("https://studio.test/api/admin/" + name.replace("/route.ts", ""), { method });
    const response = await handlers[method](req, { params: Promise.resolve({}) });
    expect(response.status, method).toBe(401);
    expect(outbound).not.toHaveBeenCalled();
  }
});
