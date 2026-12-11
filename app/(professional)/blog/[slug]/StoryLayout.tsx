import Link from "next/link";
import Image from "next/image";
import LcpPhoto from "@/app/components/LcpPhoto";
import { ABOUT_PATH, OWNER_NAME } from "@/lib/seo/schema";
import type { BlogPost } from "@/lib/professionalData";
import { formatJournalDate } from "../journalDates";
import type { StoryPhoto } from "./storyPhotos";
import type { storyLinks } from "./storyLinks";
import styles from "./story.module.css";

type Opening = { post: BlogPost; cover: StoryPhoto | null; minutes: number };

export function StoryOpening({ post, cover, minutes }: Opening) {
  const published = formatJournalDate(post.published_at);
  const modified = post.content_modified_at && formatJournalDate(post.content_modified_at);
  const wide = (cover?.ratio ?? 1) > 1;
  return (
    <header className={styles.heading}>
      <nav className={styles.breadcrumbs} aria-label="Breadcrumb">
        <Link href="/">Home</Link><span aria-hidden="true">/</span>
        <Link href="/blog">Journal</Link><span aria-hidden="true">/</span>
        <span aria-current="page">Story</span>
      </nav>
      <div className={cover && !wide ? styles.spread : styles.opener}>
        <div className={styles.lead}>
          <h1 id="story-title">{post.title}</h1>
          <div className={styles.dates}>
            <time dateTime={post.published_at}>{published}</time>
            {post.content_modified_at && modified !== published && (
              <time dateTime={post.content_modified_at}>Updated {modified}</time>
            )}
            {minutes > 0 && <span>{minutes} min read</span>}
          </div>
        </div>
        {cover && (
          <figure className={styles.cover} style={{ aspectRatio: cover.ratio ?? 1 }}>
            <LcpPhoto
              src={cover.url} alt={cover.description || post.title}
              phoneSizes="calc(100vw - 32px)"
              sizes={wide ? "(max-width: 1440px) 94.5vw, 1360px" : "(max-width: 1440px) 44vw, 600px"}
              style={{ objectFit: "contain" }} quality={90}
            />
          </figure>
        )}
      </div>
    </header>
  );
}

export function StoryByline({ sections }: { sections: { text: string; id: string }[] }) {
  return (
    <aside className={styles.byline}>
      <p>Photographs and words by <Link href={ABOUT_PATH} rel="author">{OWNER_NAME}</Link>, Bay Area photographer.</p>
      {sections.length > 0 && (
        <nav aria-label="In this story" className={styles.outline}>
          <p>In this story</p>
          <ol>{sections.map(section => (
            <li key={section.id}><a href={`#${section.id}`}>{section.text}</a></li>
          ))}</ol>
        </nav>
      )}
    </aside>
  );
}

function GallerySpread({ photos, title, start }: { photos: StoryPhoto[]; title: string; start: number }) {
  const totalRatio = photos.reduce((sum, photo) => sum + (photo.ratio ?? 1), 0);
  return (
    <div className={styles.galleryRow}>
      {photos.map(({ url, ratio = 1, description }, i) => (
        <figure key={url + i} data-reveal style={{ aspectRatio: ratio, flexGrow: ratio }}>
          <Image
            src={url}
            alt={description || `${title} — image ${start + i + 1}`}
            fill loading="lazy" quality={85} style={{ objectFit: "contain" }}
            sizes={photos.length === 1 ? "(max-width: 1280px) 95vw, 1180px"
              : `(max-width: 620px) calc(100vw - 32px), ${Math.ceil(100 * ratio / totalRatio)}vw`}
          />
        </figure>
      ))}
    </div>
  );
}

export function StoryGallery({ gallery, title }: { gallery: StoryPhoto[]; title: string }) {
  if (!gallery.length) return null;
  return (
    <section className={styles.gallery}>
      <h2 data-reveal>More from this story</h2>
      {Array.from({ length: Math.ceil(gallery.length / 2) }, (_, i) => (
        <GallerySpread key={i} photos={gallery.slice(i * 2, i * 2 + 2)} title={title} start={i * 2} />
      ))}
    </section>
  );
}

export function StoryEnd({ heading, inquiry, explore, related }: ReturnType<typeof storyLinks>) {
  return (
    <>
      <section className={styles.explore} data-reveal>
        <h2>Keep exploring</h2>
        <ul>{explore.map(link => (
          <li key={link.href}><Link href={link.href}>{link.label}</Link></li>
        ))}</ul>
      </section>
      <section className={styles.inquiry} data-reveal>
        <h2>{heading}</h2>
        <Link href={inquiry} data-cta-source="journal">Ask about dates</Link>
      </section>
      {related.length > 0 && (
        <section className={styles.related} data-reveal>
          <h2>Related stories</h2>
          <ul>{related.map(post => (
            <li key={post.id}>
              <Link href={`/blog/${post.slug}`} prefetch={false}>
                <time dateTime={post.published_at}>{formatJournalDate(post.published_at)}</time>
                <span>{post.title}</span>
              </Link>
            </li>
          ))}</ul>
        </section>
      )}
    </>
  );
}
