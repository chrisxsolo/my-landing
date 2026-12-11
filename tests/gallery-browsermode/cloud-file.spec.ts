import { test, expect, type Page } from "@playwright/test";
import sharp from "sharp";
import { db, newGallery } from "../gallery-local/support";
import { getGalleryStorage } from "../../lib/galleries/storage";

async function blockCloudRead(page: Page) {
  await page.addInitScript(() => {
    const NativeReader = window.FileReader;
    const state = window as typeof window & { cloudAborts: number; pageIdentity: string };
    state.cloudAborts = 0;
    state.pageIdentity = crypto.randomUUID();
    window.FileReader = class extends NativeReader {
      private cloud = false;
      readAsArrayBuffer(blob: Blob) {
        if (blob instanceof File && blob.name === "cloud-only.jpg") {
          this.cloud = true;
          Object.defineProperty(this, "readyState", { value: 1, configurable: true });
          return;
        }
        super.readAsArrayBuffer(blob);
      }
      abort() {
        if (!this.cloud) return super.abort();
        state.cloudAborts++;
        Object.defineProperty(this, "readyState", { value: 2, configurable: true });
        this.dispatchEvent(new ProgressEvent("abort"));
      }
    };
  });
}
async function choose(page: Page, name: string, buffer: Buffer) {
  const selected = page.waitForEvent("filechooser");
  await page.getByRole("button", { name: "Upload photos", exact: true }).click();
  await (await selected).setFiles({ name, mimeType: "image/jpeg", buffer });
}
for (const action of ["cancel", "trash"] as const) {
  test(`${action} releases a stalled cloud read and permits uploading in another gallery`, async ({ page, context }) => {
    test.skip(process.env.GALLERY_BROWSER_TEST_STORAGE === "r2", "Local synthetic test");
    const first = await newGallery({ title: `Cloud source ${action}`, preset_id: "none" });
    const next = await newGallery({ title: `Local source ${action}`, preset_id: "none" });
    const storage = getGalleryStorage();
    try {
      await blockCloudRead(page);
      await context.addCookies([{ name: "admin_session", value: "local-gallery-testing-only", domain: "localhost", path: "/" }]);
      const bytes = await sharp({ create: { width: 120, height: 80, channels: 3, background: "grey" } }).jpeg().toBuffer();
      await page.goto(`/admin/galleries/${first.id}`);
      const identity = await page.evaluate(() => (window as typeof window & { pageIdentity: string }).pageIdentity);
      await choose(page, "cloud-only.jpg", bytes);
      const queue = page.getByRole("complementary", { name: "Photo upload queue" });
      await expect(queue.getByText("hashing", { exact: true })).toBeVisible();
      if (action === "cancel") await queue.getByRole("button", { name: "Cancel", exact: true }).click();
      else {
        await page.getByRole("button", { name: "More gallery actions" }).click();
        await page.getByRole("button", { name: "Move to trash", exact: true }).click();
        const modal = page.getByRole("dialog");
        await modal.getByRole("textbox").fill(first.title);
        await modal.getByRole("button", { name: "Confirm", exact: true }).click();
      }
      await expect(queue.getByText("Uploads complete", { exact: true })).toBeVisible();
      await expect(queue.getByText(/uploads in progress/)).toHaveCount(0);
      expect(await page.evaluate(() => (window as typeof window & { cloudAborts: number }).cloudAborts)).toBe(1);
      const canceled = await db.from("gallery_photos").select("id").eq("gallery_id", first.id);
      expect(canceled.error).toBeNull();
      expect(canceled.data).toEqual([]);
      await page.getByRole("link", { name: "← Client Galleries", exact: true }).click();
      await page.locator(`a[href="/admin/galleries/${next.id}"]`).first().click();
      expect(await page.evaluate(() => (window as typeof window & { pageIdentity: string }).pageIdentity)).toBe(identity);
      await choose(page, "local-original.jpg", bytes);
      await expect(page.getByRole("img", { name: "local-original.jpg", exact: true })).toBeVisible({ timeout: 30000 });
      await expect(queue.getByText("Uploads complete", { exact: true })).toBeVisible();
      await expect(queue.getByText(/uploads in progress/)).toHaveCount(0);
      const result = await db.from("gallery_photos").select("status").eq("gallery_id", next.id).single();
      expect(result.error).toBeNull();
      expect(result.data?.status).toBe("ready");
    } finally {
      for (const gallery of [first, next]) {
        for await (const object of storage.list(`galleries/${gallery.id}/`)) await storage.delete(object.key);
        await db.from("client_galleries").delete().eq("id", gallery.id);
      }
    }
  });
}
