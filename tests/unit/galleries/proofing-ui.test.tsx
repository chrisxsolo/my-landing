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
import { proofingSchema } from "@/lib/galleries/settings";
import type { FavoriteList } from "@/lib/galleries/proofing/types";
import type { AdminGallery } from "@/lib/galleries/types";
const api = vi.hoisted(() => vi.fn());
vi.mock("@/lib/galleries/client/api", async (original) => ({
  ...(await original<typeof import("@/lib/galleries/client/api")>()),
  galleryApi: api,
}));
import { GalleryApiError } from "@/lib/galleries/client/api";
import { useFavorites } from "@/app/gallery/favorites/useFavorites";
import FavoritesPanel from "@/app/gallery/favorites/FavoritesPanel";
import FavoriteCollection from "@/app/gallery/favorites/FavoriteCollection";
import FavoriteThumbnail from "@/app/gallery/favorites/FavoriteThumbnail";
import FavoriteReviewPanel from "@/app/admin/galleries/proofing/FavoriteReviewPanel";
const url = (path: string) => `/api/galleries/test${path}`;
const settings = proofingSchema.parse({
  enabled: true,
  selection_mode: "exact",
  selection_limit: 2,
});
const list: FavoriteList = {
  id: "list",
  gallery_id: "gallery",
  name: "Album favorites",
  email: "",
  status: "draft",
  locked: false,
  submitted_at: null,
  reviewed_at: null,
  revision: 1,
  created_at: "",
  updated_at: "",
  items: [
    {
      photo_id: "one",
      filename: "one.jpg",
      note: "Crop please",
      preview_url: "/one.jpg",
      available: true,
    },
  ],
};
function Harness({ enabled = true }: { enabled?: boolean }) {
  const f = useFavorites(url, enabled);
  return (
    <>
      <FavoritesPanel
        favorites={f}
        only={false}
        setOnly={() => {}}
        preview={!enabled}
      />
      <button
        disabled={f.busy}
        onClick={() => void f.write({ action: "set_photo", photo_id: "two" })}
      >
        Add second
      </button>
      <FavoriteCollection favorites={f} url={url} />
    </>
  );
}
afterEach(() => {
  cleanup();
  vi.resetAllMocks();
});
describe("browser-owned favorite lists", () => {
  it("restores saved favorites and notes from the server on a fresh mount", async () => {
    api.mockResolvedValue({ lists: [list], settings });
    const first = render(<Harness />);
    await screen.findByText("1 of 2");
    expect(
      (
        screen.getByRole("textbox", {
          name: "Note for one.jpg",
        }) as HTMLTextAreaElement
      ).value,
    ).toBe("Crop please");
    first.unmount();
    render(<Harness />);
    await screen.findByText("1 of 2");
    expect(
      screen.getByRole("option", { name: "Album favorites (1)" }),
    ).toBeTruthy();
    expect(api).toHaveBeenCalledTimes(2);
  });
  it("refreshes a 409 without replaying an edit and exposes the new locked state", async () => {
    api
      .mockResolvedValueOnce({ lists: [list], settings })
      .mockRejectedValueOnce(
        new GalleryApiError("This list changed elsewhere.", 409),
      )
      .mockResolvedValueOnce({
        lists: [{ ...list, revision: 3, locked: true }],
        settings,
      });
    render(<Harness />);
    await screen.findByText("1 of 2");
    fireEvent.click(screen.getByRole("button", { name: "Add second" }));
    await screen.findByText("This list is locked by your photographer.");
    expect(screen.getByRole("alert").textContent).toContain(
      "The latest list is shown",
    );
    expect(
      (screen.getByRole("button", { name: "Rename" }) as HTMLButtonElement)
        .disabled,
    ).toBe(true);
    expect(
      (
        screen.getByRole("textbox", {
          name: "Note for one.jpg",
        }) as HTMLTextAreaElement
      ).disabled,
    ).toBe(true);
    expect(api).toHaveBeenCalledTimes(3);
    expect(api.mock.calls[1][1]).toEqual({
      action: "set_photo",
      photo_id: "two",
      expected_revision: 1,
    });
  });
  it("requires the exact count before opening submission confirmation", async () => {
    const second = {
      photo_id: "two",
      filename: "two.jpg",
      note: "",
      preview_url: "/two.jpg",
      available: true,
    };
    api
      .mockResolvedValueOnce({ lists: [list], settings })
      .mockResolvedValueOnce({
        list: { ...list, revision: 2, items: [...list.items, second] },
      });
    render(<Harness />);
    await screen.findByText("1 of 2");
    expect(
      (
        screen.getByRole("button", {
          name: "Submit selections",
        }) as HTMLButtonElement
      ).disabled,
    ).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: "Add second" }));
    await screen.findByText("2 of 2");
    fireEvent.click(screen.getByRole("button", { name: "Submit selections" }));
    expect(
      screen.getByRole("dialog", { name: "Submit your selections?" }),
    ).toBeTruthy();
    expect(api).toHaveBeenCalledTimes(2);
  });
  it("allows unavailable items to be removed and blocks their submission", async () => {
    api.mockResolvedValue({
      lists: [
        {
          ...list,
          items: [
            {
              ...list.items[0],
              available: false,
              filename: "",
              preview_url: null,
            },
          ],
        },
      ],
      settings,
    });
    render(<Harness />);
    await screen.findByText("1 of 2");
    expect(
      (screen.getByRole("button", { name: "Remove" }) as HTMLButtonElement)
        .disabled,
    ).toBe(false);
    expect(
      (
        screen.getByRole("button", {
          name: "Submit selections",
        }) as HTMLButtonElement
      ).disabled,
    ).toBe(true);
  });
  it("does not load or mutate client favorites in admin preview", async () => {
    render(<Harness enabled={false} />);
    expect(
      screen.getByText(/Admin preview does not save client selections/),
    ).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Add second" }));
    await waitFor(() => expect(api).not.toHaveBeenCalled());
  });
});
describe("admin favorites review", () => {
  it("retains exports but hides mutations on archived galleries", async () => {
    api.mockResolvedValue({
      lists: [{ ...list, status: "submitted" }],
      settings,
    });
    render(
      <FavoriteReviewPanel
        gallery={
          { id: "gallery", slug: "test", status: "archived" } as AdminGallery
        }
        showToast={() => {}}
      />,
    );
    await screen.findByText("Album favorites");
    expect(screen.queryByRole("button", { name: "Lock list" })).toBeNull();
    expect(
      screen.queryByRole("button", { name: "Create gallery set" }),
    ).toBeNull();
    expect(
      screen
        .getByRole("link", { name: "Exact filenames ↓" })
        .getAttribute("href"),
    ).toContain("format=filenames");
    expect(screen.getByText("Crop please")).toBeTruthy();
  });
});

describe("favorite media redaction", () => {
  it("removes a previously visible thumbnail when a refreshed list marks it unavailable", () => {
    const item = list.items[0];
    const view = render(<FavoriteThumbnail item={item} photoUrl="/photo" />);
    expect(screen.getByRole("img", { name: "one.jpg" })).toBeTruthy();
    view.rerender(
      <FavoriteThumbnail
        item={{ ...item, available: false, filename: "", preview_url: null }}
        photoUrl="/photo"
      />,
    );
    expect(screen.queryByRole("img")).toBeNull();
    expect(screen.getByText("Photograph no longer available")).toBeTruthy();
    expect(api).not.toHaveBeenCalled();
  });
});

describe("favorite thumbnail recovery", () => {
  it("requests a fresh signed URL after an image error without opening the photograph", async () => {
    api.mockResolvedValue({ preview_url: "/renewed.jpg" });
    const open = vi.fn();
    render(
      <FavoriteThumbnail item={list.items[0]} photoUrl="/photo" open={open} />,
    );
    fireEvent.error(screen.getByRole("img", { name: "one.jpg" }));
    const retry = screen.getByRole("button", {
      name: "Retry one.jpg thumbnail",
    });
    expect(
      retry.closest("button")?.parentElement?.closest("button"),
    ).toBeNull();
    fireEvent.click(retry);
    const image = await screen.findByRole("img", { name: "one.jpg" });
    expect(image.getAttribute("src")).toBe("/renewed.jpg");
    expect(api).toHaveBeenCalledTimes(1);
    expect(open).not.toHaveBeenCalled();
  });
  it("can retry a failed authorized photo request", async () => {
    api
      .mockRejectedValueOnce(new Error("Temporary connection failure"))
      .mockResolvedValueOnce({ preview_url: "/recovered.jpg" });
    render(
      <FavoriteThumbnail
        item={{ ...list.items[0], preview_url: null }}
        photoUrl="/photo"
      />,
    );
    await screen.findByText("Temporary connection failure");
    fireEvent.click(
      screen.getByRole("button", { name: "Retry one.jpg thumbnail" }),
    );
    const image = await screen.findByRole("img", { name: "one.jpg" });
    expect(image.getAttribute("src")).toBe("/recovered.jpg");
    expect(api).toHaveBeenCalledTimes(2);
  });
});

describe("first-click favorites", () => {
  it("creates a default list and saves the first heart without a setup dialog", async () => {
    const empty = { ...list, name: "My favorites", items: [] };
    api
      .mockResolvedValueOnce({ lists: [], settings })
      .mockResolvedValueOnce({ list: empty })
      .mockResolvedValueOnce({
        list: { ...empty, revision: 2, items: list.items },
      });
    render(<Harness />);
    await screen.findByText(/Tap the heart on any photograph/);
    fireEvent.click(screen.getByRole("button", { name: "Add second" }));
    await screen.findByText("1 of 2");
    expect(api.mock.calls[1].slice(0, 3)).toEqual([
      url("/favorites"),
      { name: "My favorites" },
      "POST",
    ]);
    expect(api.mock.calls[2].slice(0, 3)).toEqual([
      url("/favorites/list"),
      { action: "set_photo", photo_id: "two", expected_revision: 1 },
      "PATCH",
    ]);
  });
});
