import { PUBLIC_PHOTO_SIZES } from "@/lib/publicPhotoSizes";
import Link from "next/link";
import OptimizedPhoto from "@/app/components/OptimizedPhoto";
import { C } from "@/lib/colors";

export type BlogIndexPost = {
  id: number;
  slug: string;
  title: string;
  description: string;
  publishedAt: string;
  dateLabel: string;
  coverUrl: string | null;
  coverAlt: string;
  photoCount: number;
  categories: string[];
};

function excerpt(body: string, max: number) {
  if (body.length <= max) return body;
  const end = body.lastIndexOf(" ", max);
  return `${body.slice(0, end > 0 ? end : max).trimEnd()}…`;
}

function ArrowIcon({ size }: { size: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 14 14" fill="none" aria-hidden="true">
      <path d="M2 7h10M8 3l4 4-4 4" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function PhotoPlaceholder({ size }: { size: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 52 52" fill="none" opacity="0.25" aria-hidden="true">
      <rect x="4" y="10" width="44" height="32" rx="4" stroke={C.proAccent} strokeWidth="1.5" fill="none" />
      <circle cx="17" cy="22" r="5" stroke={C.proAccent} strokeWidth="1.5" fill="none" />
      <path d="M4 36l12-9 10 7 9-6 13 10" stroke={C.proAccent} strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function FeaturedPostCard({ post, label }: { post: BlogIndexPost; label: string }) {
  return (
    <Link href={`/blog/${post.slug}`} className="blog-featured" data-reveal>
      <div className="blog-featured-media">
        {post.coverUrl ? (
          <OptimizedPhoto src={post.coverUrl} alt={post.coverAlt} sizes={PUBLIC_PHOTO_SIZES.blogFeatured} priority quality={90} />
        ) : (
          <div className="blog-featured-media-empty"><PhotoPlaceholder size={52} /></div>
        )}
      </div>

      <div className="blog-featured-body">
        <span className="blog-featured-label">
          {label}
        </span>
        <h2 className="blog-featured-title">{post.title}</h2>
        {post.description && <p className="blog-featured-excerpt">{excerpt(post.description, 170)}</p>}
        <div className="blog-featured-meta">
          <time dateTime={post.publishedAt}>{post.dateLabel}</time>
          {post.photoCount > 1 && (
            <>
              <span className="blog-featured-meta-dot" />
              <span>{post.photoCount} photos</span>
            </>
          )}
        </div>
        <span className="blog-featured-cta">
          Read the story
          <ArrowIcon size={14} />
        </span>
      </div>
    </Link>
  );
}

export function PostCard({ post, priority = false }: { post: BlogIndexPost; priority?: boolean }) {
  return (
    <Link
      href={`/blog/${post.slug}`}
      className="blog-card"
      data-reveal
    >
      <div className="blog-card-media">
        {post.coverUrl ? (
          <OptimizedPhoto src={post.coverUrl} alt={post.coverAlt} sizes={PUBLIC_PHOTO_SIZES.blogCard} priority={priority} />
        ) : (
          <div className="blog-card-media-empty"><PhotoPlaceholder size={34} /></div>
        )}
      </div>

      <div className="blog-card-body">
        <time dateTime={post.publishedAt} className="blog-card-date">{post.dateLabel}</time>
        <h2 className="blog-card-title">{post.title}</h2>
        {post.description && <p className="blog-card-excerpt">{excerpt(post.description, 110)}</p>}
        <span className="blog-card-cta">
          Read the story
          <ArrowIcon size={13} />
        </span>
      </div>
    </Link>
  );
}
