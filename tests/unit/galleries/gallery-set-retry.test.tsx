// @vitest-environment jsdom
import React from "react";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import type { AdminGallery } from "@/lib/galleries/types";
const mocks = vi.hoisted(() => ({ api: vi.fn(), load: vi.fn() }));
vi.mock("@/lib/galleries/client/api", async (original) => ({
  ...await original<typeof import("@/lib/galleries/client/api")>(),
  galleryApi: mocks.api,
}));
vi.mock("@/app/admin/galleries/useGalleryPhotos", () => ({ useGalleryPhotos: () => ({
  photos: [], members: [], loading: false, error: "", setError: vi.fn(), load: mocks.load,
}) }));
vi.mock("@/app/admin/galleries/UploadDropzone", () => ({ default: () => null }));
import GalleryPhotos from "@/app/admin/galleries/GalleryPhotos";
afterEach(() => { cleanup(); vi.resetAllMocks(); });
it("preserves a failed new set so its name can be retried", async () => {
  const showToast = vi.fn();
  mocks.api.mockRejectedValueOnce(new Error("Connection interrupted"));
  render(<GalleryPhotos gallery={{ id: "gallery" } as AdminGallery} sets={[]} reload={vi.fn()} showToast={showToast} />);
  fireEvent.click(screen.getByRole("button", { name: /New set/ }));
  fireEvent.change(screen.getByLabelText("Set name"), { target: { value: "Ceremony" } });
  fireEvent.click(screen.getByRole("button", { name: "Save set" }));
  await waitFor(() => expect(showToast).toHaveBeenCalledWith("Connection interrupted", false));
  expect((screen.getByLabelText("Set name") as HTMLInputElement).value).toBe("Ceremony");
  mocks.api.mockResolvedValueOnce({});
  fireEvent.click(screen.getByRole("button", { name: "Save set" }));
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  expect(mocks.api).toHaveBeenLastCalledWith("/api/admin/galleries/gallery/sets", { name: "Ceremony", sort_order: 0 }, "POST");
});
it("closes an already-created set when only refreshing the gallery fails", async () => {
  const showToast = vi.fn();
  mocks.api.mockResolvedValueOnce({});
  render(<GalleryPhotos gallery={{ id: "gallery" } as AdminGallery} sets={[]} reload={vi.fn().mockRejectedValue(new Error("Refresh failed"))} showToast={showToast} />);
  fireEvent.click(screen.getByRole("button", { name: /New set/ }));
  fireEvent.change(screen.getByLabelText("Set name"), { target: { value: "Ceremony" } });
  fireEvent.click(screen.getByRole("button", { name: "Save set" }));
  await waitFor(() => expect(showToast).toHaveBeenCalled());
  expect(screen.queryByRole("dialog")).toBeNull();
  expect(mocks.api).toHaveBeenCalledTimes(1);
  expect(showToast.mock.calls[0][0]).toContain("saved");
});
