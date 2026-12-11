// @vitest-environment jsdom
import React from "react";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import type { AdminGallery } from "@/lib/galleries/types";
const mocks = vi.hoisted(() => ({ api: vi.fn() }));
vi.mock("@/lib/galleries/client/api", async (original) => ({ ...await original<typeof import("@/lib/galleries/client/api")>(), galleryApi: mocks.api }));
import { useGalleryUndo } from "@/app/admin/galleries/useGalleryUndo";
const original = { id: "a", title: "Portraits", status: "published", updated_at: "2026-12-10T00:00:00Z" } as AdminGallery;
const updated = { ...original, status: "draft", updated_at: "2026-12-10T00:01:00Z" } as AdminGallery;
function Harness({ showToast = vi.fn() }: { showToast?: (message: string, success?: boolean) => void }) {
  const undo = useGalleryUndo(vi.fn(), showToast);
  return <><button onClick={() => undo.offer([{ before: original, after: updated }])}>Offer</button>{undo.pending && <button disabled={undo.busy} onClick={() => void undo.restore()}>Undo</button>}</>;
}
afterEach(() => { cleanup(); vi.resetAllMocks(); vi.useRealTimers(); });
it("restores the previous published status with the exact mutation version", async () => {
  mocks.api.mockResolvedValue({ gallery: original });
  render(<Harness />); fireEvent.click(screen.getByText("Offer")); fireEvent.click(screen.getByText("Undo"));
  await waitFor(() => expect(screen.queryByText("Undo")).toBeNull());
  expect(mocks.api).toHaveBeenCalledWith("/api/admin/galleries/a", { action: "publish", expected_updated_at: updated.updated_at });
});
it("shows undo failure without claiming restoration", async () => {
  const toast = vi.fn(); mocks.api.mockRejectedValue(new Error("Gallery changed; refresh before undoing."));
  render(<Harness showToast={toast} />); fireEvent.click(screen.getByText("Offer")); fireEvent.click(screen.getByText("Undo"));
  await waitFor(() => expect(toast).toHaveBeenCalledWith(expect.stringContaining("Gallery changed"), false));
  expect(screen.queryByText("Undo")).toBeNull();
});
it("expires the offer after ten seconds", () => {
  vi.useFakeTimers(); render(<Harness />); fireEvent.click(screen.getByText("Offer"));
  act(() => vi.advanceTimersByTime(10_000)); expect(screen.queryByText("Undo")).toBeNull();
});
