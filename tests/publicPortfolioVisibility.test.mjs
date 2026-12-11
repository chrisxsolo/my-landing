import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const professionalDataPath = new URL("../lib/professionalData.ts", import.meta.url);
const couplesDataPath = new URL("../lib/couplesPortfolio.ts", import.meta.url);
const couplesPagePath = new URL("../app/(professional)/portfolio/couples/page.tsx", import.meta.url);
const portfolioPagePath = new URL("../app/(professional)/portfolio/PortfolioGallery.tsx", import.meta.url);

// Couples launched as a public service (2026-10-25). Its gallery lives at
// /portfolio/couples; the shared portfolio data only ever serves photos marked
// published, so hiding a photo in Admin → Couples Portfolio removes it everywhere.
test("public portfolio surfaces show couples and never show hidden photos", async () => {
  const [dataSource, portfolioSource, couplesData, couplesPage] = await Promise.all([
    readFile(professionalDataPath, "utf8"),
    readFile(portfolioPagePath, "utf8"),
    readFile(couplesDataPath, "utf8"),
    readFile(couplesPagePath, "utf8"),
  ]);

  assert.match(dataSource, /VISIBLE_PORTFOLIO_SLUGS = \["grads", "families", "couples"\]/);
  assert.match(dataSource, /\.select\(PORTFOLIO_IMAGE_COLUMNS\)\s*\.eq\("published", true\)/);
  assert.match(portfolioSource, /if \(requestedCategory && !selected\) redirect\("\/portfolio"\)/);
  // Both the category filter and the standalone gallery use the public image query.
  assert.match(portfolioSource, /images\.filter\(\(img\) => img\.category_slug === selectedCategory\)/);
  assert.match(couplesPage, /getCouplesPortfolio\(\)/);
  assert.match(couplesData, /await getPortfolioData\(\)/);
  assert.match(couplesData, /image\.category_slug === COUPLES_CATEGORY_SLUG/);
});
