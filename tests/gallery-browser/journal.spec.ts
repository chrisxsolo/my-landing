import { expect, test } from "@playwright/test";

// Use a published story with several photos. No admin or analytics writes.
const sample = "/blog/surprise-proposal-couples-photoshoot-crissy-field-san-francisco";
test("journal photos retain visible frames through the stacked gallery breakpoint", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 900 });
  await page.route("**/api/**", route => route.abort());
  await page.goto(new URL(sample, process.env.JOURNAL_TEST_URL || "http://localhost:3100").href);
  const images = page.locator("main section figure img");
  expect(await images.count()).toBeGreaterThan(1);
  for (const width of [390, 320, 620, 621, 768, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    const frames = await images.evaluateAll(nodes => nodes.map(node => {
      const { width, height, left, right } = node.getBoundingClientRect();
      return { width, height, left, right };
    }));
    for (const frame of frames) {
      expect(frame.width).toBeGreaterThan(width <= 620 ? width * 0.85 : 0);
      expect(frame.height).toBeGreaterThan(0);
      expect(frame.left).toBeGreaterThanOrEqual(0);
      expect(frame.right).toBeLessThanOrEqual(width);
    }
  }
  await images.last().scrollIntoViewIfNeeded();
  await expect.poll(() => images.last().evaluate(img => (img as HTMLImageElement).naturalWidth)).toBeGreaterThan(0);
});
