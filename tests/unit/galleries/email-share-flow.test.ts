import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Gallery } from "@/lib/galleries/types";
const mocks = vi.hoisted(() => ({
  row: vi.fn(),
  claim: vi.fn(),
  tokens: vi.fn(),
  cover: vi.fn(),
  business: vi.fn(),
  activity: vi.fn(),
}));
vi.mock("@/lib/gmailTokens", () => ({ getValidTokens: mocks.tokens }));
vi.mock("@/lib/galleries/store", () => ({ activity: mocks.activity }));
vi.mock("@/lib/galleries/shareEmailStore", async (original) => ({
  ...(await original<typeof import("@/lib/galleries/shareEmailStore")>()),
  requireShareEmail: mocks.row,
  claimShareEmail: mocks.claim,
}));
vi.mock("@/lib/galleries/deliveryMessage", async (original) => ({
  ...(await original<typeof import("@/lib/galleries/deliveryMessage")>()),
  readDeliveryCover: mocks.cover,
  deliveryBusiness: mocks.business,
}));
import { sendGalleryEmail } from "@/lib/galleries/shareEmail";
import { sealPassword } from "@/lib/galleries/sharePassword";
import { GalleryError } from "@/lib/galleries/security";
const fetchMock = vi.fn();
const gallery = {
  id: "gallery",
  slug: "portraits",
  title: "Portraits",
  status: "published",
  expires_at: null,
  client_email: "client@example.com",
} as Gallery;
const query = {
  update: () => query,
  eq: () => query,
  then: (resolve: (v: unknown) => unknown) =>
    Promise.resolve({ error: null, data: null }).then(resolve),
};
const db = { from: () => query } as unknown as SupabaseClient;
beforeEach(() => {
  vi.clearAllMocks();
  vi.stubGlobal("fetch", fetchMock);
  vi.stubEnv("ADMIN_SESSION_SECRET", "local-test-key");
  vi.stubEnv("VERCEL_ENV", "production");
  mocks.row.mockResolvedValue({
    id: "email",
    gallery_id: gallery.id,
    recipient: gallery.client_email,
    subject: "Your photos",
    message: "Hello",
    password_ciphertext: sealPassword(gallery.id, "Abc234Xyz9"),
    status: "draft",
  });
  mocks.tokens.mockResolvedValue({
    email: "studio@example.com",
    access_token: "test",
  });
  mocks.cover.mockResolvedValue({
    content: Buffer.from("cover"),
    mime: "image/webp",
  });
  mocks.business.mockResolvedValue({
    name: "SoloXSnaps",
    email: "studio@example.com",
    phone: "",
  });
  mocks.claim.mockResolvedValue("claimed");
  fetchMock.mockResolvedValue(
    new Response(JSON.stringify({ id: "gmail-message" })),
  );
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});
it("claims the send and installs password protection before calling Gmail", async () => {
  await sendGalleryEmail(db, gallery, "email", "https://studio.example");
  expect(mocks.claim.mock.invocationCallOrder[0]).toBeLessThan(
    fetchMock.mock.invocationCallOrder[0],
  );
  const raw = Buffer.from(
    JSON.parse(fetchMock.mock.calls[0][1].body).raw,
    "base64url",
  ).toString();
  expect(raw).toContain("Content-ID: <gallery-cover>");
  expect(raw).toContain("To: client@example.com");
});
it("does not send when the atomic claim rejects a changed gallery", async () => {
  mocks.claim.mockRejectedValue(new GalleryError("The gallery changed.", 409));
  await expect(
    sendGalleryEmail(db, gallery, "email", "https://studio.example"),
  ).rejects.toMatchObject({ status: 409 });
  expect(fetchMock).not.toHaveBeenCalled();
});
it("returns an already-sent result without resending or regenerating passwords", async () => {
  mocks.row.mockResolvedValue({
    status: "sent",
    recipient: gallery.client_email,
  });
  expect(
    await sendGalleryEmail(db, gallery, "email", "https://studio.example"),
  ).toMatchObject({ outcome: "already_sent" });
  expect(mocks.claim).not.toHaveBeenCalled();
  expect(fetchMock).not.toHaveBeenCalled();
});
it.each(["sending", "uncertain"])(
  "does not replay an email with status %s",
  async (status) => {
    mocks.row.mockResolvedValue({ status, recipient: gallery.client_email });
    await expect(
      sendGalleryEmail(db, gallery, "email", "https://studio.example"),
    ).rejects.toMatchObject({ status: 409 });
    expect(mocks.claim).not.toHaveBeenCalled();
    expect(fetchMock).not.toHaveBeenCalled();
  },
);
