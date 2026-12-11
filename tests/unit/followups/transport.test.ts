import { expect, it, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import { followupTransport } from "@/lib/followups/transport";
it.each([new Response("{}", { status: 200 }), new Response("oops", { status: 200 }), new Response("retry", { status: 500 }), new Response("timeout", { status: 408 })])("holds ambiguous Gmail responses", async response => {
  const context = followupTransport({ db: {} as SupabaseClient, today: "2026-12-10", origin: "https://example.com", gmail: { tokens: vi.fn(), fetch: vi.fn().mockResolvedValue(response) } });
  await expect(context.gmail!.fetch("https://example.com")).rejects.toThrow();
});
it("preserves a confirmed Gmail message response", async () => {
  const context = followupTransport({ db: {} as SupabaseClient, today: "2026-12-10", origin: "https://example.com", gmail: { tokens: vi.fn(), fetch: vi.fn().mockResolvedValue(new Response('{"id":"message"}')) } });
  expect(await (await context.gmail!.fetch("https://example.com")).json()).toEqual({ id: "message" });
});
