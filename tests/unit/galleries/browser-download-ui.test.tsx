// @vitest-environment jsdom
import React from "react";
import { afterEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
const api = vi.hoisted(() => vi.fn());
vi.mock("@/lib/galleries/client/api", async (original) => ({
  ...(await original<typeof import("@/lib/galleries/client/api")>()), galleryApi: api,
}));
import { GalleryApiError } from "@/lib/galleries/client/api";
import BrowserDownloadParts from "@/app/gallery/BrowserDownloadParts";
import DownloadDialog from "@/app/gallery/DownloadDialog";
import type { PublicGallery } from "@/lib/galleries/types";
const manifest = { mode: "browser" as const, job_id: "grant", part_limit_bytes: 1024,
  entries: [1, 2, 3].map(n => ({ photo_id: String(n), filename: `${n}.jpg`, bytes: 2048 })) };
const url = (path: string) => `/api/galleries/test${path}`;
afterEach(() => { cleanup(); vi.clearAllMocks(); });
it("resumes any part without rebuilding earlier parts and refreshes an expired direct URL", async () => {
  api.mockResolvedValue({ url: "https://storage.test/3.jpg", bytes: 2048 });
  render(<BrowserDownloadParts manifest={manifest} url={url} />);
  fireEvent.change(screen.getByLabelText("Download part"), { target: { value: "2" } });
  fireEvent.click(screen.getByRole("button", { name: "Prepare photograph" }));
  await screen.findByRole("link", { name: /Save 3.jpg/ });
  expect(api.mock.calls[0][1]).toEqual({ photo_id: "3" });
  fireEvent.click(screen.getByRole("button", { name: "Refresh this part" }));
  await waitFor(() => expect(api).toHaveBeenCalledTimes(2));
});
it("keeps fresh authorization available after a browser receipt expires", async () => {
  api.mockResolvedValueOnce(manifest).mockRejectedValueOnce(new GalleryApiError("expired", 410)).mockResolvedValueOnce({ ...manifest, job_id: "fresh" });
  render(<DownloadDialog gallery={{ original_downloads: true } as PublicGallery} selection={{ label: "Gallery" }} url={url} close={() => {}} />);
  fireEvent.click(screen.getByRole("button", { name: "Prepare download" }));
  fireEvent.click(await screen.findByRole("button", { name: "Prepare photograph" }));
  expect((await screen.findByRole("alert")).textContent).toContain("authorization expired");
  fireEvent.click(screen.getByRole("button", { name: "Prepare a fresh download" }));
  await waitFor(() => expect(api).toHaveBeenCalledTimes(3));
  await waitFor(() => expect(screen.queryByRole("alert")).toBeNull());
  expect(screen.getByLabelText("Download part")).toBeTruthy();
});
it("cancels an in-flight part when selecting another one", async () => {
  let signal: AbortSignal | undefined;
  api.mockImplementation((_path, _body, _method, active) => { signal = active; return new Promise(() => {}); });
  render(<BrowserDownloadParts manifest={manifest} url={url} />);
  fireEvent.click(screen.getByRole("button", { name: "Prepare photograph" }));
  await waitFor(() => expect(signal).toBeDefined());
  fireEvent.change(screen.getByLabelText("Download part"), { target: { value: "1" } });
  expect(signal?.aborted).toBe(true);
  expect(screen.getByText("Part 2 of 3")).toBeTruthy();
  expect(screen.queryByRole("link")).toBeNull();
});
