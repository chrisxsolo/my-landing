import { beforeEach, describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import Archive, { generateMetadata } from "@/app/(professional)/blog/category/[category]/page";
import Journal from "@/app/(professional)/blog/page";

const post = {
  id: 3, slug: "pier-seven", title: "Couples on Pier 7", published_at: "2026-08-02T02:00:00Z",
  cover_image_url: null, extra_image_urls: [], sites: ["professional", "couples-photography"],
};
const data = vi.hoisted(() => ({ posts: [] as (typeof post)[] }));
vi.mock("@/lib/professionalData", () => ({
  getBlogPostSummaries: async () => data.posts,
  getBlogPostSummariesForCategory: async () => data.posts,
}));
vi.mock("@/lib/blog/journalServices", () => ({ getJournalServicesByPostId: async () => ({}) }));

const props = { params: Promise.resolve({ category: "couples-photography" }) };
function schema(html: string, type: string) {
  return [...html.matchAll(/<script type="application\/ld\+json">(.*?)<\/script>/g)]
    .map(match => JSON.parse(match[1])).find(node => node["@type"] === type);
}

describe("public journal collections", () => {
  beforeEach(() => { data.posts = [post]; });

  it("ties the archive ItemList to the same stories and publication dates visible on the page", async () => {
    const html = renderToStaticMarkup(await Archive(props));
    const archive = schema(html, "CollectionPage");
    expect(archive?.mainEntity).toMatchObject({
      "@type": "ItemList",
      itemListElement: [{ position: 1, name: "Couples on Pier 7", url: "https://www.soloxsnaps.com/blog/pier-seven" }],
    });
    expect(html).toContain('href="/blog/pier-seven"');
    expect(html).toContain('<time dateTime="2026-08-02T02:00:00Z"');
    expect(html).toContain("August 1, 2026");
  });

  it("keeps empty archives noindex and omits empty article lists", async () => {
    data.posts = [];
    expect((await generateMetadata(props)).robots).toMatchObject({ index: false });
    const html = renderToStaticMarkup(await Archive(props));
    expect(schema(html, "CollectionPage")?.mainEntity).toBeUndefined();
    expect(html).not.toContain("ItemList");
  });

  it("links the public index to a populated curated archive, without linking empty archives", async () => {
    const html = renderToStaticMarkup(await Journal());
    expect(html).toContain('href="/blog/category/couples-photography"');
    expect(html).not.toContain('href="/blog/category/family-photography"');
    expect(html).toContain('href="/blog/pier-seven"');
    expect(schema(html, "Blog").blogPost).toEqual([{ "@id": "https://www.soloxsnaps.com/blog/pier-seven" }]);
  });
});
