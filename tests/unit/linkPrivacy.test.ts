import { expect, it, vi } from "vitest";
import { POST as view } from "@/app/api/links/view/route";
import { POST as click } from "@/app/api/links/click/route";

const insert = vi.fn().mockResolvedValue({ error: null });
vi.mock("@/lib/supabaseServer", () => ({
  createSupabaseServerClient: () => ({ from: () => ({ insert }) }),
}));
const event = { userId: "user_1700000000000_abcdef123", referrer: "instagram", device: "mobile" };
const request = (body: object) => new Request("https://studio.test", { method: "POST", body: JSON.stringify(body) });

it("drops free text, private links and invalid identifiers before collecting link events", async () => {
  await view(request({ ...event, userId: "a@example.invalid" }));
  await view(request({ ...event, referrer: "https://studio.test/gallery/private" }));
  await click(request({ ...event, linkId: {} }));
  expect(insert).not.toHaveBeenCalled();
});
it("records only the approved fields for real link event shapes", async () => {
  expect((await click(request({ ...event, linkId: 42 }))).status).toBe(204);
  expect(insert).toHaveBeenCalledWith({ user_id:event.userId, referrer:event.referrer, device:event.device, link_id:42 });
});

import { referrerCategory, trackLink } from "@/app/links/analytics";
it("does not confuse a private path or query with the referring host", () => {
  expect(referrerCategory("https://l.instagram.com/")).toBe("instagram");
  expect(referrerCategory("https://example.test/?from=instagram.com")).toBe("other");
});
it("drops the event without throwing when storage is blocked", () => {
  vi.stubGlobal("localStorage", { getItem: () => { throw new Error("blocked"); } });
  try { expect(() => trackLink(1)).not.toThrow(); } finally { vi.unstubAllGlobals(); }
});
