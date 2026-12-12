// Read only public sitemap HTML. Never execute scripts, follow redirects,
// download client assets, or print query strings or private destinations.
import { JSDOM } from "jsdom";
import { setTimeout as pause } from "node:timers/promises";

const site = "https://www.soloxsnaps.com";
const allowed = /^\/(?:$|(?:pricing|grads|grad-guide|family-guide|couples-guide|portrait-guide|bay-area-locations|faq|portfolio|blog|about|availability|contact|privacy|terms)(?:\/[a-z0-9-]+)*)$/;
const eligible = url => url.origin === site && allowed.test(url.pathname) &&
  !url.username && !url.password && !url.search && !url.hash && url.pathname !== "/contact/thanks";

async function get(url) {
  return fetch(url, { redirect: "manual", signal: AbortSignal.timeout(20000) });
}

const index = await get(site + "/sitemap.xml");
if (!index.ok) throw Error("Sitemap unavailable");
const pages = [...(await index.text()).matchAll(/<loc>([^<]+)<\/loc>/g)].map(m => new URL(m[1]));
if (!pages.length || pages.length > 500) throw Error("Review sitemap size before crawling");
const paths = new Set(pages.filter(eligible).map(url => url.pathname));
const linked = new Set();
const outside = new Set();
const titles = new Map(), descriptions = new Map();
let scanned = 0;
function problem(path, reason) {
  console.error(path, reason);
  process.exitCode = 1;
}
function unique(seen, text, path, field) {
  if (!text?.trim()) return problem(path, "Missing " + field);
  if (seen.has(text)) problem(path, "Duplicate " + field + " with " + seen.get(text));
  seen.set(text, path);
}

function inspect(doc, path, headers) {
  unique(titles, doc.title, path, "title");
  unique(descriptions, doc.querySelector('meta[name="description"]')?.content, path, "description");
  const canonical = doc.querySelectorAll('link[rel="canonical"]');
  if (canonical.length !== 1 || canonical[0].href !== site + path) problem(path, "Canonical mismatch");
  if (doc.querySelectorAll("h1").length !== 1) problem(path, "Check heading count");
  if (/noindex/i.test(headers.get("x-robots-tag") || "") ||
    [...doc.querySelectorAll('meta[name="robots"]')].some(tag => /noindex/i.test(tag.content))) problem(path, "Noindex");
  for (const block of doc.querySelectorAll('script[type="application/ld+json"]')) {
    try { JSON.parse(block.textContent); } catch { problem(path, "Invalid JSON-LD"); }
  }
  if (doc.querySelector("img:not([alt])")) problem(path, "Missing image alt attribute");
  for (const link of doc.querySelectorAll("a[href]")) {
    if (!URL.canParse(link.href)) continue;
    const url = new URL(link.href);
    if (url.origin !== site || !allowed.test(url.pathname) || url.pathname === path) continue;
    if (paths.has(url.pathname)) linked.add(url.pathname);
    else outside.add(url.pathname);
  }
}

if (paths.size !== pages.length) problem("Sitemap", "Unexpected or duplicate entries, skipped");
for (const path of paths) {
  await pause(1000);
  const res = await get(site + path);
  if (res.status === 429) throw Error("Crawl paused by host");
  if (res.status !== 200) { problem(path, "HTTP " + res.status); continue; }
  const page = new JSDOM(await res.text(), { url: site + path });
  try { inspect(page.window.document, path, res.headers); scanned++; }
  finally { page.window.close(); }
}
const noInbound = [...paths].filter(path => !linked.has(path));
console.log({ entries: pages.length, scanned, noInbound, linkedOutsideSitemap: outside.size });
if (noInbound.length) problem("Links", "Review possible orphan pages");
