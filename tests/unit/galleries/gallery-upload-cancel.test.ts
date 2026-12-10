// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from "vitest";
const api = vi.hoisted(() => vi.fn());
vi.mock("@/lib/galleries/client/api", async original => ({
  ...await original<typeof import("@/lib/galleries/client/api")>(), galleryApi: api,
}));
beforeEach(() => { vi.resetModules(); vi.useFakeTimers(); localStorage.clear(); api.mockReset(); });
afterEach(() => { vi.clearAllTimers(); vi.useRealTimers(); });
it.each(["ready", "reselect", "failed", "error"])("keeps a trashed gallery canceled after a late %s polling result", async outcome => {
  localStorage.setItem("draft_gallery_uploads", JSON.stringify([{ id: "old", galleryId: "trashed", photoId: "photo", state: "processing", processing_mode: "worker", name: "photo.jpg", size: 10 }]));
  let finish!: (value: unknown) => void;
  let fail!: (error: Error) => void;
  api.mockReturnValue(new Promise((resolve, reject) => { finish = resolve; fail = reject; }));
  const { uploadStore } = await import("@/lib/galleries/client/uploadStore");
  uploadStore.initialize(); uploadStore.setAuthenticated(true);
  await vi.advanceTimersByTimeAsync(3000);
  expect(api).toHaveBeenCalledOnce();
  uploadStore.cancelGallery("trashed");
  if (outcome === "error") fail(new Error("late failure"));
  else finish(outcome === "reselect" ? { requires_browser: true } : { status: outcome });
  await vi.advanceTimersByTimeAsync(0);
  expect(uploadStore.getSnapshot()[0]).toMatchObject({ state: "canceled", error: undefined });
});
