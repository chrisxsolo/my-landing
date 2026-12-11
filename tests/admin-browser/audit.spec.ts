import { test, expect } from "@playwright/test";
import { contrastFailures } from "./contrast";
import { mockAdmin } from "./fixtures";

// Run explicitly during a full visual audit. API responses are local fixtures only.
for (const width of [1440,390]) test(`dashboard text audit at ${width}px`, async ({ page }) => {
  test.setTimeout(120000);
  await mockAdmin(page);
  await page.setViewportSize({width,height:900});
  const errors: string[]=[];
  page.on("pageerror", error=>errors.push(error.message));
  for (const tab of ['invoices','contracts','home','attention','clients','inquiries','galleries','accounts','vault','format','ai','chat','navigation','aboutPage','poses','locations','couplesGuide','couplesLocations','portraitLocations','bayGuide','familyGuide','couplesPortfolio','portfolio','pagePhotos','caseStudies','categories','library','blog','testimonials','analytics','payments','funnel','attribution']) {
    await page.goto(`/admin?tab=${tab}`);
    await page.locator('.admx').waitFor();
    await page.waitForTimeout(250);
    const failures = await contrastFailures(page.locator('.admx'));
    expect.soft(failures, tab).toEqual([]);
    expect.soft(errors.splice(0), `${tab} renders without errors`).toEqual([]);
  }
});
