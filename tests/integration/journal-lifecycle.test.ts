import { it, expect, beforeAll, vi } from "vitest";
import { service, anon, resetDb } from "./helpers";
import { listRevisions, restoreRevision } from "@/lib/blog/postRevisions";
import { liveBlogSlugs } from "@/lib/blog/postSlugs";
import { publishBlogDraft } from "@/lib/contentPublishing/publishBlogDraft";

beforeAll(resetDb);
const slug = "journal-fixture-original";
const revised = "journal-fixture-revised";
const posts = "blog_posts";

async function publishOnce() {
  const { data } = await service
    .from("blog_post_drafts")
    .insert({ title: "Journal fixture", body: "Original text", slug, seo_title: "Original title" })
    .select("id, revision")
    .single()
    .throwOnError();
  const args = { client: service, draftId: data!.id, expectedRevision: data!.revision, revalidate: () => {} };
  const published = await publishBlogDraft(args);
  if (published.status !== "published") throw new Error(JSON.stringify(published));
  expect(await publishBlogDraft(args)).toMatchObject({ alreadyPublished: true, postId: published.postId });
  return published.postId;
}

it("restores the original article privately, then reopens both URLs and cleans up after deletion", async () => {
  const id = await publishOnce();
  const names = [slug, revised];
  const { data: original } = await anon.from(posts).select("published_at").eq("id", id).single().throwOnError();
  // PostgreSQL in Docker can be slightly ahead of the application clock.
  await vi.waitFor(() => expect(Date.parse(original!.published_at)).toBeLessThanOrEqual(Date.now()));
  await service.from(posts).update({ body: "Revised", slug: revised }).eq("id", id).throwOnError();
  expect((await liveBlogSlugs(service, names)).get(slug)).toBe(revised);
  const [first] = await listRevisions(service, id);
  await service.from(posts).update({ is_unpublished: true }).eq("id", id).throwOnError();
  await restoreRevision(service, id, first.id);
  expect((await anon.from(posts).select("id").eq("id", id).throwOnError()).data).toEqual([]);
  expect((await liveBlogSlugs(service, names)).size).toBe(0);
  await service.from(posts).update({ is_unpublished: false }).eq("id", id).throwOnError();
  expect((await liveBlogSlugs(service, names)).get(revised)).toBe(slug);
  const { data } = await anon.from(posts).select("*").eq("id", id).single().throwOnError();
  expect(data).toMatchObject({
    slug,
    body: "Original text",
    seo_title: "Original title",
    published_at: original!.published_at,
  });
  await service.from(posts).delete().eq("id", id).throwOnError();
  expect((await liveBlogSlugs(service, names)).size).toBe(0);
  expect((await service.from("journal_health").select("*").eq("post_id", id).throwOnError()).data).toEqual([]);
});
