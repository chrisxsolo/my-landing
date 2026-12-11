// @vitest-environment jsdom
import React from "react";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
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
      password={preview.password}
      link="https://studio.example/gallery/portraits#access=test"
      close={vi.fn()}
      showToast={vi.fn()}
      reload={vi.fn().mockResolvedValue(undefined)}
    />,
  );
  fireEvent.click(screen.getByRole("button", { name: "Share by email" }));
}
it("reveals the collection password immediately and sends without opening a preview", async () => {
  api.mockResolvedValueOnce(preview).mockResolvedValueOnce({
    outcome: "sent",
    recipient: gallery.client_email,
  });
  renderShare();
  expect(screen.getByLabelText("Secure gallery link")).toBeTruthy();
  expect(screen.getByDisplayValue(gallery.client_email)).toBeTruthy();
  expect(api).not.toHaveBeenCalled();
  expect(
    screen.getByLabelText("Collection password").getAttribute("value"),
  ).toBe(preview.password);
  const send = screen.getByRole("button", { name: "Send gallery email" });
  fireEvent.click(send);
  fireEvent.click(send);
  await screen.findByRole("status");
  expect(screen.queryByTitle("Gallery sharing email preview")).toBeNull();
  expect(
    api.mock.calls.filter(([, body]) => body.action === "send"),
  ).toHaveLength(1);
});
it("keeps preview optional and automatically prepares edited content when sending", async () => {
  api.mockResolvedValue(preview);
  renderShare();
  fireEvent.click(screen.getByRole("button", { name: "Preview email" }));
  await screen.findByTitle("Gallery sharing email preview");
  expect(
    screen.getByTitle("Gallery sharing email preview").getAttribute("sandbox"),
  ).toBe("");
  fireEvent.change(screen.getByLabelText("Personal message"), {
    target: { value: "An updated message" },
  });
  expect(screen.queryByTitle("Gallery sharing email preview")).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Send gallery email" }));
  await screen.findByRole("status");
  expect(api.mock.calls[1][1]).toMatchObject({
    action: "preview",
    message: "An updated message",
  });
  expect(api.mock.calls[2][1]).toEqual({
    action: "send",
    email_id: preview.id,
  });
});
it("retries the same prepared email after an ambiguous response", async () => {
  api
    .mockResolvedValueOnce(preview)
    .mockRejectedValueOnce(new Error("Connection interrupted"))
    .mockResolvedValueOnce({
      outcome: "already_sent",
      recipient: gallery.client_email,
    });
  renderShare();
  fireEvent.click(screen.getByRole("button", { name: "Send gallery email" }));
  await screen.findByRole("alert");
  fireEvent.click(screen.getByRole("button", { name: "Send gallery email" }));
  await screen.findByRole("status");
  expect(
    api.mock.calls.filter(([, body]) => body.action === "preview"),
  ).toHaveLength(1);
  expect(
    api.mock.calls
      .filter(([, body]) => body.action === "send")
      .map(([, body]) => body.email_id),
  ).toEqual([preview.id, preview.id]);
});
