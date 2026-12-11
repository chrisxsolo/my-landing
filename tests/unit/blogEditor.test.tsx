// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import BlogTab from "@/app/admin/BlogTab";
import { parseJournalEntry } from "@/app/admin/blog/blogFormHelpers";
import { uploadToSignedTarget } from "@/lib/adminSignedUpload";

vi.mock("@/lib/adminSignedUpload", () => ({ uploadToSignedTarget: vi.fn() }));
vi.mock("@/lib/uploadImage", () => ({ uploadImage: vi.fn() }));

const post = {
  id: 42, title: "Stanford graduation", slug: "campus", body: "Portraits at sunset.", published_at: "2024-05-06T14:36:45.432Z",
  sites: ["professional", "portraits"], category: "journal", seo_title: "Campus guide",
  cover_image_url: "https://test/cover.jpg", cover_image_alt: "Stone arch",
  extra_image_urls: ["https://test/a.jpg"], extra_image_alts: ["At sunset"], meta_description: "Approved",
};
const draft = { ...post, id: "private", slug: "private", status: "draft", revision: 9, updated_at: post.published_at,
  images: [{ path: "private/cover.jpg", alt: "Old cover" }, { path: "private/a.jpg", alt: "At sunset" }],
  previewUrls: [null, "https://test/sign/a?token=SECRET"], schedule: null, incomplete: null };
const writes: { path: string; method: string; body: Record<string, unknown> }[] = [];
const api = async (path: string, options?: RequestInit) => {
  if (path === "/api/admin/journal-review") return Response.json({ posts: [post], guides: [] });
  if (!options?.method) return Response.json(path.endsWith("blog-posts") ? { posts: [post] } : { drafts: [draft] });
  const body = JSON.parse(String(options.body));
  writes.push({ path, method: options.method, body });
  if (path.endsWith("/publish")) return Response.json({ slug: "private", postId: 5, revalidationFailures: [] });
  if (path.includes("blog-drafts")) return Response.json({ draft: { ...draft, ...body, revision: 10 } });
  return Response.json({ id: 123, ok: true, updates: body.updates });
};

beforeEach(() => {
  vi.stubGlobal("fetch", vi.fn(api));
  vi.stubGlobal("confirm", () => true);
  window.scrollTo = vi.fn();
  URL.createObjectURL = (file) => "blob:" + (file as File).name;
  URL.revokeObjectURL = vi.fn();
  window.history.replaceState(null, "", "/admin?tab=blog");
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); vi.restoreAllMocks(); sessionStorage.clear(); writes.length = 0; });
function mount() { return render(<BlogTab showToast={vi.fn()} />); }
function input(name: string, value: string) { fireEvent.change(screen.getByLabelText(name), { target: { value } }); }
function click(name: string) { fireEvent.click(screen.getByRole("button", { name })); }

it("pastes a local publication time and preserves dates in the story", () => {
  expect(parseJournalEntry("\nGolden hour\nMay 7, 2025 · 3:45 PM\n\nMay 9, 2025 was rainy."))
    .toEqual({ title: "Golden hour", body: "May 9, 2025 was rainy.", slug: "golden-hour", published_at: "2025-05-07T15:45" });
  expect(parseJournalEntry("Sunset\n\nIt rained on May 7, 2025.").body).toBe("It rained on May 7, 2025.");
});

it("edits via deep link without changing the URL, date, approved metadata or archive tags", async () => {
  window.history.replaceState(null, "", "/admin?tab=blog&post=42");
  mount();
  await screen.findByDisplayValue(post.title);
  input("Title", "Stanford portraits");
  expect((screen.getByLabelText("Slug (URL)") as HTMLInputElement).value).toBe("campus");
  click("Update post");
  await waitFor(() => expect(writes[0]?.body).toEqual({ id: 42, updates: { title: "Stanford portraits" } }));
});

it("restores text on reload, protects manually assigned slugs and clears recovery on save", async () => {
  const view = mount();
  input("Title", "Coast"); input("Slug (URL)", "shore"); input("Title", "Coast guide"); input("Body", "## Portraits");
  view.unmount();
  mount();
  fireEvent.click(await screen.findByRole("button", { name: "Restore text" }));
  expect(screen.getByDisplayValue("shore")).toBeTruthy();
  click("Mobile preview");
  expect(screen.getByRole("heading", { name: "Portraits" })).toBeTruthy();
  click("Save draft");
  await waitFor(() => expect(sessionStorage.length).toBe(0));
  expect(writes.filter(w => w.method === "POST")).toHaveLength(1);
});

it("keeps missing previews, image order and alt text when removing a mixed-gallery upload", async () => {
  vi.mocked(uploadToSignedTarget).mockImplementation(async (_, id, file) => ({ bucket: "blog-drafts", path: id + "/" + file.name }));
  mount();
  fireEvent.click(await screen.findByRole("button", { name: "Edit draft" }));
  await screen.findByDisplayValue("At sunset");
  const files = ["first.jpg", "second.jpg"].map(name => new File(["img"], name, { type: "image/jpeg" }));
  fireEvent.change(screen.getByLabelText("Add gallery photos"), { target: { files } });
  click("Remove gallery photo 2"); input("Gallery photo 2 alt text", "Manual alt");
  expect(JSON.stringify(sessionStorage)).not.toContain("SECRET");
  click("Save draft");
  await waitFor(() => expect(writes[0]?.body.images).toEqual([...draft.images, { path: "private/second.jpg", alt: "Manual alt" }]));
});

it("duplicates an article privately with its existing public photos and manual metadata", async () => {
  mount();
  fireEvent.click(await screen.findByRole("button", { name: "Duplicate as draft" }));
  await waitFor(() => expect(writes).toHaveLength(2));
  expect(writes.map(w => w.path)).toEqual(["/api/admin/blog-drafts", "/api/admin/blog-drafts/private"]);
  expect(writes[0].body).toMatchObject({ seo_title: "Campus guide", meta_description: "Approved", slug: "campus-copy" });
  expect(writes[1].body.images).toEqual([{ url: post.cover_image_url, alt: "Stone arch" }, { url: "https://test/a.jpg", alt: "At sunset" }]);
});

it("filters the library and unpublishes without deleting the original", async () => {
  mount();
  await screen.findByRole("button", { name: "Unpublish" });
  input("Search posts", "coast");
  expect(screen.queryByRole("button", { name: "Unpublish" })).toBeNull();
  input("Search posts", "stanford");
  click("Unpublish");
  await waitFor(() => expect(writes[0]).toEqual({ path: "/api/admin/blog-posts", method: "PATCH", body: { id: 42, updates: { is_unpublished: true } } }));
});

it("keeps a retry on the original draft when a private upload fails", async () => {
  vi.mocked(uploadToSignedTarget).mockRejectedValueOnce(new Error("offline")).mockResolvedValueOnce({ bucket: "blog-drafts", path: "private/file.jpg" });
  const showToast = vi.fn();
  render(<BlogTab showToast={showToast} />);
  input("Title", "A draft");
  const file = new File(["img"], "file.jpg", { type: "image/jpeg" });
  fireEvent.change(screen.getByLabelText("Choose cover"), { target: { files: [file] } });
  click("Save draft");
  await waitFor(() => expect(showToast).toHaveBeenCalledWith("offline", false));
  expect(screen.getByDisplayValue("A draft")).toBeTruthy();
  click("Save draft");
  await waitFor(() => expect(writes[1]?.body.images).toEqual([{ path: "private/file.jpg", alt: "" }]));
  expect(writes.filter(w => w.method === "POST")).toHaveLength(1);
});

it("keeps the publish lock after draft save until the publish response arrives", async () => {
  let release!: () => void;
  const hold = new Promise<void>(resolve => { release = resolve; });
  vi.stubGlobal("fetch", vi.fn(async (path: string, init?: RequestInit) => {
    const result = await api(path, init);
    if (path.endsWith("/publish")) await hold;
    return result;
  }));
  mount();
  fireEvent.click(await screen.findByRole("button", { name: "Edit draft" }));
  input("Body", "Edited copy.");
  const publish = within(screen.getByRole("region", { name: "Article editor" })).getByRole("button", { name: "Publish now" });
  fireEvent.click(publish);
  await waitFor(() => expect(writes[1]?.path).toBe("/api/admin/blog-drafts/private/publish"));
  expect(writes[1].body).toEqual({ revision: 10 });
  expect(screen.getByRole("button", { name: "Save draft" }).matches(":disabled")).toBe(true);
  fireEvent.click(publish);
  release();
  await waitFor(() => expect(screen.getByText("New blog post")).toBeTruthy());
  expect(writes.filter(w => w.path.endsWith("publish"))).toHaveLength(1);
});

it("uses a typed confirmation before bulk publishing private drafts", async () => {
  mount();
  fireEvent.click(await screen.findByLabelText("Select all 1 visible drafts"));
  click("Publish drafts (1)");
  const confirm = screen.getByRole("button", { name: "Confirm publish drafts" });
  expect(confirm.matches(":disabled")).toBe(true);
  input("Type PUBLISH to confirm", "PUBLISH");
  fireEvent.click(confirm);
  await waitFor(() => expect(writes[0]).toEqual({ path: "/api/admin/blog-drafts/private/publish", method: "POST", body: { revision: 9 } }));
});

it("appends editable templates and saves the selected archive and SEO title", async () => {
  mount();
  input("Title", "A guide");
  input("Body", "Existing paragraph.");
  input("Append an outline", "Proposal guide");
  input("SEO title (optional)", "Coastal proposals");
  fireEvent.click(screen.getByLabelText("Couples"));
  click("Save draft");
  await waitFor(() => expect(writes[0].body).toMatchObject({ seo_title: "Coastal proposals", sites: ["professional", "couples-photography"] }));
  expect(writes[0].body.body).toMatch(/^Existing paragraph\.\n\n## Picking/);
});

it("never publishes original photo bytes when a browser cannot strip metadata", async () => {
  const { uploadImage } = await import("@/lib/uploadImage");
  const showToast = vi.fn();
  render(<BlogTab showToast={showToast} />);
  input("Title", "Private metadata");
  input("Body", "Story");
  const file = new File(["not a photograph"], "broken.jpg", { type: "image/jpeg" });
  fireEvent.change(screen.getByLabelText("Choose cover"), { target: { files: [file] } });
  click("Publish now");
  await waitFor(() => expect(showToast).toHaveBeenCalledWith(expect.any(String), false));
  expect(uploadImage).not.toHaveBeenCalled();
  expect(writes).toHaveLength(0);
});

it("schedules a new article against the saved revision and avoids redundant text updates", async () => {
  mount();
  input("Title", "Test scheduling");
  input("Body", "Story");
  const editor = within(screen.getByRole("region", { name: "Article editor" }));
  fireEvent.click(editor.getByRole("button", { name: "Schedule…" }));
  click("Confirm schedule");
  await waitFor(() => expect(writes[1]).toMatchObject({
    path: "/api/admin/publication-schedules", method: "POST",
    body: { expectedRevision: 10, target: { kind: "blog_draft", id: "private" } },
  }));
  expect(writes[0].path).toBe("/api/admin/blog-drafts");
});

it("keeps an unfinished photo upload ineligible for bulk publishing", async () => {
  vi.mocked(uploadToSignedTarget).mockRejectedValueOnce(new Error("offline"));
  mount();
  input("Title", "Title");
  input("Body", "Complete article but no photo yet");
  const file = new File(["img"], "file.jpg", { type: "image/jpeg" });
  fireEvent.change(screen.getByLabelText("Choose cover"), { target: { files: [file] } });
  click("Save draft");
  await waitFor(() => expect(writes.length).toBe(1));
  expect(writes[0].body.title).toBe("");
  expect(writes[0].body.body).toBe("Complete article but no photo yet");
});
