// Editorial archives are curated, unlike the filter pills. Match explicit
// archive tags first. Only archives with a service include untagged stories.
import { getBlogPostSummaries, type BlogPostSummary } from "@/lib/professionalData";
import { getBlogCategory, type BlogCategory } from "@/lib/blogCategories";
import type { ServiceType } from "@/lib/contentEngine/taxonomy";
import { getJournalServicesByPostId } from "./journalServices";
import { normalizeCategoryTag } from "./postCategories";
import { resolvePostService } from "./postService";

export function belongsToArchive(post: BlogPostSummary, category: BlogCategory, services: Record<string, ServiceType>) {
  const tags = [...(post.sites ?? []), post.category];
  if (tags.includes(category.slug)) return true;
  if (!category.service) return false;
  return category.service === resolvePostService({
    categoryTags: tags,
    engineService: services[String(post.id)],
    tagToCategory: tag => normalizeCategoryTag(tag)?.slug ?? null,
    text: `${post.title} ${post.slug}`,
  });
}

export async function getJournalPostsForCategory(slug: string): Promise<BlogPostSummary[]> {
  const category = getBlogCategory(slug);
  if (!category) return [];
  const [journal, services] = await Promise.all([
    getBlogPostSummaries("professional"),
    category.service ? getJournalServicesByPostId() : {},
  ]);
  return journal.filter(post => belongsToArchive(post, category, services));
}
