// @vitest-environment jsdom
import React from "react";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({ api: vi.fn() }));
vi.mock("@/lib/galleries/client/api", async (original) => ({ ...await original<typeof import("@/lib/galleries/client/api")>(), galleryApi: mocks.api }));
import GalleriesTab from "@/app/admin/galleries/GalleriesTab";
const toast = vi.fn();
afterEach(() => { cleanup(); localStorage.clear(); vi.clearAllMocks(); });
it("remembers gallery search, status, sort and layout after returning", async () => {
  mocks.api.mockImplementation(async (url: string) => url.includes("options") ? { categories: [], clients: [] } : { galleries: [], total: 0, next: null, metrics: {}, recent: [] });
  const first = render(<GalleriesTab showToast={toast} />);
  fireEvent.change(screen.getByRole("searchbox", { name: "Search galleries" }), { target: { value: "Graduation" } });
  fireEvent.change(screen.getByRole("combobox", { name: "Gallery status" }), { target: { value: "published" } });
  fireEvent.change(screen.getByRole("combobox", { name: "Sort galleries" }), { target: { value: "title" } });
  fireEvent.click(screen.getByRole("button", { name: "List view" }));
  first.unmount(); render(<GalleriesTab showToast={toast} />);
  expect((screen.getByRole("searchbox") as HTMLInputElement).value).toBe("Graduation");
  expect((screen.getByRole("combobox", { name: "Gallery status" }) as HTMLSelectElement).value).toBe("published");
  expect((screen.getByRole("combobox", { name: "Sort galleries" }) as HTMLSelectElement).value).toBe("title");
  expect(screen.getByRole("button", { name: "List view" }).getAttribute("aria-pressed")).toBe("true");
  await waitFor(() => expect(mocks.api).toHaveBeenCalledWith(expect.stringContaining("sort=title"), undefined, "GET", expect.any(AbortSignal)));
});
it("Published galleries shortcut clears unrelated filters", () => {
  mocks.api.mockResolvedValue({ categories: [], clients: [] });
  render(<GalleriesTab showToast={toast} />);
  fireEvent.change(screen.getByRole("searchbox"), { target: { value: "Hidden search" } });
  fireEvent.click(screen.getByRole("button", { name: "Published galleries" }));
  expect((screen.getByRole("searchbox") as HTMLInputElement).value).toBe("");
  expect((screen.getByRole("combobox", { name: "Gallery status" }) as HTMLSelectElement).value).toBe("published");
});
