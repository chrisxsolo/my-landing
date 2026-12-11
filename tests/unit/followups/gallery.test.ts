import { beforeEach, expect, it, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import { galleryFollowup, sendGalleryFollowup } from "@/lib/followups/gallery";
const mocks = vi.hoisted(() => ({ gallery: vi.fn(), send: vi.fn(), tokens: vi.fn(), business: vi.fn() }));
vi.mock("@/lib/galleries/store", () => ({ requireGallery: mocks.gallery }));
vi.mock("@/lib/invoices/emailSend", () => ({ deliverThroughGmail: mocks.send, gmailTokensFor: mocks.tokens }));
vi.mock("@/lib/galleries/deliveryMessage", () => ({ deliveryBusiness: mocks.business }));
const gallery = { id: "g", access_version: 1, slug: "synthetic", title: "Synthetic gallery", created_at: "2026-12-02T00:00:00Z", updated_at: "2026-12-02T00:00:00Z", status: "published", is_practice: false, client_email: "client@example.com", expires_at: "2099-12-31T00:00:00Z", downloads_enabled: true, proofing: { enabled: false } };
let rows: Record<string, unknown[]>;
let queryError: { message: string } | null;
const eq = vi.fn();
function dbMock() {
  return { from: (table: string) => {
    const query = { select: () => query, eq: (...args: unknown[]) => { eq(...args); return query; }, in: () => query, limit: async () => ({ data: rows[table] ?? [], error: queryError }) };
    return query;
  } } as unknown as SupabaseClient;
}
const context = () => ({ db: dbMock(), today: "2026-12-10", origin: "https://example.com" });
beforeEach(() => {
  vi.resetAllMocks(); queryError = null;
  rows = { gallery_email_shares: [{ id: "share" }] };
  mocks.gallery.mockResolvedValue(gallery);
  mocks.business.mockResolvedValue({ name: "Synthetic Studio", email: "studio@example.com" });
  mocks.tokens.mockResolvedValue({ email: "studio@example.com" });
  mocks.send.mockResolvedValue("synthetic-message-id");
});
it.each([true, undefined, null])("strictly excludes non-real gallery flag %s", async is_practice => {
  mocks.gallery.mockResolvedValue({ ...gallery, is_practice });
  expect((await galleryFollowup(context(), "g")).problems.join(" ")).toMatch(/Practice/);
});
it("requires a sent invitation matching the current access version", async () => {
  rows.gallery_email_shares = [];
  expect((await galleryFollowup(context(), "g")).problems.join(" ")).toMatch(/invitation/);
  expect(eq).toHaveBeenCalledWith("access_version", gallery.access_version);
});
it("stops delivery reminders on client download actions and excludes admin preview activity", async () => {
  rows.gallery_activity = [{ id: "download" }];
  expect((await galleryFollowup(context(), "g")).problems.join(" ")).toMatch(/download/);
  expect(eq).toHaveBeenCalledWith("details->>admin", "false");
});
it("proofing reminders stop on submitted selections", async () => {
  mocks.gallery.mockResolvedValue({ ...gallery, proofing: { enabled: true } });
  rows.gallery_favorite_lists = [{ id: "selection" }];
  expect((await galleryFollowup(context(), "g")).problems.join(" ")).toMatch(/Selections/);
});
it("database failure fails closed", async () => {
  queryError = { message: "Database unavailable" };
  await expect(galleryFollowup(context(), "g")).rejects.toThrow("Database unavailable");
});
it("rechecks the gallery after preparing mail, before Gmail transport", async () => {
  mocks.gallery.mockResolvedValueOnce(gallery).mockResolvedValue({ ...gallery, status: "archived" });
  await expect(sendGalleryFollowup(context(), "g", async () => {})).rejects.toThrow(/not available/);
  expect(mocks.send).not.toHaveBeenCalled();
});
it("sends the existing gallery link without creating or rotating a password", async () => {
  await sendGalleryFollowup(context(), "g", async () => {});
  expect(mocks.send).toHaveBeenCalledWith(expect.anything(), expect.anything(), expect.objectContaining({ to: "client@example.com", text: expect.stringContaining("https://example.com/gallery/synthetic") }), "Synthetic Studio");
});
it("rejects a send without transport confirmation", async () => {
  mocks.send.mockResolvedValue(undefined);
  await expect(sendGalleryFollowup(context(), "g", async () => {})).rejects.toThrow(/Gmail did not confirm delivery/);
});
