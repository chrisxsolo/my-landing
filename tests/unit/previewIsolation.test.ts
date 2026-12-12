import { expect, it, vi } from "vitest";

async function loadConfig(settings: Record<string, string | undefined>) {
  vi.resetModules();
  const defaults = { VERCEL_ENV: "preview", NEXT_PUBLIC_SUPABASE_URL: "https://isolated.supabase.co",
    SUPABASE_SERVICE_ROLE_KEY: "synthetic", PREVIEW_ISOLATED: "", RESEND_API_KEY: "", INVOICE_EMAILS_LIVE: "",
    CLIENT_EMAILS_LIVE: "", GALLERY_R2_SECRET_ACCESS_KEY: "" };
  for (const [key, value] of Object.entries({ ...defaults, ...settings })) vi.stubEnv(key, value);
  try { await import("@/next.config"); } finally { vi.unstubAllEnvs(); }
}

it("blocks preview builds with unconfirmed credential isolation", async () => {
  await expect(loadConfig({})).rejects.toThrow(/isolation/);
});
it.each([
  { NEXT_PUBLIC_SUPABASE_URL: "https://dmtslzwglpezympptqls.supabase.co/" },
  { RESEND_API_KEY: "fixture" }, { INVOICE_EMAILS_LIVE: "true" }, { CLIENT_EMAILS_LIVE: "true" },
])("rejects live preview capabilities even with isolation acknowledged", async settings => {
  await expect(loadConfig({ ...settings, PREVIEW_ISOLATED: "true" })).rejects.toThrow(/isolation/);
});
it("permits confirmed isolated previews and preserves production builds", async () => {
  await loadConfig({ PREVIEW_ISOLATED: "true" });
  await loadConfig({ VERCEL_ENV: "production", RESEND_API_KEY: "fixture" });
});
