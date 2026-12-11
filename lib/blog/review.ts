import { SCHOOL_SPOTS } from "@/lib/schoolSpots";
import { BUILT_IN_SCHOOL_OPTIONS } from "@/lib/contentEngine/schools";
import { internalLinksInBody } from "@/lib/contentEngine/guideLinks";
import { normalizeCategoryTag } from "./postCategories";
import { resolvePostService, PROPOSAL_STORY_LINK } from "./postService";
import { toPlainText } from "./markdown";
import { metadataWarnings } from "@/lib/seo/metadataChecks";

export type Story = {
  id?: number;
  title: string;
  body: string;
  slug: string;
  seo_title?: string | null;
  meta_description?: string | null;
  published_at?: string | null;
  content_modified_at?: string | null;
  is_unpublished?: boolean;
  cover_image_url?: string | null;
  cover_image_alt?: string | null;
  extra_image_urls?: string[] | null;
  extra_image_alts?: string[] | null;
  sites?: string[] | null;
  category?: string | null;
};
export type Destination = { path: string; name: string; aliases: string[]; service?: string; region?: string };
export type Suggestion = { path: string; label: string; anchor: string; start: number };

const schools = BUILT_IN_SCHOOL_OPTIONS.map((s) => ({
  path: "/grads/" + s.slug,
  name: s.name,
  aliases: [s.shortName || s.name, ...s.aliases].filter((x) => x !== "Berkeley" && x !== "Santa Clara"),
  service: "grads",
}));
const topics: Destination[] = [
  ...schools,
  { name: "What to wear", path: "/grad-guide/what-to-wear", aliases: ["graduation outfits"], service: "grads" },
  {
    name: "Graduation pricing",
    path: "/pricing/grads",
    aliases: ["graduation packages", "grad pricing"],
    service: "grads",
  },
  { name: "Couples pricing", path: "/pricing/couples", aliases: ["couples packages"], service: "couples" },
  { name: "Couples portfolio", path: "/portfolio/couples", aliases: ["couples photography"], service: "couples" },
  { name: "Graduation portfolio", path: "/portfolio/grads", aliases: ["graduation photography"], service: "grads" },
  { name: PROPOSAL_STORY_LINK.label, path: PROPOSAL_STORY_LINK.href, aliases: ["surprise proposal"] },
  { name: "Check availability", path: "/availability", aliases: ["available dates"] },
  { name: "Contact", path: "/contact", aliases: ["get in touch", "book a session"] },
];
const normalize = (s: string) => s.trim().toLowerCase().replace(/\s+/g, " ");
const escapePattern = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
function match(text: string, names: string[]) {
  const terms = names
    .filter(Boolean)
    .sort((a, b) => b.length - a.length)
    .map(escapePattern);
  return terms.length ? new RegExp("\\b(?:" + terms.join("|") + ")\\b", "i").exec(text) : null;
}
const masked = (body: string) =>
  body.replace(/^\s*#{1,6} .*|!?\[[^\]]*\](?:\([^)]*\))?|`[^`]*`|https?:\/\/\S+/gm, (s) => " ".repeat(s.length));

export function linkEdit(body: string, s: Suggestion) {
  const end = s.start + s.anchor.length;
  if (body.slice(s.start, end) !== s.anchor || internalLinksInBody(body).includes(s.path)) return body;
  return body.slice(0, s.start) + "[" + s.anchor + "](" + s.path + ")" + body.slice(end);
}
function serviceOf(p: Story) {
  return resolvePostService({
    categoryTags: [...(p.sites ?? []), p.category],
    text: p.title + " " + p.slug,
    tagToCategory: (tag) => normalizeCategoryTag(tag)?.slug ?? null,
  });
}
function live(p: Story) {
  return (
    !p.is_unpublished &&
    !!p.published_at &&
    Date.parse(p.published_at) <= Date.now() &&
    (p.sites?.length ? p.sites.includes("professional") : !p.category || p.category === "professional")
  );
}
// Match complete place names and campus landmarks. Shared service, city,
// timing, class year and clothing phrases alone do not identify a story.
const campusLandmarks = Object.values(SCHOOL_SPOTS)
  .flatMap((spots) => spots.map((spot) => spot.name))
  .filter((name) => name.includes(" "));

function articleTerms(pages: Destination[]) {
  const names = pages.filter((p) => p.path.includes("/locations/")).flatMap((p) => [p.name, ...p.aliases]);
  const schools = pages.filter((p) => p.path.startsWith("/grads/")).flatMap((p) => [p.name, ...p.aliases]);
  const places = [...new Set([...campusLandmarks, ...names])].filter(Boolean);
  return (title: string) => {
    const found = places.filter((name) => match(title, [name]));
    // A bare school name belongs to its service page, not an arbitrary recap.
    return found.length || match(title, schools) ? [title, ...found] : [];
  };
}
function suggestions(post: Story, pages: Destination[], peers: Story[], blocked: string[]) {
  let text = masked(post.body);
  const seen = new Set(blocked);
  const result: Suggestion[] = [];
  const terms = articleTerms(pages);
  const articles = peers.map((p) => ({ name: p.title, path: "/blog/" + p.slug, aliases: terms(p.title) }));
  for (const page of [...pages, ...articles]) {
    if (seen.has(page.path) || !/^\/[a-z0-9/-]+$/.test(page.path)) continue;
    const m = match(text, page.path.startsWith("/blog/") ? page.aliases : [page.name, ...page.aliases]);
    if (!m || result.some((x) => normalize(x.anchor) === normalize(m[0]))) continue;
    result.push({ path: page.path, label: page.name, anchor: m[0], start: m.index });
    text = text.slice(0, m.index) + " ".repeat(m[0].length) + text.slice(m.index + m[0].length);
    seen.add(page.path);
    if (result.length === 4) break;
  }
  return result;
}

function checks(p: Story, links: string[], peers: Story[], places: string[]) {
  const critical: string[] = [],
    recommended: string[] = [],
    optional: string[] = [],
    complete: string[] = [];
  if (!p.title.trim() || !p.body.trim()) critical.push("Add a headline and story before publishing.");
  if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(p.slug)) critical.push("Use a lowercase URL with words separated by hyphens.");
  if (peers.some((x) => x.slug === p.slug)) critical.push("Another story uses this URL. Choose a different slug.");
  const broken = links.filter((l) => /^\/blog\/[^/]+$/.test(l) && !peers.some((x) => "/blog/" + x.slug === l));
  if (broken.length) critical.push("Check missing or self-linked stories: " + [...new Set(broken)].join(", "));
  else if (links.length) complete.push("No missing article destinations found in the loaded library.");
  if (!p.cover_image_url) recommended.push("Choose a representative cover photograph.");
  else if (!p.cover_image_alt?.trim()) recommended.push("Describe what is visible in the cover photo.");
  else complete.push("Cover has a description.");
  const missing = p.extra_image_urls?.flatMap((_, i) => (p.extra_image_alts?.[i]?.trim() ? [] : [i + 1]));
  if (missing?.length) recommended.push("Describe gallery photos " + missing.join(", ") + ".");
  const meta = metadataWarnings({ title: p.seo_title?.trim() || p.title, description: p.meta_description });
  if (meta.length) recommended.push(...meta);
  else complete.push("Search title and description supplied.");
  if (peers.some((q) => normalize(q.seo_title || q.title) === normalize(p.seo_title || p.title)))
    recommended.push("Differentiate the search title from an existing article.");
  if (p.meta_description && peers.some((q) => normalize(q.meta_description || "") === normalize(p.meta_description!)))
    recommended.push("Write a distinct summary. Another story uses this one.");
  if (links.length !== new Set(links).size) recommended.push("Check repeated links to the same destination.");
  if (/^# |^####+ /m.test(p.body) || (/^### /m.test(p.body) && !/^## /m.test(p.body)))
    recommended.push("The page supplies the headline. Use ## for sections, then ### for subsections.");
  if (!places.length && !/\b(san francisco|bay area|oakland|san jose|berkeley)\b/i.test(p.title + p.body))
    optional.push("Name the setting if it helps clients plan and you can confirm it.");
  if (!/\b(i|we|my|our)\b/i.test(p.body))
    optional.push("Share a choice you made on location and how it affected the portraits.");
  if (!/\b(light|timing|wear|parking|access|crowds|weather|permit|sunset)\b/i.test(p.body))
    optional.push("Could a practical detail about timing, light or access help another client?");
  if (!links.some((l) => /^\/(contact|pricing|availability)/.test(l)))
    optional.push("Check that the closing booking links match the session.");
  if (/\$\d|\b(permit|closed|construction|fees?|hours of operation)\b/i.test(p.body))
    recommended.push("Confirm any prices, fees or access rules against current sources.");
  if (p.body.split(/\n\s*\n/).some((s) => s.length > 750))
    optional.push("Review long paragraphs on a phone. Split where the subject changes.");
  return { critical, recommended, optional, complete };
}

export function reviewArticle(post: Story, posts: Story[], guides: Destination[], exclusions: string[] = []) {
  const service = serviceOf(post);
  const pages = [...guides, ...topics].filter(
    (d) => !d.service || d.service === service || (!service && d.path.startsWith("/grads/")),
  );
  const text = post.title + " " + toPlainText(post.body);
  const places = pages.filter((p) => /locations\/|^\/grads\//.test(p.path) && match(text, [p.name, ...p.aliases]));
  const peers = posts.filter((p) => live(p) && (p.id === undefined || post.id !== p.id));
  const similar = peers.filter((p) => !!service && serviceOf(p) === service);
  const links = internalLinksInBody(post.body);
  const overlap = peers.filter(
    (p) =>
      normalize(p.body) === normalize(post.body) ||
      normalize(p.title) === normalize(post.title) ||
      (similar.includes(p) &&
        places.some((d) => match(post.title, [d.name, ...d.aliases]) && match(p.title, [d.name, ...d.aliases]))),
  );
  const incoming = peers.filter((p) => internalLinksInBody(p.body).includes("/blog/" + post.slug)).map((p) => p.title);
  return {
    post,
    service,
    places,
    links,
    overlap,
    incoming,
    ...checks(
      post,
      links,
      peers,
      places.map((p) => p.name),
    ),
    suggestions: suggestions(post, pages, similar, [...links, ...exclusions]),
  };
}
export function reviewLibrary(posts: Story[], guides: Destination[]) {
  return posts.filter(live).map((p) => reviewArticle(p, posts, guides));
}
