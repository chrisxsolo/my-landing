import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Readable } from "node:stream";
import {
  gallery,
  draft,
  business,
  fakeDb,
  mimeParts,
  editable,
} from "./delivery-fixtures";
import { assertDraftCurrent, deliveryFields } from "@/lib/galleries/delivery";
import {
  deliveryMime,
  renderDelivery,
  readDeliveryCover,
} from "@/lib/galleries/deliveryMessage";
import {
  exportDelivery,
  gmailDeliveryDraft,
  previewDelivery,
} from "@/lib/galleries/deliveryExport";
import {
  designSchema,
  presetSettingsSchema,
  proofingSchema,
} from "@/lib/galleries/settings";

const mocks = vi.hoisted(() => ({
  tokens: vi.fn(),
  signature: vi.fn(),
  photo: vi.fn(),
  activity: vi.fn(),
  get: vi.fn(),
}));
vi.mock("@/lib/gmailTokens", () => ({ getValidTokens: mocks.tokens }));
vi.mock("@/lib/gmailSignature", () => ({
  fetchGmailSignature: mocks.signature,
}));
vi.mock("@/lib/galleries/store", () => ({
  activity: mocks.activity,
  requirePhoto: mocks.photo,
}));
vi.mock("@/lib/galleries/media", () => ({ galleryCover: mocks.photo }));
vi.mock("@/lib/galleries/storage", () => ({
  getGalleryStorage: () => ({ get: mocks.get }),
}));
const fetchMock = vi.fn();
beforeEach(() => {
  vi.clearAllMocks();
  vi.stubGlobal("fetch", fetchMock);
  mocks.tokens.mockResolvedValue({
    email: business.email,
    access_token: "fake-local-token",
  });
  mocks.signature.mockResolvedValue({
    html: "<p>Studio signature</p>",
    text: "Studio signature",
  });
  mocks.photo.mockResolvedValue({
    status: "ready",
    hidden: false,
    derivatives: { preview: { key: "private/preview.webp", bytes: 12 } },
  });
  mocks.get.mockImplementation(async () =>
    Readable.from(Buffer.from("cover-bytes")),
  );
  mocks.activity.mockResolvedValue(undefined);
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("delivery content and MIME", () => {
  it("escapes client text and titles while keeping private access, PIN instructions and phone download help", () => {
    const content = renderDelivery(
      gallery,
      draft,
      "https://studio.example",
      business,
      "cid:gallery-cover",
    );
    expect(content.html).toContain("&lt;Alex&gt; &amp; family");
    expect(content.html).toContain("&lt;script&gt;");
    expect(content.html).not.toContain("<script>");
    expect(content.html).not.toContain('<img src=x onerror="bad()">');
    expect(content.text).toContain(
      "https://studio.example/gallery/private-portraits#access=private-token",
    );
    expect(content.text).toContain("PIN will be provided separately");
    expect(content.text).toContain("Files or Downloads");
    expect(content.text).not.toContain("private-hash");
  });
  it("rejects recipient and subject header injection and strips untrusted sender line breaks", () => {
    expect(
      deliveryFields.safeParse({
        ...editable(),
        subject: "Photos\r\nBcc: attacker@example.invalid",
      }).success,
    ).toBe(false);
    expect(
      deliveryFields.safeParse({
        ...editable(),
        recipient: "client@example.invalid\r\nBcc: attacker@example.invalid",
      }).success,
    ).toBe(false);
    const mime = deliveryMime(
      "Studio\r\nBcc: attacker@example.invalid",
      draft,
      { text: "Hello", html: "<p>Hello</p>" },
      null,
    );
    expect(mime).not.toMatch(/^Bcc:/m);
    expect(mime).toContain(
      `Subject: =?UTF-8?B?${Buffer.from(draft.subject).toString("base64")}?=`,
    );
    expect(mimeParts(mime).map((part) => part.toString())).toEqual([
      "Hello",
      "<p>Hello</p>",
    ]);
  });
  it("embeds bounded cover bytes for preview and CID export without expiring image URLs", async () => {
    const { db } = fakeDb();
    const preview = await previewDelivery(
      db,
      gallery,
      draft,
      "https://studio.example",
    );
    expect(preview.cover_included).toBe(true);
    expect(preview.html).toContain("data:image/webp;base64,");
    const mime = await exportDelivery(
      db,
      gallery,
      draft,
      "https://studio.example",
    );
    expect(mime).toContain("Content-ID: <gallery-cover>");
    const parts = mimeParts(mime);
    expect(parts[1].toString()).toContain('src="cid:gallery-cover"');
    expect(parts[1].toString()).not.toMatch(/src="https?:/);
    expect(parts[2].toString()).toBe("cover-bytes");
    expect(mocks.get).toHaveBeenCalledWith("private/preview.webp");
    expect(fetchMock).not.toHaveBeenCalled();
  });
  it("omits hidden or oversized cover photos and rejects an oversized actual stream", async () => {
    const { db } = fakeDb();
    mocks.photo.mockResolvedValueOnce({
      status: "ready",
      hidden: true,
      derivatives: { preview: { bytes: 12 } },
    });
    expect(await readDeliveryCover(db, gallery, true)).toBeNull();
    mocks.photo.mockResolvedValueOnce({
      status: "ready",
      hidden: false,
      derivatives: { preview: { bytes: 4 * 1024 * 1024 } },
    });
    expect(await readDeliveryCover(db, gallery, true)).toBeNull();
    expect(mocks.get).not.toHaveBeenCalled();
    mocks.get.mockResolvedValueOnce(
      Readable.from(Buffer.alloc(3 * 1024 * 1024 + 1)),
    );
    await expect(readDeliveryCover(db, gallery, true)).rejects.toThrow(
      "preview limit",
    );
  });
  it("blocks expired links, revoked access versions and unavailable galleries before export", async () => {
    const { db, from } = fakeDb();
    for (const stale of [
      { ...draft, access_version: 1 },
      { ...draft, link_expires_at: "2000-01-01T00:00:00Z" },
    ]) {
      await expect(
        exportDelivery(db, gallery, stale, "https://studio.example"),
      ).rejects.toMatchObject({ status: 409 });
    }
    expect(() =>
      assertDraftCurrent({ ...gallery, status: "archived" }, draft),
    ).toThrow("Publish");
    expect(from).not.toHaveBeenCalled();
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe("Gmail draft-only export (all network mocked)", () => {
  it("creates only a Gmail draft with a CID cover and the account signature", async () => {
    const { db, writes } = fakeDb();
    fetchMock.mockResolvedValueOnce(
      new Response(
        JSON.stringify({ id: "gmail-draft", message: { id: "gmail-message" } }),
        { status: 200 },
      ),
    );
    expect(
      await gmailDeliveryDraft(db, gallery, draft, "https://studio.example", 1),
    ).toEqual({ draft_id: "gmail-draft" });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, options] = fetchMock.mock.calls[0];
    expect(url).toBe("https://gmail.googleapis.com/gmail/v1/users/me/drafts");
    expect(options.method).toBe("POST");
    const mime = Buffer.from(
      JSON.parse(options.body).message.raw,
      "base64url",
    ).toString();
    expect(mimeParts(mime)[1].toString()).toContain("Studio signature");
    expect(mime).toContain("Content-ID: <gallery-cover>");
    expect(writes).toEqual([
      { gmail_state: "creating" },
      {
        gmail_state: "created",
        gmail_draft_id: "gmail-draft",
        gmail_message_id: "gmail-message",
      },
    ]);
    expect(mocks.activity).toHaveBeenCalledWith(
      db,
      gallery.id,
      "gmail_draft_created",
      { draft_id: draft.id },
    );
  });
  it("returns existing drafts idempotently and rejects stale revisions or competing claims", async () => {
    const { db } = fakeDb(false);
    expect(
      await gmailDeliveryDraft(
        db,
        gallery,
        { ...draft, gmail_state: "created", gmail_draft_id: "existing" },
        "https://studio.example",
        1,
      ),
    ).toEqual({ draft_id: "existing" });
    await expect(
      gmailDeliveryDraft(db, gallery, draft, "https://studio.example", 2),
    ).rejects.toMatchObject({ status: 409 });
    await expect(
      gmailDeliveryDraft(
        db,
        gallery,
        { ...draft, gmail_state: "uncertain" },
        "https://studio.example",
        1,
      ),
    ).rejects.toMatchObject({ status: 409 });
    await expect(
      gmailDeliveryDraft(db, gallery, draft, "https://studio.example", 1),
    ).rejects.toThrow("Another request");
    expect(fetchMock).not.toHaveBeenCalled();
  });
  it("resets rejected requests but marks a lost response uncertain to prevent duplicate copies", async () => {
    const rejected = fakeDb();
    fetchMock.mockResolvedValueOnce(new Response("rejected", { status: 403 }));
    await expect(
      gmailDeliveryDraft(
        rejected.db,
        gallery,
        draft,
        "https://studio.example",
        1,
      ),
    ).rejects.toMatchObject({ status: 502 });
    expect(rejected.writes.at(-1)).toEqual({ gmail_state: "not_created" });
    const uncertain = fakeDb();
    fetchMock.mockRejectedValueOnce(new Error("connection lost"));
    const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
    await expect(
      gmailDeliveryDraft(
        uncertain.db,
        gallery,
        draft,
        "https://studio.example",
        1,
      ),
    ).rejects.toMatchObject({ status: 502 });
    expect(uncertain.writes.at(-1)).toEqual({ gmail_state: "uncertain" });
    expect(log).toHaveBeenCalled();
  });
  it("requires a connected Gmail account before claiming the draft", async () => {
    const { db, writes } = fakeDb();
    mocks.tokens.mockResolvedValueOnce(null);
    await expect(
      gmailDeliveryDraft(db, gallery, draft, "https://studio.example", 1),
    ).rejects.toThrow("Connect Gmail");
    expect(writes).toEqual([]);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe("presentation validation", () => {
  it("provides complete defaults while rejecting unsafe styling and invalid selection rules", () => {
    expect(designSchema.parse({})).toMatchObject({
      layout: "masonry",
      focal_x: 50,
      mobile_columns: 2,
    });
    expect(designSchema.safeParse({ focal_y: -1 }).success).toBe(false);
    expect(
      designSchema.safeParse({ custom_css: "body{display:none}" }).success,
    ).toBe(false);
    expect(
      proofingSchema.safeParse({ enabled: true, favorites_enabled: false })
        .success,
    ).toBe(false);
    expect(proofingSchema.safeParse({ selection_mode: "exact" }).success).toBe(
      false,
    );
    expect(
      presetSettingsSchema.safeParse({
        design: {},
        proofing: {},
        privacy: "public",
      }).success,
    ).toBe(false);
  });
});

it("marks a renamed gallery link stale and rejects its export", async () => {
  const renamed = { ...gallery, slug: "new-private-slug" };
  expect(() => assertDraftCurrent(renamed, draft)).toThrow("Refresh");
  expect(
    (
      await previewDelivery(
        fakeDb().db,
        renamed,
        draft,
        "https://studio.example",
      )
    ).stale,
  ).toBe(true);
  await expect(
    exportDelivery(fakeDb().db, renamed, draft, "https://studio.example"),
  ).rejects.toMatchObject({ status: 409 });
});
it.each([408, 500, 502, 503, 504])(
  "preserves an uncertain Gmail outcome after HTTP %s",
  async (status) => {
    const { db, writes } = fakeDb();
    fetchMock.mockResolvedValueOnce(new Response("ambiguous", { status }));
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    await expect(
      gmailDeliveryDraft(db, gallery, draft, "https://studio.example", 1),
    ).rejects.toMatchObject({ status: 502 });
    expect(writes.at(-1)).toEqual({ gmail_state: "uncertain" });
  },
);
it.each([
  { original_downloads: false, web_downloads: false },
  { individual_downloads: false, gallery_downloads: false },
  { downloads_enabled: false },
])("does not promise unavailable downloads: %j", (flags) => {
  const result = renderDelivery(
    { ...gallery, ...flags },
    draft,
    "https://studio.example",
    business,
  );
  expect(result.text).toContain("Downloads are currently disabled");
  expect(result.text).not.toContain("Use Download");
});
