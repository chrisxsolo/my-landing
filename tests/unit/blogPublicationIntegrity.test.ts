import { beforeEach, describe, expect, it, vi } from "vitest";
import { fakeSupabase, manyRows, type FakeSupabase } from "./support/fakeSupabase";
import { getBlogPostSummaries, getBlogPostBySlug, getBlogPostSummariesForCategory } from "@/lib/professionalData";
import { deleteDraft, parseDraftFields, updateDraft } from "@/lib/contentPublishing/blogDrafts";
import { publishBlogDraft } from "@/lib/contentPublishing/publishBlogDraft";
import { sweepPendingRefreshes } from "@/lib/contentPublishing/worker";
import { missingBlogLinks } from "@/lib/contentEngine/relatedPosts";

let fake: FakeSupabase;
vi.mock("@/lib/supabaseServer", () => ({ createSupabaseServerClient: () => fake.client }));
vi.mock("@/lib/publicContentCache", () => ({ cachePublicContent: (fn: unknown) => fn, PUBLIC_CONTENT_CACHE_TAG: "test" }));
const post = { slug: "live", id: 1, is_unpublished: false, sites: ["professional","family-photography"], published_at: "2020-01-01" };
const draft = { id: "a", title: "Title", body: "Body", slug: "draft", status: "draft", revision: 3, images: [] };
beforeEach(() => {
  fake = fakeSupabase({
    blog_posts: [post, { ...post, slug: "hidden", id: 2, is_unpublished: true }, { ...post, slug: "later", id: 3, published_at: "2100-01-01" }],
    blog_post_slugs: [{ slug: "first", post_id: 1 }, { slug: "old", post_id: 2 }, { slug: "live", post_id: 1 }],
  });
});

describe("public visibility and URL history", () => {
  it("omits hidden and future entries in service-role reads", async () => {
    expect(await getBlogPostBySlug("professional", "hidden")).toBeNull();
    expect(await getBlogPostSummaries("professional")).toEqual([post]);
    expect(await getBlogPostSummariesForCategory("family-photography")).toEqual([post]);
  });
  it("includes articles beyond the 1000 row database cap", async () => {
    fake.tables.blog_posts = manyRows(1001, (i) => ({ ...post, id: i, slug: String(i) }));
    expect(await getBlogPostSummaries("professional")).toHaveLength(1001);
  });
  it("does not cache a database failure as a 404", async () => {
    fake = fakeSupabase({}, { failRead: { table: "blog_posts" } });
    await expect(getBlogPostBySlug("professional", "live")).rejects.toThrow();
  });
  it("resolves only old slugs of posts currently live, never a self-loop", async () => {
    const { getBlogRedirect } = await import("@/lib/blog/postRedirects");
    expect(await getBlogRedirect("first")).toBe("live");
    expect(await getBlogRedirect("live")).toBeNull();
    expect(await getBlogRedirect("old")).toBeNull();
    expect(await getBlogRedirect("absent")).toBeNull();
  });
  it("flags hidden and future article links but accepts a live redirect", async () => {
    expect(await missingBlogLinks(fake.client, "[a](/blog/hidden) [b](/blog/later) [c](/blog/first)"))
      .toEqual(["/blog/hidden","/blog/later"]);
  });
});

describe("draft and worker safeguards", () => {
  it("accepts curated categories and a manual title while retaining the professional site", () => {
    expect(parseDraftFields({ sites: ["family-photography"], seo_title: " Custom " }, "a"))
      .toEqual({ sites: ["professional","family-photography"], seo_title: "Custom" });
    expect(() => parseDraftFields({ sites: ["unknown"] }, "a")).toThrow();
  });
  it("does not cancel a schedule when saving an unchanged draft", async () => {
    fake = fakeSupabase({ blog_post_drafts: [draft], publication_schedules: [{ state: "queued", blog_draft_id: "a", source_revision: 3 }] });
    expect(await updateDraft(fake.client, "a", { title: "Title", images: [] }, 3)).toMatchObject({ outcome: "saved", scheduleCancelled: false });
    expect(fake.ops).toEqual([]);
  });
  it("rejects a stale publish before touching any storage", async () => {
    fake = fakeSupabase({ blog_post_drafts: [draft] });
    const outcome = await publishBlogDraft({ client: fake.client, draftId: "a", expectedRevision: 2, revalidate: () => {} });
    expect(outcome.status).toBe("blocked");
  });
  it("stops a delete that races a publication before attempting to delete files", async () => {
    fake = fakeSupabase({ blog_post_drafts: [{ ...draft }] }, { beforeWrite: () => { fake.tables.blog_post_drafts[0].status = "published"; } });
    await expect(deleteDraft(fake.client, "a")).rejects.toThrow(/changed/);
    expect(fake.tables.blog_post_drafts).toHaveLength(1);
  });
  it("does not mark a transient schedule read failure as a permanent block", async () => {
    fake = fakeSupabase({ blog_post_drafts: [draft] }, { failRead: { table: "publication_schedules" } });
    await expect(publishBlogDraft({ client: fake.client, draftId: "a", schedule: { id:"s", claimToken:"t" }, revalidate: () => {} }))
      .rejects.toThrow(/timeout/);
  });
  it("surfaces a failed write when acknowledging a cache sweep", async () => {
    fake = fakeSupabase({ publication_schedules: [{ id: "s", state: "published", refresh_pending: true, refresh_paths: ["/blog"] }] },
      { failWrite: { table: "publication_schedules" } });
    await expect(sweepPendingRefreshes(fake.client, { tag: () => {}, path: () => {} })).rejects.toThrow(/write failed/);
  });
});

it("does not sign or load an entire draft list once per slug", async () => {
  const { takenDraftSlugs } = await import("@/lib/contentPublishing/blogDrafts");
  const result = await takenDraftSlugs(fake.client, ["first", "unused", "old", "live"]);
  expect([...result]).toEqual(["first", "old", "live"]);
  expect(fake.reads).toHaveLength(1);
});

it("accepts legacy site membership without disclosing an explicitly different site", async () => {
  fake.tables.blog_posts = [
    { ...post, sites: null, category: "professional" },
    { ...post, id: 2, slug: "legacy", sites: ["journal"], category: "professional" },
  ];
  expect((await getBlogPostSummaries("professional")).map(p => p.slug)).toEqual(["live"]);
  expect(await getBlogPostBySlug("professional", "legacy")).toBeNull();
});

it("checks a reviewed draft in the transactional RPC and reports each refresh failure", async () => {
  fake = fakeSupabase({ blog_post_drafts: [draft] }, { rpc: {
    publish_reviewed_blog_post_draft: args => {
      if (args.p_expected_revision !== 3 || args.p_draft_id !== draft.id) throw new Error("Missing revision fence");
      return { post_id: 123, slug: "draft", already_published: false };
    },
  } });
  const error = vi.spyOn(console, "error").mockImplementation(() => {});
  try {
    const result = await publishBlogDraft({ client: fake.client, draftId: "a", expectedRevision: 3,
      revalidate: path => { if (path === "/blog") throw new Error("transient"); } });
    expect(result).toMatchObject({ status: "published", postId: 123, revalidationFailures: ["/blog"] });
  } finally { error.mockRestore(); }
});
