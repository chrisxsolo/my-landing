// @vitest-environment jsdom
import React from "react";
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { proofingSchema } from "@/lib/galleries/settings";
import type { PublicGallery, PublicPhoto } from "@/lib/galleries/types";
const mocks = vi.hoisted(() => ({ api: vi.fn() }));
vi.mock("@/lib/galleries/client/api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/galleries/client/api")>()),
  galleryApi: mocks.api,
}));
import { GalleryApiError } from "@/lib/galleries/client/api";
import GalleryPage from "@/app/gallery/[slug]/page";
import ClientGallery from "@/app/gallery/ClientGallery";
import GalleriesTab from "@/app/admin/galleries/GalleriesTab";
function gallery(): PublicGallery {
  return {
    proofing: proofingSchema.parse({ favorites_enabled: false }),
    id: "gallery",
    title: "First private gallery",
    slug: "first",
    session_date: null,
    welcome_message: "",
    is_practice: false,
    cover_url: null,
    sets: [
      {
        id: "portraits",
        name: "Portraits",
        gallery_id: "gallery",
        sort_order: 0,
        cover_photo_id: null,
      },
    ],
    downloads_enabled: false,
    individual_downloads: false,
    gallery_downloads: false,
    original_downloads: false,
    web_downloads: false,
    has_download_pin: false,
    require_download_email: false,
  };
}
const photo = (id: string): PublicPhoto => ({
  id,
  filename: `${id}.jpg`,
  width: 100,
  height: 100,
  preview_url: `https://storage.test/${id}`,
  fullscreen_url: `https://storage.test/${id}`,
});
function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}
afterEach(() => {
  cleanup();
  vi.resetAllMocks();
});
describe("gallery route identity", () => {
  it.each(["slug", "preview"])(
    "clears the prior gallery when %s changes",
    async (change) => {
      mocks.api.mockImplementation((path: string) => {
        if (path.includes("/photos"))
          return Promise.resolve({
            photos: [photo("private-first")],
            next: null,
          });
        if (path.includes("/first?") && path.includes("preview=1"))
          return Promise.resolve({ gallery: gallery(), preview: true });
        return Promise.reject(
          new GalleryApiError("Gallery access required", 401),
        );
      });
      const view = render(
        await GalleryPage({
          params: Promise.resolve({ slug: "first" }),
          searchParams: Promise.resolve({ preview: "1" }),
        }),
      );
      await screen.findByRole("button", { name: "Open private-first.jpg" });
      view.rerender(
        await GalleryPage({
          params: Promise.resolve({
            slug: change === "slug" ? "second" : "first",
          }),
          searchParams: Promise.resolve(
            change === "slug" ? { preview: "1" } : {},
          ),
        }),
      );
      await screen.findByRole("heading", { name: "Your photographs await" });
      expect(screen.queryByText("First private gallery")).toBeNull();
      expect(
        screen.queryByRole("button", { name: "Open private-first.jpg" }),
      ).toBeNull();
    },
  );
});
describe("pagination isolation", () => {
  it("discards an old collection page after switching photo sets", async () => {
    const oldPage = deferred<{ photos: PublicPhoto[]; next: number | null }>();
    let oldSignal: AbortSignal | undefined;
    mocks.api.mockImplementation(
      (path: string, _body: unknown, _method: string, signal?: AbortSignal) => {
        if (!path.includes("/photos"))
          return Promise.resolve({ gallery: gallery(), preview: false });
        const params = new URL(path, "http://localhost").searchParams;
        if (params.get("offset") === "60") {
          oldSignal = signal;
          return oldPage.promise;
        }
        return Promise.resolve(
          params.has("set_id")
            ? { photos: [photo("portrait-only")], next: null }
            : { photos: [photo("all-first")], next: 60 },
        );
      },
    );
    render(<ClientGallery slug="first" preview={false} />);
    await screen.findByRole("button", { name: "Open all-first.jpg" });
    fireEvent.click(
      screen.getByRole("button", { name: "Load more photographs" }),
    );
    fireEvent.click(screen.getByRole("button", { name: "Portraits" }));
    await screen.findByRole("button", { name: "Open portrait-only.jpg" });
    expect(oldSignal?.aborted).toBe(true);
    await act(async () => {
      oldPage.resolve({ photos: [photo("stale-all")], next: 120 });
      await oldPage.promise;
    });
    expect(
      screen.queryByRole("button", { name: "Open stale-all.jpg" }),
    ).toBeNull();
    expect(
      screen.queryByRole("button", { name: "Load more photographs" }),
    ).toBeNull();
    expect(
      screen.getByRole("button", { name: "Open portrait-only.jpg" }),
    ).toBeTruthy();
  });
  it("discards client pagination after moving into the practice workspace", async () => {
    const oldPage = deferred<unknown>();
    let oldSignal: AbortSignal | undefined;
    const dashboard = (
      title: string,
      practice: boolean,
      next: number | null,
      photos: number,
    ) => ({
      galleries: [
        {
          id: title,
          title,
          status: "draft",
          client_name: "",
          photo_count: 0,
          storage_bytes: 0,
          is_practice: practice,
        },
      ],
      total: 1,
      next,
      metrics: {
        published: 0,
        draft: 1,
        archived: 0,
        photos,
        storage_bytes: 0,
      },
      recent: [],
      storage_driver: "local",
    });
    mocks.api.mockImplementation(
      (path: string, _body: unknown, _method: string, signal?: AbortSignal) => {
        if (path.includes("/options"))
          return Promise.resolve({
            categories: [],
            clients: [],
            bookings: [],
            inquiries: [],
          });
        const params = new URL(path, "http://localhost").searchParams;
        if (params.has("offset")) {
          oldSignal = signal;
          return oldPage.promise;
        }
        return Promise.resolve(
          params.get("practice") === "true"
            ? dashboard("Practice only", true, null, 7)
            : dashboard("Real client", false, 50, 2),
        );
      },
    );
    const showToast = vi.fn();
    render(<GalleriesTab showToast={showToast} />);
    await screen.findByRole("heading", { name: "Real client" });
    fireEvent.click(
      screen.getByRole("button", { name: "Load more galleries" }),
    );
    fireEvent.click(screen.getByRole("button", { name: "Practice workspace" }));
    await screen.findByRole("heading", { name: "Practice only" });
    expect(oldSignal?.aborted).toBe(true);
    await act(async () => {
      oldPage.resolve(dashboard("Stale client", false, 100, 999));
      await oldPage.promise;
    });
    expect(screen.queryByRole("heading", { name: "Stale client" })).toBeNull();
    expect(screen.queryByText("999")).toBeNull();
    await waitFor(() =>
      expect(
        screen.getByRole("heading", { name: "Practice only" }),
      ).toBeTruthy(),
    );
    expect(showToast).not.toHaveBeenCalled();
  });
});

describe("password correction", () => {
  it("keeps the form available after a wrong password so the next submission can succeed", async () => {
    let accepted = false;
    mocks.api.mockImplementation(
      (path: string, body?: { password: string }) => {
        if (path.includes("/access")) {
          if (body?.password !== "correct password")
            return Promise.reject(
              new GalleryApiError("Incorrect gallery password", 403),
            );
          accepted = true;
          return Promise.resolve({ ok: true });
        }
        if (path.includes("/photos"))
          return Promise.resolve({ photos: [], next: null });
        return accepted
          ? Promise.resolve({ gallery: gallery(), preview: false })
          : Promise.reject(new GalleryApiError("Gallery access required", 401));
      },
    );
    render(<ClientGallery slug="first" preview={false} />);
    const password = await screen.findByLabelText("Gallery password");
    fireEvent.change(password, { target: { value: "wrong password" } });
    fireEvent.click(screen.getByRole("button", { name: "Enter gallery" }));
    await screen.findByText("Incorrect gallery password");
    expect(screen.getByLabelText("Gallery password")).toBeTruthy();
    fireEvent.change(screen.getByLabelText("Gallery password"), {
      target: { value: "correct password" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Enter gallery" }));
    await screen.findByRole("heading", {
      level: 1,
      name: "First private gallery",
    });
    expect(
      mocks.api.mock.calls.filter((call) => call[0].includes("/access")),
    ).toHaveLength(2);
  });
});

describe("partial year filters", () => {
  it("settles the loading state when a raw year changes but the normalized query stays empty", async () => {
    const dashboard = {
      galleries: [
        {
          id: "real",
          title: "Real client",
          status: "draft",
          client_name: "",
          photo_count: 0,
          storage_bytes: 0,
          is_practice: false,
        },
      ],
      total: 1,
      next: null,
      metrics: {
        published: 0,
        draft: 1,
        archived: 0,
        photos: 2,
        storage_bytes: 0,
      },
      recent: [],
      storage_driver: "local",
    };
    mocks.api.mockImplementation((path: string) =>
      Promise.resolve(
        path.includes("/options")
          ? { categories: [], clients: [], bookings: [], inquiries: [] }
          : dashboard,
      ),
    );
    render(<GalleriesTab showToast={vi.fn()} />);
    await screen.findByRole("heading", { name: "Real client" });
    fireEvent.click(screen.getByRole("button", { name: "Filters ＋" }));
    fireEvent.change(screen.getByLabelText("Session year"), {
      target: { value: "2" },
    });
    await waitFor(() =>
      expect(
        mocks.api.mock.calls.filter((call) => !call[0].includes("/options")),
      ).toHaveLength(2),
    );
    await screen.findByRole("heading", { name: "Real client" });
    expect(screen.queryByText("Loading galleries…")).toBeNull();
    const queries = mocks.api.mock.calls.filter(
      (call) => !call[0].includes("/options"),
    );
    expect(
      new URL(queries[1][0], "http://localhost").searchParams.get("year"),
    ).toBe("");
  });
});
