import { it, expect } from "vitest";
import { inspectArticle, checkPublication } from "@/lib/blog/verification";
const post = { id: 9, slug: "light", title: "Sunlight", published_at: "2026-01-01", body: "Story" };
const url = "https://www.soloxsnaps.com/blog/light";
const html = `<title>Sunlight | SoloXSnaps</title><link rel="canonical" href="${url}"><meta name="description" content="Story">
<meta name="viewport" content="width=device-width"><meta property="og:image" content="https://www.soloxsnaps.com/a.jpg">
<script type="application/ld+json">${JSON.stringify({ "@type": "BlogPosting", headline: "Sunlight", datePublished: post.published_at, url, author: { name: "Chris" }, publisher: { name: "SoloXSnaps" } })}</script>
<article data-post-id="9" data-updated="2026-01-01">Story</article><a href="/contact">Book</a>`;
it("identifies stale versions, malformed structured data, missing metadata and soft 404s", () => {
  expect(inspectArticle(post, html).errors).toEqual([]);
  expect(inspectArticle({ ...post, content_modified_at: "2026-03-04" }, html).errors.join()).toMatch(/version/i);
  expect(inspectArticle(post, html.replace('{"@type"', "BAD")).errors.join()).toMatch(/BlogPosting/);
  expect(inspectArticle(post, "<h1>Not found</h1>").errors.length).toBeGreaterThan(3);
});
it("reports missing sitemap, listing and broken links, and only probes public destinations", async () => {
  const seen: string[] = [];
  const result = await checkPublication(post, async (target) => {
    seen.push(target);
    return new Response(
      target === url
        ? html + '<a href="/pricing">Link</a><a href="//unknown.org/">x</a><a href="/admin">private</a>'
        : "",
      { status: target.endsWith("/pricing") ? 404 : 200 },
    );
  });
  expect(result.issues.join()).toMatch(/sitemap/i);
  expect(result.issues.join()).toMatch(/listing/i);
  expect(result.issues.join()).toContain("/pricing");
  expect(seen.every((u) => u.startsWith("https://www.soloxsnaps.com/") && !u.includes("/admin"))).toBe(true);
});
