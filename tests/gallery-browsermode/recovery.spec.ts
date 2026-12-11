import { test, expect } from "@playwright/test";
import sharp from "sharp";
import { mkdtemp, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { db, newGallery } from "../gallery-local/support";
import { getGalleryStorage } from "../../lib/galleries/storage";

test("reselecting after a lost preparation response resumes the immutable original", async ({ page, context }) => {
  test.skip(process.env.GALLERY_BROWSER_TEST_STORAGE === "r2", "Local recovery test");
  const gallery = await newGallery({ title: "Browser recovery test", is_practice: true, preset_id: "none" });
  const directory = await mkdtemp(`${tmpdir()}/gallery-browser-recovery-`);
  const file = `${directory}/transparent.png`;
  const bytes = await sharp({ create: { width: 50, height: 30, channels: 4, background: { r: 0, g: 80, b: 40, alpha: 0 } } }).png().toBuffer();
  await writeFile(file, bytes);
  const storage = getGalleryStorage();
  try {
    await context.addCookies([{ name: "admin_session", value: "local-gallery-testing-only", domain: "localhost", path: "/" }]);
    let lostResponse = false;
    await page.route("**/derivatives", async route => {
      if (!lostResponse && route.request().postDataJSON().action === "begin") {
        lostResponse = true;
        expect((await route.fetch()).status()).toBe(200);
        return route.abort("connectionreset");
      }
      return route.continue();
    });
    await page.goto(`/admin/galleries/${gallery.id}`);
    await page.locator('input[type="file"]').first().setInputFiles(file);
    const queue = page.getByRole("complementary", { name: "Photo upload queue" });
    await expect(queue.getByText("failed", { exact: true })).toBeVisible({ timeout: 30000 });
    const before = await db.from("gallery_photos").select("id,original_key,browser_attempt").eq("gallery_id", gallery.id).single();
    expect(before.error).toBeNull();
    expect(before.data?.browser_attempt?.id).toBeTruthy();
    await page.unroute("**/derivatives");
    await page.reload();
    await expect(queue.getByText("Reselect file", { exact: true })).toBeVisible();
    const completed = page.waitForResponse(r => r.url().includes("/derivatives") && r.request().postDataJSON()?.action === "complete");
    await page.locator('input[type="file"]').first().setInputFiles(file);
    expect((await completed).status()).toBe(200);
    await expect(page.getByRole("img", { name: "transparent.png", exact: true })).toBeVisible();
    await expect(queue.getByText("Uploads complete", { exact: true })).toBeVisible();
    await expect(queue.getByText(/uploads in progress/)).toHaveCount(0);
    const after = await db.from("gallery_photos").select("*").eq("gallery_id", gallery.id).single();
    expect(after.error).toBeNull();
    expect(after.data?.status).toBe("ready");
    expect(after.data?.id).toBe(before.data?.id);
    expect(after.data?.browser_attempt.id).toBe(before.data?.browser_attempt.id);
    const original: Buffer[] = []; for await (const chunk of await storage.get(after.data!.original_key)) original.push(Buffer.from(chunk));
    expect(Buffer.concat(original)).toEqual(bytes);
    const preview: Buffer[] = []; for await (const chunk of await storage.get(after.data!.derivatives.preview.key)) preview.push(Buffer.from(chunk));
    expect((await sharp(Buffer.concat(preview)).stats()).isOpaque).toBe(false);
    const web: Buffer[] = []; for await (const chunk of await storage.get(after.data!.derivatives.web.key)) web.push(Buffer.from(chunk));
    expect([...(await sharp(Buffer.concat(web)).resize(1, 1).raw().toBuffer())]).toEqual([255, 255, 255]);
    expect((await db.from("gallery_jobs").select("id").eq("gallery_id", gallery.id)).data).toEqual([]);
  } finally {
    for await (const object of storage.list(`galleries/${gallery.id}/`)) await storage.delete(object.key);
    await db.from("client_galleries").delete().eq("id", gallery.id);
    await rm(directory, { recursive: true, force: true });
  }
});
