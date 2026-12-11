import { BLOG_SLUG_PATTERN, liveBlogSlugs } from "@/lib/blog/postSlugs";
import { createSupabaseServerClient } from "@/lib/supabaseServer";
import { cachePublicContent } from "@/lib/publicContentCache";

export const getBlogRedirect = cachePublicContent(async (slug: string): Promise<string | null> => {
  if (!BLOG_SLUG_PATTERN.test(slug)) return null;
  const target = (await liveBlogSlugs(createSupabaseServerClient(), [slug])).get(slug);
  return target && target !== slug ? target : null;
}, ["blog-redirects"]);
