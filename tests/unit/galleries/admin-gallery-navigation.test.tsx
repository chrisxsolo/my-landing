// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({ api: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock("@/lib/galleries/client/api", async (original) => ({
  ...await original<typeof import("@/lib/galleries/client/api")>(),
  galleryApi: mocks.api,
}));
vi.mock("@/app/admin/galleries/EditorTabs", () => ({ default: () => null }));
import GalleryEditorPage from "@/app/admin/galleries/[id]/page";
afterEach(() => { cleanup(); vi.resetAllMocks(); });
it("clears the previous gallery and its actions while navigating to another gallery", async () => {
  mocks.api.mockResolvedValueOnce({
    gallery: { id: "first", title: "First collection", status: "draft", slug: "first" },
    sets: [], activity: [],
  }).mockImplementation(() => new Promise(() => {}));
  const view = render(await GalleryEditorPage({ params: Promise.resolve({ id: "first" }) }));
  await screen.findByRole("heading", { name: "First collection" });
  view.rerender(await GalleryEditorPage({ params: Promise.resolve({ id: "second" }) }));
  expect(screen.queryByRole("heading", { name: "First collection" })).toBeNull();
  expect(screen.queryByRole("button", { name: "Publish gallery" })).toBeNull();
  expect(screen.getByRole("status").textContent).toContain("Opening gallery");
});
