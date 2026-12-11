import type { Metadata } from "next";
import { cache } from "react";
import { notFound, permanentRedirect } from "next/navigation";
import { getBlogPostBySlug, getBlogPostSummaries } from "@/lib/professionalData";
import { getBlogRedirect } from "@/lib/blog/postRedirects";
import { getJournalServicesByPostId } from "@/lib/blog/journalServices";
import { getJournalLocationLinksByPostId } from "@/lib/blog/journalLocations";
import ContentEventBeacon from "@/app/components/ContentEventBeacon";
import JsonLd from "@/app/components/JsonLd";
import { storyBody } from "./postBody";
import { storyLinks } from "./storyLinks";
import { storyMetadata, storySchema } from "./storyMetadata";
import { storyPhotos } from "./storyPhotos";
import { StoryByline, StoryEnd, StoryGallery, StoryOpening } from "./StoryLayout";
import styles from "./story.module.css";

export const revalidate = 3600;

type Props = { params: Promise<{ slug: string }> };

// Resolve the same published snapshot for the head and body, including old slugs.
const loadPost = cache(async (slug: string) => {
  const post = await getBlogPostBySlug("professional", slug);
  if (post) return post;
  const target = await getBlogRedirect(slug);
  if (target && target !== slug) permanentRedirect(`/blog/${target}`);
  notFound();
});

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  return storyMetadata(await loadPost((await params).slug));
}

export default async function ProfessionalBlogPostPage({ params }: Props) {
  const pending = loadPost((await params).slug);
  const [post, services, locations, summaries, { cover, gallery }] = await Promise.all([
    pending, getJournalServicesByPostId(), getJournalLocationLinksByPostId(),
    getBlogPostSummaries("professional"), pending.then(storyPhotos),
  ]);
  const { posting, breadcrumbs } = storySchema(post, cover ? [cover, ...gallery] : gallery);
  const { content, sections, minutes } = storyBody(post.body);
  const links = storyLinks(post, summaries, { services, locations });

  return (
    <main className={styles.story}>
      <ContentEventBeacon contentType="blog_post" contentId={post.slug} target={{ type: "blog_post", id: String(post.id) }} />
      <JsonLd data={posting} />
      <JsonLd data={breadcrumbs} />
      <StoryOpening post={post} cover={cover} minutes={minutes} />
      <div className="slug-body-grid">
        <StoryByline sections={sections} />
        <article className={styles.article} aria-labelledby="story-title"
          data-post-id={post.id} data-updated={post.content_modified_at ?? post.published_at}>
          {content}
        </article>
      </div>
      <StoryGallery gallery={gallery} title={post.title} />
      <StoryEnd {...links} />
    </main>
  );
}
