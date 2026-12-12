import { test, expect } from "@playwright/test";
import { config } from "dotenv";
import sharp from "sharp";
import { createHash } from "node:crypto";
import { mkdtemp, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { execFileSync } from "node:child_process";
import { db, newGallery, request, origin } from "../gallery-local/support";
import { getGalleryStorage } from "../../lib/galleries/storage";
if (process.env.GALLERY_BROWSER_TEST_STORAGE === "r2") config({ path: ".env.gallery-r2.local", override: true, quiet: true });
let gallery: Awaited<ReturnType<typeof newGallery>>;
test.afterAll(async () => {
  if (!gallery) return;
  const storage = getGalleryStorage();
  for await (const object of storage.list(`galleries/${gallery.id}/`)) await storage.delete(object.key);
  await db.from("client_galleries").delete().eq("id", gallery.id);
});
test("browser-only processing and downloads preserve originals, orientation and privacy without a worker", async ({ page, context }) => {
  gallery = await newGallery({ title: "Browser-only synthetic practice", privacy: "unlisted", preset_id: "none" });
  await context.addCookies([{ name: "admin_session", value: "local-gallery-testing-only", domain: "localhost", path: "/" }]);
  const original = await sharp({ create: { width: 600, height: 400, channels: 3, background: { r: 110, g: 85, b: 60 } } }).jpeg().withExif({ IFD2: { DateTimeOriginal: "2026:12:10 10:30:00", OffsetTimeOriginal: "-08:00" }, IFD3: { GPSLatitudeRef: "N", GPSLatitude: "37/1 0/1 0/1" } }).withMetadata({ orientation: 6 }).withIccProfile("p3").toBuffer();
  await page.goto(`/admin/galleries/${gallery.id}`);
  const errors: string[] = []; page.on("pageerror", (e) => errors.push(e.message));
  const completed = page.waitForResponse((r) => r.url().includes("/derivatives") && r.request().postDataJSON()?.action === "complete", { timeout: 120000 });
  await page.locator('input[type="file"]').first().setInputFiles({ name: "Oriented-original.jpg", mimeType: "image/jpeg", buffer: original });
  const result = await completed;
  expect(result.status(), JSON.stringify(await result.json())).toBe(200);
  await expect(page.getByRole("img", { name: "Oriented-original.jpg", exact: true })).toBeVisible();
  const queue = page.getByRole("complementary", { name: "Photo upload queue" });
  await expect(queue.getByText("Uploads complete", { exact: true })).toBeVisible();
  await expect(queue.getByText(/uploads in progress/)).toHaveCount(0);
  const photoResult = await db.from("gallery_photos").select("*").eq("gallery_id", gallery.id).single();
  expect(photoResult.error).toBeNull(); const photo = photoResult.data!;
  expect(photo).toMatchObject({ status: "ready", width: 400, height: 600, capture_date: "2026-12-10T18:30:00+00:00" });
  const jobs = await db.from("gallery_jobs").select("kind,status").eq("gallery_id", gallery.id);
  expect(jobs.data).toEqual([]);
  const storage = getGalleryStorage();
  const chunks: Buffer[] = []; for await (const chunk of await storage.get(photo.original_key)) chunks.push(Buffer.from(chunk));
  expect(createHash("sha256").update(Buffer.concat(chunks)).digest("hex")).toBe(createHash("sha256").update(original).digest("hex"));
  for (const [kind, item] of Object.entries(photo.derivatives) as [string, { key: string; width: number; height: number }][]) {
    const data: Buffer[] = []; for await (const chunk of await storage.get(item.key)) data.push(Buffer.from(chunk));
    const buffer = Buffer.concat(data), metadata = await sharp(buffer).metadata();
    expect(metadata.exif).toBeUndefined(); expect(metadata.orientation).toBeUndefined();
    expect(metadata.width).toBeLessThanOrEqual(400); expect(metadata.height).toBeLessThanOrEqual(600);
    expect(metadata.format).toBe(kind === "web" ? "jpeg" : "webp");
    if (kind === "preview") {
      const actual = await sharp(buffer).resize(1, 1).raw().toBuffer();
      const reference = await sharp(original).rotate().toColourspace("srgb").resize(1, 1).raw().toBuffer();
      for (let i = 0; i < 3; i++) expect(Math.abs(actual[i] - reference[i])).toBeLessThan(10);
    }
  }
  await request(`/api/admin/galleries/${gallery.id}`, "PATCH", { individual_downloads: false, gallery_downloads: true });
  await request(`/api/admin/galleries/${gallery.id}`, "POST", { action: "publish" });
  await context.clearCookies();
  await page.goto(`/gallery/${gallery.slug}`);
  await expect(page.getByRole("button", { name: "Open Oriented-original.jpg" })).toBeVisible({ timeout: 30000 });
  await page.getByRole("button", { name: /Download gallery/ }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("button", { name: "Prepare download", exact: true }).click();
  let grants = 0;
  await page.route(/\/downloads\/[^/]+\/photo(?:\?|$)/, route => {
    if (++grants === 1) return route.fulfill({ status: 503, json: { error: "Temporarily unavailable" } });
    return route.continue();
  });
  await dialog.getByRole("button", { name: "Prepare ZIP part", exact: true }).click();
  const save = dialog.getByRole("link", { name: /Save gallery-part-1.zip/ });
  await expect(save).toBeVisible({ timeout: 30000 });
  expect(grants).toBe(2);
  const downloaded = page.waitForEvent("download"); await save.click();
  const zip = await downloaded;
  const dir = await mkdtemp(`${tmpdir()}/browser-zip-`);
  try {
    const path = `${dir}/gallery.zip`; await zip.saveAs(path); await writeFile(`${dir}/original.jpg`, original);
    execFileSync("python3", ["-c", "import sys,zipfile,pathlib;z=zipfile.ZipFile(sys.argv[1]);assert z.testzip() is None;assert z.read('Oriented-original.jpg')==pathlib.Path(sys.argv[2]).read_bytes()", path, `${dir}/original.jpg`]);
  } finally { await rm(dir, { recursive: true, force: true }); }
  await expect(dialog.getByRole("button", { name: "Prepare a fresh download" })).toBeVisible();
  expect((await db.from("gallery_jobs").select("status,payload").eq("gallery_id", gallery.id)).data?.every((job) => job.status === "ready" && job.payload.mode === "browser")).toBe(true);
  expect(errors).toEqual([]);
  expect(origin).toBe("http://localhost:3100");
});
