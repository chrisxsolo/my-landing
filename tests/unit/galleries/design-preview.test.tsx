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
import { designSchema, proofingSchema } from "@/lib/galleries/settings";
import type { AdminGallery } from "@/lib/galleries/types";
const api = vi.hoisted(() => vi.fn());
vi.mock("@/lib/galleries/client/api", async (original) => ({
  ...(await original<typeof import("@/lib/galleries/client/api")>()),
  galleryApi: api,
}));
vi.mock("@/app/admin/galleries/PresetPanel", () => ({ default: () => null }));
import DesignPanel from "@/app/admin/galleries/DesignPanel";
import ClientGallery from "@/app/gallery/ClientGallery";
const design = designSchema.parse({});
const draft = designSchema.parse({ cover_style: "split", layout: "uniform" });
const gallery = {
  id: "gallery",
  slug: "test",
  title: "Test gallery",
  design,
  proofing: proofingSchema.parse({}),
  sets: [],
  cover_url: "/actual-gallery-photo.jpg",
};
afterEach(() => {
  cleanup();
  vi.resetAllMocks();
});
it("previews unsaved changes in the actual gallery without saving them", async () => {
  render(
    <DesignPanel
      gallery={gallery as unknown as AdminGallery}
      onSave={vi.fn()}
      showToast={vi.fn()}
    />,
  );
  fireEvent.change(screen.getByLabelText("Cover style"), {
    target: { value: "split" },
  });
  await waitFor(() => {
    const frame = screen.getByTitle(
      "Gallery design preview",
    ) as HTMLIFrameElement;
    expect(
      JSON.parse(new URL(frame.src).searchParams.get("design")!).cover_style,
    ).toBe("split");
  });
  fireEvent.click(screen.getByRole("button", { name: "Mobile" }));
  expect(
    (screen.getByTitle("Gallery design preview") as HTMLIFrameElement).style
      .width,
  ).toBe("390px");
  expect(api).not.toHaveBeenCalled();
});
it.each([true, false])(
  "applies draft design only to authorized admin preview (%s)",
  async (preview) => {
    api.mockImplementation(async (path: string) => {
      if (path.includes("/photos"))
        return {
          photos: [
            {
              id: "photo",
              filename: "portrait.jpg",
              preview_url: "/portrait.jpg",
              fullscreen_url: "/portrait.jpg",
              width: 400,
              height: 600,
            },
          ],
          next: null,
        };
      if (path.includes("/favorites"))
        return { lists: [], settings: proofingSchema.parse({}) };
      return { gallery, preview };
    });
    render(<ClientGallery slug="test" preview={true} draftDesign={draft} />);
    await screen.findByRole("button", { name: "Open portrait.jpg" });
    expect(screen.getByRole("main").getAttribute("data-layout")).toBe(
      preview ? "uniform" : "masonry",
    );
    expect(
      screen
        .getByRole("region", { name: "Gallery cover" })
        .getAttribute("data-style"),
    ).toBe(preview ? "split" : "fullscreen");
    const heart = screen.getByRole("button", {
      name: "Add portrait.jpg to favorites",
    }) as HTMLButtonElement;
    await waitFor(() => expect(heart.disabled).toBe(preview));
    if (preview)
      expect(api.mock.calls.some(([path]) => path.includes("/favorites"))).toBe(
        false,
      );
  },
);
