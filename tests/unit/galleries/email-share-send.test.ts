import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { GalleryEmailShare } from "@/lib/galleries/shareEmailStore";
const mocks = vi.hoisted(() => ({ tokens: vi.fn(), activity: vi.fn() }));
vi.mock("@/lib/gmailTokens", () => ({ getValidTokens: mocks.tokens }));
vi.mock("@/lib/galleries/store", () => ({ activity: mocks.activity }));
import {
  galleryEmailTokens,
  deliverGalleryEmail,
} from "@/lib/galleries/shareEmailSend";
const email = {
  id: "email",
  gallery_id: "gallery",
  recipient: "client@example.com",
} as GalleryEmailShare;
const tokens = {
  access_token: "test-token",
  refresh_token: null,
  expiry_date: 0,
  email: "studio@example.com",
};
const network = vi.fn();
function database() {
  const writes: Record<string, unknown>[] = [];
  const q = {
    update: (fields: Record<string, unknown>) => {
      writes.push(fields);
      return q;
    },
    eq: () => q,
    then: (resolve: (v: unknown) => unknown) =>
      Promise.resolve({ data: null, error: null }).then(resolve),
  };
  return { writes, db: { from: () => q } as unknown as SupabaseClient };
}
beforeEach(() => {
  vi.clearAllMocks();
  vi.stubGlobal("fetch", network);
  mocks.tokens.mockResolvedValue(tokens);
  vi.stubEnv("VERCEL_ENV", "production");
  vi.stubEnv("INVOICE_EMAILS_LIVE", "");
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});
it("sends through Gmail and records the confirmed message id", async () => {
  network.mockResolvedValue(
    new Response(JSON.stringify({ id: "gmail-message" })),
  );
  const { db, writes } = database();
  expect(await deliverGalleryEmail(db, email, "mime", tokens)).toEqual({
    outcome: "sent",
    recipient: email.recipient,
  });
  expect(network.mock.calls[0][0]).toBe(
    "https://gmail.googleapis.com/gmail/v1/users/me/messages/send",
  );
  expect(writes[0]).toMatchObject({
    status: "sent",
    gmail_message_id: "gmail-message",
  });
});
it.each([408, 500, 503])(
  "does not permit automatic retry after ambiguous HTTP %s",
  async (status) => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    network.mockResolvedValue(new Response("uncertain", { status }));
    const { db, writes } = database();
    await expect(
      deliverGalleryEmail(db, email, "mime", tokens),
    ).rejects.toThrow("Check Gmail Sent");
    expect(writes.at(-1)).toEqual({ status: "uncertain" });
  },
);
it("records a definite provider rejection as retryable", async () => {
  network.mockResolvedValue(new Response("rejected", { status: 403 }));
  const { db, writes } = database();
  await expect(deliverGalleryEmail(db, email, "mime", tokens)).rejects.toThrow(
    "Gmail rejected",
  );
  expect(writes.at(-1)).toEqual({ status: "failed" });
});
it("holds a lost response as uncertain", async () => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  network.mockRejectedValue(new Error("timeout"));
  const { db, writes } = database();
  await expect(deliverGalleryEmail(db, email, "mime", tokens)).rejects.toThrow(
    "could not be confirmed",
  );
  expect(writes.at(-1)).toEqual({ status: "uncertain" });
});
it("requires Gmail and enforces the practice and non-production recipient boundaries", async () => {
  mocks.tokens.mockResolvedValueOnce(null);
  await expect(galleryEmailTokens(email.recipient, false)).rejects.toThrow(
    "Connect Gmail",
  );
  await expect(galleryEmailTokens(email.recipient, true)).rejects.toMatchObject(
    { status: 403 },
  );
  vi.stubEnv("VERCEL_ENV", "preview");
  await expect(
    galleryEmailTokens(email.recipient, false),
  ).rejects.toMatchObject({ status: 403 });
  expect(await galleryEmailTokens(tokens.email, true)).toEqual(tokens);
  expect(network).not.toHaveBeenCalled();
});
