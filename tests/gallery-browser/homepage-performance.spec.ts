import { expect, test } from "@playwright/test";

// Use next start. Automatic route prefetch is disabled in development.
for (const width of [390, 1440]) {
  test(`homepage avoids speculative page requests and sizes photos at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    const requests: URL[] = [];
    page.on("request", request => requests.push(new URL(request.url())));
    await page.route("**/api/track-*", route => route.fulfill({ status: 202, json: { ok: true } }));
    await page.goto("/", { waitUntil: "networkidle" });

    expect.soft(requests.filter(url => url.searchParams.has("_rsc"))).toHaveLength(0);
    expect.soft(requests.length).toBeLessThan(30);
    const photos = page.locator("main img");
    const hero = await photos.nth(0).evaluate(img => (img as HTMLImageElement).currentSrc);
    const grad = await photos.nth(1).evaluate(img => (img as HTMLImageElement).currentSrc);
    await photos.nth(2).scrollIntoViewIfNeeded();
    await expect.soft(photos.nth(2)).toHaveJSProperty("currentSrc", grad);
    if (width === 390) {
      const requested = Number(new URL(hero).searchParams.get("width"));
      expect.soft(requested).toBeGreaterThanOrEqual(208);
      expect.soft(requested).toBeLessThanOrEqual(320);
    }
    await expect.soft(page.locator("#about img[srcset], #about picture source[srcset]")).toHaveCount(1);
    // Deferred photos must still load as their reserved frames approach the viewport.
    for (const photo of await photos.all()) {
      await photo.scrollIntoViewIfNeeded();
      await expect.poll(() => photo.evaluate(img => (img as HTMLImageElement).naturalWidth)).toBeGreaterThan(0);
      const { pixels, frame } = await photo.evaluate(async img => {
        const bitmap = await createImageBitmap(img as HTMLImageElement);
        const pixels = bitmap.height;
        bitmap.close();
        return { pixels, frame: img.clientHeight };
      });
      expect.soft(pixels).toBeGreaterThanOrEqual(frame);
    }
  });
}

for (const gallery of ["grads", "families"]) {
  test(`${gallery} gallery sends one attributed page view`, async ({ page }) => {
    const views: string[] = [];
    await page.route("**/api/track-*", route => {
      const body = route.request().postDataJSON();
      if (body.event === "page_view") views.push(body.contentType);
      return route.fulfill({ status: 202, json: { ok: true } });
    });
    await page.goto(`/portfolio/${gallery}`, { waitUntil: "networkidle" });
    expect(views).toEqual(["portfolio"]);
  });
}
