import { expect, test, type Page } from "@playwright/test";

const filters = 'nav[aria-label="Portfolio filters"]';
const schools = 'nav[aria-label="Filter grads by school"]';
const cover = 'section[aria-labelledby="portfolio-title"]';

async function select(page: Page, name: string) {
  const link = page.locator(filters).getByRole("link", { name, exact: true });
  await link.click();
  await expect(link).toHaveAttribute("aria-current", "page");
}

test.beforeEach(async ({ page }) => {
  await page.goto("/portfolio");
  await page.evaluate(() => document.fonts.ready);
  await select(page, "Grads");
});

for (const width of [390, 820, 1538]) {
  test(`schools align with the spread and wall at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 980 });
    const section = await page.locator(cover).boundingBox();
    const chip = await page.locator(schools).getByRole("link").first().boundingBox();
    const row = await page.locator(schools).boundingBox();
    const first = await page.locator("main figure").first().boundingBox();
    expect(chip!.y - section!.y - section!.height).toBeGreaterThanOrEqual(16);
    expect(first!.y - row!.y - row!.height).toBeGreaterThanOrEqual(16);
    expect(chip!.x).toBeCloseTo(section!.x, 0);
    expect(first!.x).toBeCloseTo(section!.x, 0);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
  });

  test(`category changes keep controls and photos anchored at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 980 });
    const bounds = async () => Promise.all([filters, cover + " img"].map(async selector =>
      (await page.locator(selector).first().boundingBox())!.y));
    const before = await bounds();
    for (const name of ["Families", "Couples", "All"]) {
      await select(page, name);
      expect(await bounds()).toEqual(before);
    }
  });
}

test("the woodland portrait keeps the couple's heads and feet in frame", async ({ page }) => {
  await select(page, "Couples");
  const portrait = page.locator(cover + ' img[src*="408841f140de"]').first();
  test.skip(await portrait.count() === 0, "The woodland photo is no longer on the cover");
  const crop = await portrait.evaluate((img) => {
    const position = parseFloat(getComputedStyle(img).objectPosition.split(" ")[1]) / 100;
    const fraction = img.clientHeight / (img.clientWidth * 1.5);
    return { top: position * (1 - fraction), bottom: position * (1 - fraction) + fraction };
  });
  // Full portrait is 480 × 720. Heads begin at y=380 and shoes end at y=596.
  expect(crop.top).toBeLessThan(0.5);
  expect(crop.bottom).toBeGreaterThan(0.85);
});

test("the previous cover stays visible and fades as the next photos arrive", async ({ page }) => {
  await page.locator(cover + " img").evaluateAll(images =>
    Promise.all(images.map(image => (image as HTMLImageElement).decode())));
  await page.waitForFunction(selector => document.querySelector(selector)?.querySelectorAll("img").length === 2, cover);
  await page.evaluate(selector => {
    const check = () => {
      const section = document.querySelector(selector);
      const layers = section?.querySelectorAll("img").length ?? 0;
      const fading = section?.getAnimations({ subtree: true }).some(animation =>
        (animation.effect as KeyframeEffect).getKeyframes().some(frame => frame.opacity === "0"));
      if (layers > 2 && fading) document.body.dataset.sawCrossfade = "yes";
      else requestAnimationFrame(check);
    };
    requestAnimationFrame(check);
  }, cover);
  await select(page, "Couples");
  await expect(page.locator("body")).toHaveAttribute("data-saw-crossfade", "yes");
  await expect(page.locator(cover + " img")).toHaveCount(2);
});

test("keyboard navigation keeps focus on the selected filter", async ({ page, browserName }) => {
  const families = page.locator(filters).getByRole("link", { name: "Families" });
  await families.focus();
  await page.keyboard.press("Enter");
  await expect(families).toHaveAttribute("aria-current", "page");
  await expect(families).toBeFocused();
  // macOS WebKit uses Option-Tab to include links in keyboard navigation.
  await page.keyboard.press(browserName === "webkit" && process.platform === "darwin" ? "Alt+Tab" : "Tab");
  await expect(page.locator(filters).getByText("Couples")).toBeFocused();
});
