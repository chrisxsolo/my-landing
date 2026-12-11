// @vitest-environment jsdom
import React from "react";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import type { AdminGallery } from "@/lib/galleries/types";
import { GalleryDashboardCard } from "@/app/admin/galleries/GalleryDashboardCard";
afterEach(cleanup);
it("opens preview and client profile and copies the public gallery URL", async () => {
  const writeText = vi.fn().mockResolvedValue(undefined);
  Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText } });
  const gallery = { id: "a", title: "Portraits", slug: "portraits", status: "published", client_email: "client@example.test" } as AdminGallery;
  render(<GalleryDashboardCard gallery={gallery} checkedAt={Date.now()} checked={false} disabled={false} onSelect={vi.fn()} showToast={vi.fn()} />);
  expect(screen.getByRole("link", { name: "Preview" }).getAttribute("href")).toBe("/gallery/portraits?preview=1");
  expect(screen.getByRole("link", { name: "Open client" }).getAttribute("href")).toContain("client=client%40example.test");
  fireEvent.click(screen.getByRole("button", { name: "Copy client link" }));
  await waitFor(() => expect(writeText).toHaveBeenCalledWith(`${window.location.origin}/gallery/portraits`));
});
it("does not offer a client link for an expired published gallery", () => {
  const gallery = { id:'expired', title:'Expired', slug:'expired', status:'published', expires_at:'2026-12-10T00:00:00Z' } as AdminGallery;
  render(<GalleryDashboardCard gallery={gallery} checkedAt={Date.parse('2026-12-10T00:00:00Z')} checked={false} disabled={false} onSelect={vi.fn()} showToast={vi.fn()} />);
  expect(screen.queryByRole('button', { name:'Copy client link' })).toBeNull();
  expect(screen.getByText('Expired', { selector:'span' })).toBeTruthy();
});
