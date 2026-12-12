import { test, expect } from "@playwright/test";
import sharp from "sharp";
import { createHash } from "node:crypto";
import { newGallery, upload, drain, publish, request } from "../gallery-local/support";

let gallery: Awaited<ReturnType<typeof newGallery>>;
let original: Buffer;
test.beforeAll(async () => {
  gallery = await newGallery({
    title: "Browser practice gallery", is_practice: true,
    privacy: "password", password: "browser-private", download_pin: "123456",
  });
  original = (await upload(gallery.id, "Portrait.jpg")).bytes;
  const landscape = await sharp({ create: {
    width: 900, height: 600, channels: 3, background: { r: 60, g: 90, b: 110 },
  } }).jpeg().toBuffer();
  await upload(gallery.id, "Landscape.jpg", landscape);
  await drain();
  await publish(gallery.id);
});

async function unlock(page: import("@playwright/test").Page) {
  await page.goto(`/gallery/${gallery.slug}`);
  await page.getByLabel("Gallery password").fill("browser-private");
  await page.getByRole("button", { name: "Enter gallery" }).click();
  await expect(page.getByRole("button", { name: "Open Portrait.jpg", exact: true })).toBeVisible();
}

test("password, PIN, exact original and fresh web download", async ({ page }) => {
  const media: string[] = [];
  page.on("request", (r) => { if (r.url().includes(":7331")) media.push(r.url()); });
  await page.goto(`/gallery/${gallery.slug}`);
  await expect(page.getByRole("heading", { name: "Your photographs await" })).toBeVisible();
  expect(media).toHaveLength(0);
  await page.getByLabel("Gallery password").fill("incorrect");
  const rejected = page.waitForResponse((r) => r.url().includes("/access?") && r.request().method() === "POST");
  await page.getByRole("button", { name: "Enter gallery" }).click();
  expect((await rejected).status()).toBe(403);
  await expect(page.getByRole("main").getByRole("alert")).toContainText(/password/i);
  await page.getByLabel("Gallery password").fill("browser-private");
  await page.getByRole("button", { name: "Enter gallery" }).click();
  await expect(page.getByRole("button", { name: "Open Portrait.jpg", exact: true })).toBeVisible();
  expect(media.every((url) => !/\/original(?:[?/]|$)/.test(url))).toBe(true);
  await page.getByRole("button", { name: "Download Portrait.jpg", exact: true }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Download PIN").fill("wrong");
  await dialog.getByRole("button", { name: "Prepare download", exact: true }).click();
  await expect(dialog.getByRole("alert")).toBeVisible();
  await dialog.getByLabel("Download PIN").fill("123456");
  await dialog.getByRole("button", { name: "Retry download", exact: true }).click();
  const link = dialog.getByRole("link", { name: "Save photograph" });
  await expect(link).toBeVisible();
  const response = await page.request.get((await link.getAttribute("href"))!);
  expect(createHash("sha256").update(await response.body()).digest("hex"))
    .toBe(createHash("sha256").update(original).digest("hex"));
  await dialog.getByRole("button", { name: /Web size/ }).click();
  await expect(link).toHaveCount(0);
  await dialog.getByRole("button", { name: "Prepare download", exact: true }).click();
  await expect(link).toBeVisible();
  const web = await page.request.get((await link.getAttribute("href"))!);
  expect((await sharp(await web.body()).metadata()).format).toBe("jpeg");
});

test("mobile portrait/landscape browsing and keyboard lightbox", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await unlock(page);
  const portrait = page.getByRole("button", { name: "Open Portrait.jpg", exact: true });
  await expect.poll(() => portrait.locator("img").evaluate((img: HTMLImageElement) => img.naturalWidth)).toBeGreaterThan(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.getByRole("button", { name: /^Open / }).first().click();
  await expect(page.getByRole("dialog", { name: "Photograph 1 of 2" })).toBeVisible();
  await page.keyboard.press("ArrowRight");
  await expect(page.getByRole("dialog", { name: "Photograph 2 of 2" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);
});

test("browser ZIP preparation and unpublished access revocation", async ({ page }) => {
  await unlock(page);
  await page.getByRole("button", { name: /Download gallery/ }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Download PIN").fill("123456");
  const queued = page.waitForResponse((r) => r.url().includes("/downloads?") && r.request().method() === "POST");
  await dialog.getByRole("button", { name: "Prepare download", exact: true }).click();
  expect((await queued).status()).toBe(202);
  await drain();
  const zip = dialog.getByRole("link", { name: /\.zip/ });
  await expect(zip).toBeVisible({ timeout: 15000 });
  const response = await page.request.get((await zip.getAttribute("href"))!);
  expect((await response.body()).subarray(0, 2).toString()).toBe("PK");
  await request(`/api/admin/galleries/${gallery.id}`, "POST", { action: "unpublish" });
  await page.reload();
  await expect(page.getByRole("heading", { name: "Gallery unavailable" })).toBeVisible();
});

test("admin direct upload reaches ready and persists across dashboard navigation", async ({ page, context }) => {
  await context.addCookies([{ name: "admin_session", value: "local-gallery-testing-only", domain: "localhost", path: "/" }]);
  await page.goto(`/admin/galleries/${gallery.id}`);
  const buffer = await sharp({ create: { width: 600, height: 400, channels: 3, background: { r: 91, g: 48, b: 63 } } }).jpeg().toBuffer();
  const complete = page.waitForResponse((r) => r.url().includes("/uploads/") && r.request().postDataJSON()?.action === "complete");
  await page.locator('input[type="file"]').first().setInputFiles({ name: "Browser-upload.jpg", mimeType: "image/jpeg", buffer });
  expect((await complete).ok()).toBe(true);
  await drain();
  const queue = page.getByRole("complementary", { name: "Photo upload queue" });
  await expect(queue.getByText("Uploads complete")).toBeVisible({ timeout: 15000 });
  await queue.getByRole("button", { name: "Details" }).click();
  await expect(queue.getByText("ready", { exact: true })).toBeVisible({ timeout: 15000 });
  await page.getByRole("link", { name: /Client Galleries/ }).click();
  await expect(queue.getByRole("link", { name: "Browser-upload.jpg" })).toBeVisible();
  await context.clearCookies();
  await page.reload();
  await expect(queue).toHaveCount(0);
});
