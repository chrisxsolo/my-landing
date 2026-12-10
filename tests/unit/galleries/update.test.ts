import { expect, it } from "vitest";
import { galleryUpdate } from "@/lib/galleries/manage";
it("does not reapply creation defaults when changing only a cover", () => {
  expect(galleryUpdate.parse({ cover_photo_id: null })).toEqual({ cover_photo_id: null });
});
it("keeps partial privacy changes scoped to the fields supplied", () => {
  expect(galleryUpdate.parse({ privacy: "password", password: "secure-password" })).toEqual({ privacy: "password", password: "secure-password" });
});
