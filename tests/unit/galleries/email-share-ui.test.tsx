// @vitest-environment jsdom
import React from "react";
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import type { AdminGallery } from "@/lib/galleries/types";
const api = vi.hoisted(() => vi.fn());
vi.mock("@/lib/galleries/client/api", async (original) => ({
  ...(await original<typeof import("@/lib/galleries/client/api")>()),
  galleryApi: api,
}));
import GalleryShareDialog from "@/app/admin/galleries/GalleryShareDialog";
const gallery = {
  id: "gallery",
  slug: "portraits",
  title: "Portraits",
  client_name: "Alex",
  client_email: "client@example.com",
  privacy: "client_only",
} as AdminGallery;
const preview = {
  id: "email",
  recipient: gallery.client_email,
  password: "Abc234Xyz9",
  html: "<p>Review your collection</p>",
  replaces_password: false,
};
afterEach(() => {
  cleanup();
  vi.resetAllMocks();
});
function renderShare() {
  render(
    <GalleryShareDialog
      gallery={gallery}
      link="https://studio.example/gallery/portraits#access=test"
      close={vi.fn()}
      showToast={vi.fn()}
      reload={vi.fn().mockResolvedValue(undefined)}
    />,
  );
  fireEvent.click(screen.getByRole("button", { name: "Share by email" }));
}
it("adds email sharing under the secure link and sends only after preview and an explicit click", async () => {
  api
    .mockResolvedValueOnce(preview)
    .mockResolvedValueOnce({
      outcome: "sent",
      recipient: gallery.client_email,
    });
  renderShare();
  expect(screen.getByLabelText("Secure gallery link")).toBeTruthy();
  expect(screen.getByDisplayValue(gallery.client_email)).toBeTruthy();
  expect(api).not.toHaveBeenCalled();
  expect(
    screen.queryByRole("button", { name: "Send gallery email" }),
  ).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Preview email" }));
  await screen.findByDisplayValue(preview.password);
  expect(api.mock.calls[0][1].action).toBe("preview");
  expect(
    screen.getByTitle("Gallery sharing email preview").getAttribute("sandbox"),
  ).toBe("");
  const send = screen.getByRole("button", { name: "Send gallery email" });
  fireEvent.click(send);
  fireEvent.click(send);
  await screen.findByRole("status");
  expect(
    api.mock.calls.filter(([, body]) => body.action === "send"),
  ).toHaveLength(1);
});
it("requires an updated preview after editing the message", async () => {
  api.mockResolvedValue(preview);
  renderShare();
  fireEvent.click(screen.getByRole("button", { name: "Preview email" }));
  await screen.findByDisplayValue(preview.password);
  fireEvent.change(screen.getByLabelText("Personal message"), {
    target: { value: "An updated message" },
  });
  await waitFor(() =>
    expect(
      screen.queryByRole("button", { name: "Send gallery email" }),
    ).toBeNull(),
  );
});
