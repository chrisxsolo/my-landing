import type { BlogPostSummary } from "@/lib/professionalData";
import type { PostCategory } from "@/lib/blog/postCategories";
import type { BlogIndexPost } from "./BlogPostCards";
import { formatJournalDate } from "./journalDates";

export function toIndexPost(post: BlogPostSummary, categories: PostCategory[] = []): BlogIndexPost {
  return {
    id: post.id,
    slug: post.slug,
    title: post.title,
    description: post.meta_description || "",
    publishedAt: post.published_at,
    dateLabel: formatJournalDate(post.published_at),
    coverUrl: post.cover_image_url,
    coverAlt: post.cover_image_alt || post.title,
    photoCount: (post.extra_image_urls?.length ?? 0) + Number(Boolean(post.cover_image_url)),
    categories: categories.map((c) => c.slug),
  };
}
