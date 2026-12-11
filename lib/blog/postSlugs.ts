import type { SupabaseClient } from "@supabase/supabase-js";
export const BLOG_SLUGS_TABLE = "blog_post_slugs";
export const BLOG_SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const POSTS = "blog_posts";

// A missing sites array is the legacy representation. Once set, only explicit
// membership counts, so an old category cannot leak a cross-site article.
export function isSitePost(post: { sites?: string[] | null; category?: string | null }, site = "professional") {
  return post.sites?.length ? post.sites.includes(site) : post.category === site;
}

// Old URLs and current slugs share one unique namespace. Resolve them directly
// to the latest public row, never to another redirect or a draft snapshot.
export async function liveBlogSlugs(client: SupabaseClient, slugs: string[]): Promise<Map<string, string>> {
  const { data: names, error } = await client.from(BLOG_SLUGS_TABLE).select("slug,post_id").in("slug", slugs);
  if (error) throw new Error(`Could not read article URLs: ${error.message}`);
  if (!names?.length) return new Map();
  const { data: posts, error: readError } = await client.from(POSTS).select("id,slug,sites,category")
    .in("id", names.map(n => n.post_id)).eq("is_unpublished", false).lte("published_at", new Date().toISOString());
  if (readError) throw new Error(`Could not check articles: ${readError.message}`);
  const targets = new Map((posts ?? []).filter(p => isSitePost(p) && BLOG_SLUG_PATTERN.test(p.slug)).map(p => [p.id, p.slug]));
  return new Map(names.flatMap(n => targets.has(n.post_id) ? [[n.slug, targets.get(n.post_id)]] : []));
}
