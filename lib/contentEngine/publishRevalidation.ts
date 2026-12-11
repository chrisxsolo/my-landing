/** Marker for "revalidate every /blog/category/<slug> page" (a dynamic segment needs the pattern form). */
export const BLOG_CATEGORY_PATTERN = "/blog/category/[category]";

/** Every public surface a new blog post appears on. */
export function publicPathsForBlogPost(slug: string): string[] {
  return ["/blog", `/blog/${slug}`, BLOG_CATEGORY_PATTERN, "/sitemap.xml", "/"];
}

// Targeted revalidation map (spec §9.1 Step C): published content invalidates
// exactly the routes it appears on. Hourly ISR is the backstop; Step-C
// failures are recoverable tasks, never a reason to unpublish.
export function pathsForPublishedItem(contentType: string, payload: Record<string, unknown>): string[] {
  switch (contentType) {
    case "journal_post":
      // The index, the post, every category archive (dynamic segment: callers
      // must revalidate the pattern as a page) and the sitemap.
      return publicPathsForBlogPost(payload.slug as string);
    case "portfolio_pick":
      return payload.featured === true ? ["/portfolio", "/"] : ["/portfolio"];
    case "school_page_photo":
      return [`/grads/${payload.school_slug as string}`];
    case "guide_photo": {
      if (payload.guide === "grad") return ["/grad-guide/campus-spots"];
      const hub = payload.guide === "family" ? "family-guide"
        : payload.guide === "portrait" ? "portrait-guide" : "couples-guide";
      return [`/${hub}/locations/${payload.location_key as string}`];
    }
    case "location_guide": {
      const hub = payload.guide === "family" ? "family-guide"
        : payload.guide === "portrait" ? "portrait-guide" : "couples-guide";
      return [`/${hub}/locations/${payload.slug as string}`, `/${hub}/locations`, `/${hub}`, "/sitemap.xml"];
    }
    default:
      return [];
  }
}
