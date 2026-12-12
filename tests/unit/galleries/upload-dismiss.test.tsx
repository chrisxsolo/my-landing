// @vitest-environment jsdom
import React from "react";
import { afterEach, expect, it, vi } from "vitest";
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
} from "@testing-library/react";
const mocks = vi.hoisted(() => ({
  rows: [] as {
    id: string;
    name: string;
    galleryId: string;
    state: string;
    size: number;
    loaded: number;
    speed: number;
  }[],
  listeners: new Set<() => void>(),
  clear: vi.fn(),
  retry: vi.fn(),
  cancel: vi.fn(),
}));
vi.mock("@/lib/adminAuth", () => ({ useAdminAuthed: () => true }));
vi.mock("@/lib/galleries/client/uploadStore", () => ({
  uploadStore: {
    getSnapshot: () => mocks.rows,
    getServerSnapshot: () => mocks.rows,
    subscribe: (listener: () => void) => {
      mocks.listeners.add(listener);
      return () => mocks.listeners.delete(listener);
    },
    initialize: vi.fn(),
    setAuthenticated: vi.fn(),
    clear: mocks.clear,
    retry: mocks.retry,
    cancel: mocks.cancel,
  },
}));
import UploadQueue from "@/app/admin/galleries/UploadQueue";
const row = (state: string) => ({
  id: "photo",
  name: "Portrait.jpg",
  galleryId: "gallery",
  state,
  size: 100,
  loaded: 100,
  speed: 0,
});
afterEach(() => {
  cleanup();
  mocks.rows = [];
  vi.clearAllMocks();
});
it("starts completed uploads compact, dismisses them, and shows a later upload", () => {
  mocks.rows = [row("ready")];
  mocks.clear.mockImplementation(() => {
    mocks.rows = [];
    mocks.listeners.forEach((listener) => listener());
  });
  const view = render(<UploadQueue />);
  expect(screen.getByText("Uploads complete")).toBeTruthy();
  expect(screen.queryByText("Portrait.jpg")).toBeNull();
  fireEvent.click(
    screen.getByRole("button", { name: "Dismiss upload notification" }),
  );
  expect(mocks.clear).toHaveBeenCalledOnce();
  expect(screen.queryByRole("complementary")).toBeNull();
  view.unmount();
  render(<UploadQueue />);
  expect(screen.queryByRole("complementary")).toBeNull();
  act(() => {
    mocks.rows = [row("uploading")];
    mocks.listeners.forEach((listener) => listener());
  });
  expect(screen.getByText("1 uploads in progress")).toBeTruthy();
  expect(screen.getByText("Portrait.jpg")).toBeTruthy();
  expect(
    screen.queryByRole("button", { name: "Dismiss upload notification" }),
  ).toBeNull();
  expect(mocks.cancel).not.toHaveBeenCalled();
});
it("keeps failures visible with retry and allows explicit dismissal", () => {
  mocks.rows = [row("failed")];
  render(<UploadQueue />);
  expect(screen.getByText("Uploads need attention")).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Retry" }));
  expect(mocks.retry).toHaveBeenCalledWith("photo");
  expect(
    screen.getByRole("button", { name: "Dismiss upload notification" }),
  ).toBeTruthy();
});

it("bounds the mounted queue while keeping distant failures and earlier rows accessible", () => {
  mocks.rows = Array.from({length: 1000}, (_, i) => ({
    ...row(i === 999 ? "failed" : "ready"), id: String(i), name: `photo-${i}.jpg`,
  }));
  render(<UploadQueue />);
  expect(screen.getAllByRole("progressbar").length).toBeLessThanOrEqual(50);
  fireEvent.click(screen.getByRole("button", { name: "Retry" }));
  expect(mocks.retry).toHaveBeenCalledWith("999");
  fireEvent.click(screen.getByRole("button", { name: "Previous uploads" }));
  expect(screen.queryByText("photo-999.jpg")).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Next uploads" }));
  expect(screen.getByText("photo-999.jpg")).toBeTruthy();
});
