import { expect, it } from "vitest";
import { galleryWork } from "@/lib/attention/galleryWork";
import { GALLERY_TABLES } from "@/lib/galleries/constants";
import { EMAIL_SHARES_TABLE } from "@/lib/galleries/shareEmailStore";
import { fakeSupabase } from "../support/fakeSupabase";
const gallery = { id: "gallery", title: "Synthetic gallery", status: "published", is_practice: false, created_at: "2026-12-10T00:00:00Z" };
it("does not label a gallery ready when unfinished photos are beyond the API row cap", async () => {
  const ready = Array.from({ length: 1000 }, (_, index) => ({ id: String(index).padStart(4, "0"), gallery_id: gallery.id, status: "ready" }));
  const db = fakeSupabase({ [GALLERY_TABLES.galleries]: [gallery], [GALLERY_TABLES.photos]: [...ready, { id: "1000", gallery_id: gallery.id, status: "processing" }] });
  expect((await galleryWork(db.client)).items).toEqual([]);
});
it("does not ask to resend delivery because earlier share history filled the API row cap", async () => {
  const history = Array.from({ length: 1000 }, (_, index) => ({ id: String(index).padStart(4, "0"), gallery_id: gallery.id, status: "sent" }));
  const db = fakeSupabase({ [GALLERY_TABLES.galleries]: [gallery, { ...gallery, id: "other" }],
    [EMAIL_SHARES_TABLE]: [...history, { id: "1000", gallery_id: "other", status: "sent" }],
    [GALLERY_TABLES.photos]: [{ id: "photo", gallery_id: "other", status: "ready" }] });
  expect((await galleryWork(db.client)).items).toEqual([]);
});
