// @vitest-environment jsdom
import { afterEach, expect, it } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { GalleryGuidance } from "@/app/gallery/GalleryGuidance";

afterEach(cleanup);

it("explains available sizes, phone saving and the actual gallery deadline", () => {
  render(<GalleryGuidance gallery={{ downloads_enabled: true, original_downloads: true, web_downloads: true, expires_at: "2027-05-16T19:00:00Z" }} />);
  expect(screen.getByText(/Web size/).textContent).toContain("sharing");
  expect(screen.getByText(/Original/).textContent).toContain("printing");
  expect(screen.getByText(/May 16, 2027/)).toBeTruthy();
  expect(screen.getByText(/Files → Downloads/)).toBeTruthy();
});

it("does not offer disabled download sizes or invent a gallery deadline", () => {
  render(<GalleryGuidance gallery={{ downloads_enabled: false, original_downloads: true, web_downloads: true, expires_at: null }} />);
  expect(screen.queryByText(/Web size/)).toBeNull();
  expect(screen.queryByText(/Original/)).toBeNull();
  expect(screen.queryByText(/Save your photographs before/)).toBeNull();
});
