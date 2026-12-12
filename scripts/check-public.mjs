// Read-only smoke test. Never follow client links, submit forms or emit analytics.
// Reports aggregate observations only. Run on a known deployment before and after release.
import { chromium } from "@playwright/test";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const origin = "https://www.soloxsnaps.com";
const paths = ["/", "/pricing/grads", "/pricing/couples", "/contact", "/blog", "/availability"];
const privatePath = /^\/(admin|auth|dashboard|login|invoice|contract|gallery|booking|design-draft|api)(\/|$)/i;

async function checkIndex() {
  const [sitemap, robots] = await Promise.all(["/sitemap.xml","/robots.txt"].map(async path => {
    const response = await fetch(origin + path);
    if (!response.ok) throw Error("Cannot read " + path);
    return response.text();
  }));
  const urls = [...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map(match => new URL(match[1]));
  const privateCount = urls.filter(url => privatePath.test(url.pathname)).length;
  const missing = paths.filter(path => !urls.some(url => url.pathname === path));
  const restricted = ["/gallery/", "/invoice/", "/contract/", "/booking/"].every(path => robots.includes("Disallow: " + path));
  const duplicate = urls.length - new Set(urls.map(url => url.href)).size;
  console.log(JSON.stringify({ entries: urls.length, privateCount, duplicate, missing, restricted }));
  if (privateCount || duplicate || missing.length || !restricted) process.exitCode = 1;
  for (const [old, target] of [["/home", "/"], ["/location-guide", "/grad-guide/campus-spots"]]) {
    const reply = await fetch(origin + old, { redirect: "manual" });
    const correct = [301,308].includes(reply.status) && new URL(reply.headers.get("location"), origin).href === origin + target;
    console.log(JSON.stringify({ old, status: reply.status, correct }));
    if (!correct) process.exitCode = 1;
  }
}

async function inspect(browser, path, width) {
  const page = await browser.newPage({ viewport: { width, height: 900 }, reducedMotion: "reduce" });
  await page.route("**/*", route => {
    const req = route.request();
    const url = new URL(req.url());
    if (req.method() !== "GET" || url.pathname.startsWith("/_vercel/") || privatePath.test(url.pathname)) return route.abort();
    return route.continue();
  });
  await page.addInitScript(() => {
    window.measure = { lcp: null, shifts: 0 };
    new PerformanceObserver(list => { window.measure.lcp = Math.round(list.getEntries().at(-1).startTime); })
      .observe({ type: "largest-contentful-paint", buffered: true });
    new PerformanceObserver(list => { for (const entry of list.getEntries()) if (!entry.hadRecentInput) window.measure.shifts += entry.value; })
      .observe({ type: "layout-shift", buffered: true });
  });
  const response = await page.goto(origin + path, { waitUntil: "load", timeout: 60000 });
  await page.evaluate(() => document.fonts.ready.then(() => true));
  await page.waitForTimeout(800);
  const observations = await page.evaluate(() => ({
    ...window.measure, overflow: document.documentElement.scrollWidth > innerWidth,
    h1: document.querySelectorAll("h1").length, title: Boolean(document.title),
    canonical: document.querySelector('link[rel="canonical"]')?.href === location.href,
    description: Boolean(document.querySelector('meta[name="description"]')?.content),
    noindex: /noindex/i.test(document.querySelector('meta[name="robots"]')?.content ?? ""),
    jsonLd: document.querySelectorAll('script[type="application/ld+json"]').length,
    imageKB: Math.round(performance.getEntriesByType("resource").filter(r=>r.initiatorType==="img").reduce((s,r)=>s+r.transferSize,0)/1024),
  }));
  await page.evaluate(require("axe-core").source);
  const findings = await page.evaluate(async () => (await window.axe.run(document, {
    runOnly: { type:"tag", values:["wcag2a","wcag2aa","wcag21a","wcag21aa"] },
  })).violations.map(v=>[v.id,v.impact,v.nodes.length, v.nodes.slice(0,5).map(node=>[node.target, node.any[0]?.data?.contrastRatio])]));
  console.log(JSON.stringify({ path, width, status:response.status(), ...observations, findings }));
  if (["/contact", "/pricing/grads", "/pricing/couples"].includes(path) && observations.shifts > 0.1) {
    console.error("Layout shift exceeded the 0.1 smoke threshold", path, width);
    process.exitCode = 1;
  }
  if (!response.ok() || observations.noindex || observations.overflow || !observations.canonical ||
    !observations.title || !observations.description || observations.h1 !== 1 || findings.length) process.exitCode = 1;
  await page.close();
}
await checkIndex();
const browser = await chromium.launch();
try {
  for (const width of [390,1440]) for (const path of paths) await inspect(browser, path, width);
} finally {
  await browser.close();
}
