import { beforeEach, describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import Page, { generateMetadata } from "@/app/(professional)/blog/[slug]/page";
import { toIndexPost } from "@/app/(professional)/blog/toIndexPost";
import type { BlogPost } from "@/lib/professionalData";

const state = vi.hoisted(() => ({
  post: null as BlogPost | null, related: [] as BlogPost[], redirect: null as string | null,
}));
vi.mock("@/lib/professionalData", () => ({
  getBlogPostBySlug: async () => state.post,
  getBlogPostSummaries: async () => state.related,
}));
vi.mock("@/lib/blog/postRedirects", () => ({ getBlogRedirect: async () => state.redirect }));
vi.mock("@/lib/blog/journalServices", () => ({ getJournalServicesByPostId: async () => ({ "2": "grads" }) }));
vi.mock("@/lib/blog/journalLocations", () => ({ getJournalLocationLinksByPostId: async () => ({}) }));
vi.mock("@/app/components/ContentEventBeacon", () => ({ default: () => null }));

const post = {
  id: 1, slug: "berkeley-grad", title: "Graduation at UC Berkeley",
  body: "Try the [guide](/grad-guide) at **sunrise**.",
  published_at: "2026-10-02T01:30:00Z", content_modified_at: "2026-10-06T12:00:00Z",
  cover_image_url: "/cover.jpg", cover_image_alt: "Graduates at Sather Gate",
  extra_image_urls: ["/extra.jpg"], extra_image_alts: ["Library steps"],
  meta_keywords: "legacy", seo_title: "Berkeley Graduation Photos", sites: ["professional"],
};
const props = { params: Promise.resolve({ slug: post.slug }) };
const render = async () => renderToStaticMarkup(await Page(props));
beforeEach(() => {
  state.post = post;
  state.related = [];
  state.redirect = null;
});

describe("journal article", () => {
  it("honors the SEO title, associates social alt with the chosen image and omits legacy keywords", async () => {
    state.post = { ...post, og_image_url: "/extra.jpg", meta_description: "Custom description" };
    const meta = await generateMetadata(props);
    expect(meta.title).toBe("Berkeley Graduation Photos");
    expect(meta.description).toBe("Custom description");
    expect(meta.keywords).toBeUndefined();
    expect(meta.authors).toEqual([{ name: "Chris Solorzano", url: "https://www.soloxsnaps.com/about" }]);
    expect(meta.openGraph).toMatchObject({
      modifiedTime: post.content_modified_at, publishedTime: post.published_at,
      images: [{ url: "https://www.soloxsnaps.com/extra.jpg", alt: "Library steps" }],
    });
  });

  it("connects descriptive image entities and visible headline, author, dates and excerpt", async () => {
    const html = await render();
    const ld = JSON.parse(html.match(/<script type="application\/ld\+json">(.*?)<\/script>/)![1]);
    expect(ld).toMatchObject({
      "@type": "BlogPosting", headline: post.title, description: "Try the guide at sunrise.",
      dateModified: post.content_modified_at, datePublished: post.published_at,
      image: [
        { "@type": "ImageObject", contentUrl: "https://www.soloxsnaps.com/cover.jpg", description: post.cover_image_alt },
        { "@type": "ImageObject", contentUrl: "https://www.soloxsnaps.com/extra.jpg", description: "Library steps" },
      ],
    });
    expect(html).toContain("October 1, 2026");
    expect(html).toContain('data-post-id="1"');
    expect(html).toContain('data-updated="2026-10-06T12:00:00Z"');
    expect(html).toContain('aria-label="Breadcrumb"');
    expect(html).toContain('school=UC+Berkeley');
  });

  it("links to related live sessions without duplicating existing article links or linking itself", async () => {
    state.post = { ...post, body: "See [this session](/blog/another-grad)." };
    state.related = [
      post, { ...post, id: 2, slug: "another-berkeley", title: "Campus day" },
      { ...post, id: 3, slug: "another-grad" },
      { ...post, id: 4, slug: "couples", title: "Couples in Berkeley" },
    ];
    const html = await render();
    expect(html).toContain('href="/blog/another-berkeley"');
    expect(html.match(/href="\/blog\/another-grad"/g)).toHaveLength(1);
    expect(html).not.toContain('href="/blog/berkeley-grad"');
    expect(html).not.toContain('href="/blog/couples"');
  });

  it("provides unique anchors for repeated section names, with no nested links", async () => {
    state.post = { ...post, body: "## Arrival\n\n## [Locations](/grad-guide)\n\n## Arrival\n\n### Later" };
    const html = await render();
    const links = [...html.matchAll(/href="#([^"]+)"/g)].map(match => match[1]);
    expect(new Set(links).size).toBe(3);
    for (const id of links) expect(html).toContain(`id="${id}"`);
    expect(html.match(/href="\/grad-guide"/g)).toHaveLength(2);
  });

  it("distinguishes proposal, engagement and courthouse inquiries without copying package prices", async () => {
    for (const [slug, href, intent] of [
      ["proposal", "/pricing/couples#proposal", "Surprise+Proposal"],
      ["engagement", "/pricing/couples#engagement", "Engagement+Session"],
      ["elopement", "/pricing/elopements", "Elopement+%2F+Courthouse+Ceremony"],
    ]) {
      state.post = { ...post, slug, title: "A day in the city" };
      const html = await render();
      expect(html).toContain(`href="${href}"`);
      expect(html).toContain(`sessionType=${intent}`);
    }
  });

  it("does not identify a city as a graduate's school for an inquiry", async () => {
    state.post = { ...post, title: "Graduation photos near Palo Alto", slug: "palo-alto-grad" };
    expect(await render()).not.toContain("school=Stanford");
  });

  it("preserves image slots and does not count missing covers", async () => {
    const html = await render();
    expect(html).toContain("aspect-ratio:");
    expect(html).not.toContain("object-fit:cover");
    const summary = toIndexPost({ ...post, cover_image_url: null });
    expect(summary.photoCount).toBe(1);
    expect(summary.dateLabel).toBe("October 1, 2026");
  });

  it("resolves a renamed article permanently, or returns 404 without a published target", async () => {
    state.post = null;
    state.redirect = "new-slug";
    await expect(Page(props)).rejects.toMatchObject({ digest: expect.stringContaining("/blog/new-slug;308") });
    state.redirect = null;
    await expect(Page(props)).rejects.toMatchObject({ digest: expect.stringContaining("404") });
  });
});
