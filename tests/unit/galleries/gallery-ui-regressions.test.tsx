// @vitest-environment jsdom
import React from "react";
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { coalescedTask } from "@/lib/galleries/client/coalescedTask";
import type { PublicGallery } from "@/lib/galleries/types";

const mocks = vi.hoisted(() => ({
  api: vi.fn(),
  authed: false,
  initialize: vi.fn(),
  setAuthenticated: vi.fn(),
}));
vi.mock("@/lib/galleries/client/api", () => ({
  galleryApi: mocks.api,
  bytesLabel: (n: number) => String(n),
  errorMessage: (error: Error) => error.message,
}));
vi.mock("@/lib/adminAuth", () => ({ useAdminAuthed: () => mocks.authed }));
vi.mock("@/lib/galleries/client/uploadStore", () => {
  const rows = [
    {
      id: "photo",
      galleryId: "private",
      name: "Private client photograph.jpg",
      state: "processing",
      size: 10,
      loaded: 10,
      speed: 0,
    },
  ];
  return {
    uploadStore: {
      subscribe: () => () => {},
      getSnapshot: () => rows,
      getServerSnapshot: () => rows,
      initialize: mocks.initialize,
      setAuthenticated: mocks.setAuthenticated,
    },
  };
});
import DownloadDialog from "@/app/gallery/DownloadDialog";
import UploadQueue from "@/app/admin/galleries/UploadQueue";
const gallery = {
  original_downloads: true,
  web_downloads: true,
  has_download_pin: false,
  require_download_email: false,
} as PublicGallery;
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  mocks.authed = false;
});

describe("ready download actions", () => {
  it("clears the original URL when switching to web and can renew an expired URL", async () => {
    mocks.api
      .mockResolvedValueOnce({ url: "https://storage.test/original" })
      .mockResolvedValueOnce({ url: "https://storage.test/web" })
      .mockResolvedValueOnce({ url: "https://storage.test/renewed" });
    render(
      <DownloadDialog
        gallery={gallery}
        selection={{ photoId: "photo", label: "A photograph" }}
        url={(path) => `/gallery${path}`}
        close={() => {}}
      />,
    );
    fireEvent.click(
      screen.getByRole("button", { name: "Prepare download" }),
    );
    await waitFor(() =>
      expect(
        screen
          .getByRole("link", { name: /Save photograph/ })
          .getAttribute("href"),
      ).toBe("https://storage.test/original"),
    );
    fireEvent.click(screen.getByRole("button", { name: /Web size/ }));
    expect(screen.queryByRole("link", { name: /Save photograph/ })).toBeNull();
    fireEvent.click(
      screen.getByRole("button", { name: "Prepare download" }),
    );
    await waitFor(() =>
      expect(
        screen
          .getByRole("link", { name: /Save photograph/ })
          .getAttribute("href"),
      ).toBe("https://storage.test/web"),
    );
    expect(mocks.api.mock.calls[1][1].resolution).toBe("web");
    fireEvent.click(
      screen.getByRole("button", { name: "Prepare a fresh download" }),
    );
    await waitFor(() =>
      expect(
        screen
          .getByRole("link", { name: /Save photograph/ })
          .getAttribute("href"),
      ).toBe("https://storage.test/renewed"),
    );
  });
});
describe("upload queue privacy", () => {
  it("hides persisted filenames and pauses work while signed out", () => {
    render(<UploadQueue />);
    expect(screen.queryByText("Private client photograph.jpg")).toBeNull();
    expect(mocks.initialize).not.toHaveBeenCalled();
    expect(mocks.setAuthenticated).toHaveBeenCalledWith(false);
  });
  it("shows filenames only after admin auth and enables processing polls", () => {
    mocks.authed = true;
    render(<UploadQueue />);
    expect(screen.getByText("Private client photograph.jpg")).toBeTruthy();
    expect(mocks.initialize).toHaveBeenCalledOnce();
    expect(mocks.setAuthenticated).toHaveBeenCalledWith(true);
  });
});
describe("batched photograph refresh", () => {
  it("coalesces 1000 completion events to one running and one pending load", async () => {
    let resolveFirst!: () => void;
    const task = vi
      .fn()
      .mockImplementationOnce(
        () =>
          new Promise<void>((resolve) => {
            resolveFirst = resolve;
          }),
      )
      .mockResolvedValue(undefined);
    const load = coalescedTask(task);
    const pending = load();
    for (let i = 0; i < 1000; i++) expect(load()).toBe(pending);
    expect(task).toHaveBeenCalledOnce();
    resolveFirst();
    await pending;
    expect(task).toHaveBeenCalledTimes(2);
  });
});
