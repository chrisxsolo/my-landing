// @vitest-environment jsdom
import React from "react";
import { afterEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import type { AdminGallery } from "@/lib/galleries/types";
const api = vi.hoisted(() => vi.fn());
vi.mock("@/lib/galleries/client/api", async (original) => ({
  ...(await original<typeof import("@/lib/galleries/client/api")>()),
  galleryApi: api,
}));
import GallerySettings from "@/app/admin/galleries/GallerySettings";
const gallery = {
  id: "gallery",
  title: "Chris San Francisco State University",
  slug: "chris-graduation",
  client_name: "Chris",
  client_email: "chris@example.com",
  category: "",
  location: "",
  welcome_message: "",
  privacy: "password",
  session_date: null,
  expires_at: null,
  downloads_enabled: true,
  individual_downloads: true,
  gallery_downloads: true,
  original_downloads: true,
  web_downloads: true,
  require_download_email: false,
} as AdminGallery;
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});
it("saves the edited title and proofing together with one Save button", async () => {
  api.mockImplementation(async (_url, body) =>
    body ? { gallery: { ...gallery, ...body } } : { categories: [] },
  );
  const onSave = vi.fn();
  render(
    <GallerySettings gallery={gallery} onSave={onSave} showToast={vi.fn()} />,
  );
  fireEvent.change(screen.getByLabelText("Gallery title"), {
    target: { value: "Chris · SFSU Graduation" },
  });
  fireEvent.click(screen.getByLabelText("Allow per-photo notes"));
  expect(screen.getAllByRole("button", { name: /Save/ })).toHaveLength(1);
  fireEvent.click(
    screen.getByRole("button", { name: "Save all gallery settings" }),
  );
  await vi.waitFor(() =>
    expect(onSave).toHaveBeenCalledWith(
      expect.objectContaining({
        title: "Chris · SFSU Graduation",
        proofing: expect.objectContaining({ notes_enabled: false }),
      }),
    ),
  );
  const patch = api.mock.calls.find(([, , method]) => method === "PATCH")![1];
  expect(patch).toMatchObject({ title: "Chris · SFSU Graduation" });
  expect(patch).not.toHaveProperty("privacy");
  expect(patch).not.toHaveProperty("slug");
  expect(
    (screen.getByLabelText("Gallery title") as HTMLInputElement).value,
  ).toBe("Chris · SFSU Graduation");
});
it("keeps the draft title when an unrelated server refresh arrives", async () => {
  api.mockResolvedValue({ categories: [] });
  const props = { onSave: vi.fn(), showToast: vi.fn() };
  const view = render(<GallerySettings gallery={gallery} {...props} />);
  fireEvent.change(screen.getByLabelText("Gallery title"), {
    target: { value: "My new title" },
  });
  view.rerender(
    <GallerySettings gallery={{ ...gallery, revision: 2 }} {...props} />,
  );
  expect(
    (screen.getByLabelText("Gallery title") as HTMLInputElement).value,
  ).toBe("My new title");
});
