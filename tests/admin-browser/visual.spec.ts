import { expect, test } from "@playwright/test";
import { mockAdmin } from "./fixtures";

// The synthetic journal posts and invoice fixture have fixed copy and dates.
// Keep platform-specific text rasterization out of cross-platform CI results.
test.skip(process.env.BROWSER_FIXTURES !== "1" || process.platform !== "darwin",
  "Recorded on macOS with the isolated fixture server");

for (const width of [390, 1440]) {
  for (const view of ["journal", "invoices"] as const) {
    test(`${view} at ${width}px`, async ({page, baseURL}) => {
      expect(baseURL).toBe("http://localhost:3100");
      await mockAdmin(page);
      await page.setViewportSize({ width, height: 900 });
      await page.emulateMedia({ colorScheme: width === 390 ? "dark" : "light", reducedMotion: "reduce" });
      await page.goto(view === "journal" ? "/blog" : "/admin?tab=invoices");
      if (view === "journal") await expect(page.getByRole("button", { name: /Sort posts/ })).toBeVisible({ timeout: 20000 });
      else await expect(page.getByRole("checkbox", { name: /Select invoice #2001/ })).toBeVisible({ timeout: 20000 });
      await page.evaluate(async () => { await document.fonts.ready; });
      await page.addStyleTag({ content: "nextjs-portal { display: none !important; }" });
      await expect(page).toHaveScreenshot(`${view}-${width}.png`, {
        animations: "disabled", caret: "hide", maxDiffPixelRatio: 0.001,
      });
    });
  }
}
