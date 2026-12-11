// @vitest-environment jsdom
import { act, renderHook } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import type { AdminGallery } from "@/lib/galleries/types";
const mocks = vi.hoisted(() => ({ api: vi.fn() }));
vi.mock("@/lib/galleries/client/api", async (original) => ({ ...await original<typeof import("@/lib/galleries/client/api")>(), galleryApi: mocks.api }));
import { useGalleryBulkUndo } from "@/app/admin/galleries/useGalleryBulkUndo";
import { useGalleryUndo } from "@/app/admin/galleries/useGalleryUndo";
it("offers only successful bulk records and restores published and draft states independently", async () => {
  const published = { id: "a", title: "Published", status: "published" } as AdminGallery;
  const draft = { id: "b", title: "Draft", status: "draft" } as AdminGallery;
  const failed = { id: "c", title: "Failed", status: "published" } as AdminGallery;
  const first = { ...published, status: "archived", updated_at: "2026-12-10T00:00:00Z" } as AdminGallery;
  const second = { ...draft, status: "archived", updated_at: "2026-12-10T00:00:01Z" } as AdminGallery;
  mocks.api.mockResolvedValueOnce({ gallery: first }).mockResolvedValueOnce({ gallery: second }).mockRejectedValueOnce(new Error("Offline"));
  const toast = vi.fn();
  const { result } = renderHook(() => {
    const undo = useGalleryUndo(vi.fn(), toast);
    return { undo, bulk: useGalleryBulkUndo(undo.offer) };
  });
  const archive = result.current.bulk.actions.find(action => action.id === "archive")!;
  await act(async () => {
    await archive.perform(published, ""); await archive.perform(draft, "");
    await expect(archive.perform(failed, "")).rejects.toThrow("Offline");
    result.current.bulk.completed("archive", [published, draft, failed], { succeeded: ["a", "b"], failed: [{ id: "c", message: "Offline" }], skipped: [] });
  });
  expect(result.current.undo.pending?.map(entry => entry.before.id)).toEqual(["a", "b"]);
  mocks.api.mockResolvedValue({});
  await act(async () => { await result.current.undo.restore(); });
  expect(mocks.api).toHaveBeenCalledWith("/api/admin/galleries/a", { action: "publish", expected_updated_at: first.updated_at });
  expect(mocks.api).toHaveBeenCalledWith("/api/admin/galleries/b", { action: "restore", expected_updated_at: second.updated_at });
  expect(toast).toHaveBeenCalledWith("2 galleries restored. No email was sent.", true);
});
