import { parse, type DefaultTreeAdapterMap } from "parse5";
import { SITE_URL, SITE_NAME } from "@/lib/seo/siteMetadata";
import { journalSnippet } from "./journalSnippet";
import { trustedImage } from "./imageSafety";
import type { Story } from "./review";

type Node = DefaultTreeAdapterMap["node"];
type Element = DefaultTreeAdapterMap["element"];
type Requester = (url: string, options: RequestInit) => Promise<Response>;
type PublicStory = Story & { id: number; published_at: string };
export const CHECKS = "journal_health";

function elements(node: Node, out: Element[] = []): Element[] {
  if ("tagName" in node) out.push(node);
  if ("childNodes" in node) for (const child of node.childNodes) elements(child, out);
  return out;
}
const attr = (el: Element | undefined, key: string) => el?.attrs.find((a) => a.name === key)?.value;
const text = (el?: Element) => el?.childNodes.map((n) => ("value" in n ? n.value : "")).join("") ?? "";
const date = (s?: string | null) => Date.parse(s ?? "");
const pathOf = (p: Story) => "/blog/" + p.slug;

function matchesPosting(el: Element, p: PublicStory, canonical: string) {
  try {
    const data = JSON.parse(text(el));
    return (
      data?.["@type"] === "BlogPosting" &&
      data.headline === p.title &&
      data.url === canonical &&
      data.author?.name &&
      data.publisher?.name &&
      date(data.datePublished) === date(p.published_at) &&
      (!p.content_modified_at || date(data.dateModified) === date(p.content_modified_at))
    );
  } catch {
    return false;
  }
}

export function inspectArticle(post: PublicStory, html: string) {
  const nodes = elements(parse(html));
  const tags = (name: string) => nodes.filter((el) => el.tagName === name);
  const meta = (name: string) =>
    attr(
      tags("meta").find((el) => (attr(el, "name") || attr(el, "property")) === name),
      "content",
    );
  const canonical = SITE_URL + pathOf(post);
  const article = tags("article").find((el) => attr(el, "data-post-id") === String(post.id));
  const snippet = journalSnippet(post);
  const errors: string[] = [],
    warnings: string[] = [];
  if (!article || date(attr(article, "data-updated")) !== date(post.content_modified_at || post.published_at))
    errors.push("The article or version is missing. Check the public cache.");
  if (text(tags("title")[0]) !== snippet.title + " | " + SITE_NAME || meta("description") !== snippet.description)
    errors.push("The public search title or description differs from the saved version.");
  const canonicals = tags("link").filter((el) => attr(el, "rel") === "canonical");
  if (canonicals.length !== 1 || attr(canonicals[0], "href") !== canonical) errors.push("Incorrect canonical URL.");
  if (/noindex|none/i.test(meta("robots") || "")) errors.push("Robots directives prevent indexing.");
  if (!tags("script").some((el) => attr(el, "type") === "application/ld+json" && matchesPosting(el, post, canonical)))
    errors.push("Missing or inconsistent BlogPosting data.");
  if (!meta("og:image")) warnings.push("Missing social image.");
  if (!meta("viewport")?.includes("device-width")) warnings.push("Check the mobile viewport.");
  const links = [
    ...new Set(
      tags("a")
        .map((a) => attr(a, "href")?.split(/[?#]/)[0] ?? "")
        .filter(
          (h) =>
            /^\/(?:[a-z0-9-]+\/?)*$/i.test(h) &&
            !/^\/(admin|api|auth|invoice|contract|login|dashboard|gallery|client)/i.test(h),
        ),
    ),
  ];
  if (!links.some((l) => l === "/availability" || l === "/contact")) warnings.push("Missing inquiry link.");
  return { errors, warnings, links };
}

async function request(fetcher: Requester, url: string, method = "GET") {
  return fetcher(url, { method, cache: "no-store", redirect: "manual", signal: AbortSignal.timeout(5500) });
}
async function page(fetcher: Requester, path: string) {
  const r = await request(fetcher, SITE_URL + path);
  if (!r.ok) throw new Error(path + " returned HTTP " + r.status);
  return r.text();
}
async function probe(fetcher: Requester, url: string, label: string, image: boolean) {
  try {
    const response = await request(fetcher, url, "HEAD");
    if (!response.ok) return label + " returned HTTP " + response.status;
    if (image && !response.headers.get("content-type")?.startsWith("image/")) return label + " is not an image.";
    if (image && Number(response.headers.get("content-length")) > 5 * 1024 * 1024)
      return label + " exceeds 5 MB. Review the delivered size.";
  } catch {
    return label + " could not be reached.";
  }
}
async function checkAssets(p: PublicStory, links: string[], fetcher: Requester) {
  const images = [...new Set([p.cover_image_url, ...(p.extra_image_urls ?? [])].filter(Boolean))];
  const tasks = [
    ...images.map(
      (url, i) => () =>
        trustedImage(url)
          ? probe(fetcher, url, "Photo " + (i + 1), true)
          : "Photo " + (i + 1) + " needs manual verification.",
    ),
    ...links.map((l) => () => probe(fetcher, SITE_URL + l, l, false)),
  ];
  const warnings: string[] = [];
  const limit = 90;
  if (tasks.length > limit) warnings.push("More than 90 links and photos. Review remaining resources manually.");
  for (let i = 0; i < Math.min(tasks.length, limit); i += 6) {
    const batch = await Promise.all(tasks.slice(i, i + 6).map((task) => task()));
    warnings.push(...batch.filter((s): s is string => !!s));
  }
  return warnings;
}

export async function checkPublication(post: PublicStory, fetcher: Requester = fetch) {
  const path = pathOf(post);
  if (!/^\/blog\/[a-z0-9-]+$/.test(path)) return { status: "failed", issues: ["Invalid URL slug."] };
  try {
    const [html, listing, xml] = await Promise.all([path, "/blog", "/sitemap.xml"].map((p) => page(fetcher, p)));
    const { errors, warnings, links } = inspectArticle(post, html);
    if (!elements(parse(listing)).some((el) => el.tagName === "a" && attr(el, "href") === path))
      warnings.push("Missing from the journal listing.");
    if (!xml.includes("<loc>" + SITE_URL + path + "</loc>")) warnings.push("Missing from sitemap.xml.");
    warnings.push(...(await checkAssets(post, links, fetcher)));
    return {
      status: errors.length ? "failed" : warnings.length ? "warnings" : "verified",
      issues: [...errors, ...warnings],
    };
  } catch (error) {
    return { status: "failed", issues: [error instanceof Error ? error.message : "Could not load the public site."] };
  }
}
