import { beforeEach, expect, it, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
const mocks = vi.hoisted(() => ({ purge: vi.fn(), leftovers: vi.fn() }));
vi.mock("@/lib/galleries/browserPurge", () => ({
  continueBrowserPurge: mocks.purge,
}));
vi.mock("@/lib/galleries/browserCleanup", () => ({
  cleanupBrowserFiles: mocks.leftovers,
}));
import {
  drainGalleryTrash,
  maintainGalleryStorage,
} from "@/lib/galleries/trashCleanup";
function database(rows: unknown[]) {
  const eq = vi.fn(),
    not = vi.fn();
  const query = {
    select: () => query,
    eq: (...args: unknown[]) => {
      eq(...args);
      return query;
    },
    not: (...args: unknown[]) => {
      not(...args);
      return query;
    },
    order: () => query,
    limit: () => query,
    then: (resolve: (result: unknown) => unknown) =>
      Promise.resolve({ data: rows, error: null }).then(resolve),
  };
  return { db: { from: () => query } as unknown as SupabaseClient, eq, not };
}
beforeEach(() => {
  vi.clearAllMocks();
  mocks.leftovers.mockResolvedValue({ deleted_count: 3, remaining: 0 });
});
it("drains confirmed trash batches until storage is empty and records are removed", async () => {
  const { db, eq, not } = database([{ id: "trashed" }]);
  mocks.purge
    .mockResolvedValueOnce({ status: "purging", deleted_count: 25 })
    .mockResolvedValueOnce({ status: "complete", deleted_count: 0 });
  expect(await maintainGalleryStorage(db)).toMatchObject({
    deleted_count: 28,
    trash: { completed: 1, failed: [] },
  });
  expect(eq).toHaveBeenCalledWith("status", "deleted");
  expect(not).toHaveBeenCalledWith("purging_at", "is", null);
});
it("stops while old upload links can still write and resumes on a later run", async () => {
  const { db } = database([{ id: "trashed" }]);
  mocks.purge.mockResolvedValue({
    status: "waiting",
    deleted_count: 0,
    retry_after: 300,
  });
  expect(await drainGalleryTrash(db)).toMatchObject({ completed: 0 });
  expect(mocks.purge).toHaveBeenCalledOnce();
});
it("keeps failed deletions retryable and reports the failure", async () => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  const { db } = database([{ id: "failed" }, { id: "other" }]);
  mocks.purge
    .mockRejectedValueOnce(new Error("Storage unavailable"))
    .mockResolvedValueOnce({ status: "complete", deleted_count: 0 });
  expect(await drainGalleryTrash(db)).toMatchObject({
    completed: 1,
    failed: ["failed"],
  });
  vi.restoreAllMocks();
});
