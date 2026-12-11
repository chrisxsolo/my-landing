import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Gallery } from "@/lib/galleries/types";
import { sharePassword } from "@/lib/galleries/shareEmailStore";
import { sealPassword } from "@/lib/galleries/sharePassword";
const gallery = {
  id: "gallery",
  privacy: "password",
  password_hash: "current-hash",
} as Gallery;
beforeEach(() => vi.stubEnv("ADMIN_SESSION_SECRET", "test-key"));
afterEach(() => vi.unstubAllEnvs());
function database(source: string) {
  const calls: string[] = [];
  const matches: unknown[] = [];
  const db = {
    from: (table: string) => {
      calls.push(table);
      const q = {
        select: () => q,
        eq: (...args: unknown[]) => {
          matches.push(args);
          return q;
        },
        order: () => q,
        limit: () => q,
        maybeSingle: async () => ({
          data:
            table === source
              ? { password_ciphertext: sealPassword(gallery.id, "Same234567") }
              : null,
          error: null,
        }),
      };
      return q;
    },
  } as unknown as SupabaseClient;
  return { db, calls, matches };
}
it.each(["gallery_share_secrets", "gallery_email_shares"])(
  "reuses the active password from %s for email",
  async (source) => {
    const { db, matches } = database(source);
    expect(await sharePassword(db, gallery)).toEqual({
      password: "Same234567",
      hash: "current-hash",
      replaces: false,
    });
    expect(matches).toContainEqual(["password_hash", "current-hash"]);
  },
);
it("generates a replacement only when no stored password matches", async () => {
  const { db } = database("none");
  const result = await sharePassword(db, gallery);
  expect(result.password).toHaveLength(10);
  expect(result.replaces).toBe(true);
  expect(result.hash).not.toBe(gallery.password_hash);
});
