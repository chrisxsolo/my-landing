# P1-06 · Public performance evidence, December 11, 2026

One anonymous compressed GET per page against www.soloxsnaps.com, one second apart. Public robots policy and sitemap read first. All returned 200. Reported by curl using `--compressed -o /dev/null -w '%{http_code} %{size_download} %{time_starttransfer} %{time_total}'`. Times rounded to milliseconds. These are initial HTML transfers only. Cache state and deployed revision were uncontrolled.

| Route | Download bytes | First byte ms | Total ms |
| --- | ---: | ---: | ---: |
| / | 18004 | 103 | 103 |
| /portfolio | 25877 | 304 | 424 |
| /pricing/couples | 16044 | 134 | 136 |
| /grad-guide | 23189 | 268 | 271 |
| /couples-guide/locations/palace-of-fine-arts | 31226 | 251 | 262 |
| /blog | 27135 | 302 | 303 |
| First single-slug journal entry from sitemap | 17796 | 300 | 308 |
| /contact | 11342 | 113 | 118 |

## Evidence and gaps

- Reviewed 202475be and current `app/components/public-site/Sections.tsx`. The primary hero has priority, the second is eager, and the graduation card shares its sizes. Existing `tests/gallery-browser/homepage-performance.spec.ts` checks speculative requests, frame sizing and deferred images at 390 and 1440 pixels. Requires a production build with representative public assets for meaningful results.
- Reviewed 235c493d, `app/components/ScrollReveal.tsx` and `app/globals.css`. Hidden state requires observer activation, offscreen detection and no reduced motion preference. Initial hero has no reveal hook. `node_modules/.bin/vitest run tests/unit/ScrollReveal.test.tsx` passed 5/5 locally.

## Browser evidence

Before promotion, `node scripts/check-public.mjs` probed home, graduation pricing, couples pricing, contact, journal and availability at 390 and 1440 CSS pixels. Each returned 200 with a self-canonical, title, description, one H1, JSON-LD present and no horizontal overflow. Both historical redirects were 308 to the expected destinations. 97 sitemap URLs had no private or duplicate entries. Robots lacked required exclusions for booking/gallery pages. Axe reported four serious low-contrast elements on availability per viewport. The failing smoke test led to a scoped text-color correction and robots changes. The script blocks API calls, non-GET requests and Vercel analytics. Its image transfer result of zero with cross-origin resources cannot establish actual payload size.

Lighthouse 13.6.0 in a separate headless Chromium profile, default mobile simulation, one run before release per route, API, analytics and Vercel requests blocked. These are lab measurements. The accessibility score covers only automated checks.

| Route | Performance / 100 | Accessibility / 100 | LCP ms | CLS | TBT ms | Transfer bytes |
|---|---:|---:|---:|---:|---:|---:|
| / | 92 | 100 | 3319 | 0 | 0 | 475090 |
| /pricing/grads | 89 | 100 | 3333 | 0.109 | 0 | 674660 |
| /contact | 95 | 100 | 1854 | 0.107 | 13 | 420066 |

The pricing image used fill with auto dimensions and no initial aspect ratio. The loading form occupied much less space than the hydrated form. A browser-only comparison injected the proposed CSS before first paint on the same public HTML, with scripts and images delayed 320 ms. The following sums of observed layout shifts are separate from Lighthouse's session-window CLS.

| Page | 390 before → CSS | 1440 before → CSS |
|---|---:|---:|
| Graduation pricing | 0.115 → 0 | 0.062 → 0 |
| Couples pricing | 0.042 → 0 | 0.020 → 0 |
| Contact | 0.159 → 0.022 | 0 → 0 |

All six final page heights were unchanged. The image uses its own aspect ratio after load and retains contain fitting and height caps. Other photos can have different proportions. The extra contact space applies only to the narrow loading fallback. The production smoke now flags shift above 0.1 for these pages. Repeat measurements on a deployed build before inferring a trend. Two simulated LCP values exceeded 2.5s. Collect repeated warm and cold samples, field p75 LCP, INP and CLS and actual device traces before trading image quality for speed. No field INP or blanket WCAG claim. Review at 200% zoom, with VoiceOver, slow connections and JavaScript disabled. Use the browser suite for separate reduced motion, keyboard, touch, menu, contrast and document-tool checks.

The six-page visibility check was repeated with scripts disabled at 390px and with scripts enabled at 320px. All headings remained visible without horizontal overflow. The interactive contact form depends on JavaScript. Twelve homepage, portfolio and journal assertions passed against the public baseline with analytics intercepted, including the homepage request and deferred image checks. For field follow-up, compare the same routes and the same measurement profiles. Keep the 0.1 layout-shift smoke alert distinct from population percentiles.
