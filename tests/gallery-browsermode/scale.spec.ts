import { test, expect, type Page, type Download } from "@playwright/test";
import sharp from "sharp";
import { createHash } from "node:crypto";
import { mkdtemp, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { execFileSync } from "node:child_process";
import { db, newGallery, request, publish } from "../gallery-local/support";
import { getGalleryStorage } from "../../lib/galleries/storage";

if (process.env.GALLERY_STORAGE_DRIVER !== "local")
  throw new Error("Browser scale tests require isolated local object storage");
test.setTimeout(600_000);
const galleries: string[] = [];
type Fixture = { name: string; mimeType: string; buffer: Buffer };
type Manifest = {
  mode: string;
  entries: { photo_id: string; filename: string }[];
};

test.afterEach(async () => {
  const storage = getGalleryStorage();
  for (const id of galleries.splice(0)) {
    for await (const object of storage.list(`galleries/${id}/`))
      await storage.delete(object.key);
    const deleted = await db.from("client_galleries").delete().eq("id", id);
    expect(deleted.error).toBeNull();
  }
});

async function fixtures(count: number): Promise<Fixture[]> {
  const result: Fixture[] = [];
  for (let i = 0; i < count; i++) {
    const buffer = await sharp({
      create: {
        width: 32,
        height: 24,
        channels: 3,
        background: { r: i % 256, g: Math.floor(i / 256), b: 90 },
      },
    })
      .jpeg()
      .withExif({ IFD0: { ImageDescription: `Browser scale photo ${i}` } })
      .toBuffer();
    result.push({
      name: `Scale-${String(i + 1).padStart(4, "0")}.jpg`,
      mimeType: "image/jpeg",
      buffer,
    });
  }
  expect(
    new Set(
      result.map((file) =>
        createHash("sha256").update(file.buffer).digest("hex"),
      ),
    ).size,
  ).toBe(count);
  return result;
}

async function awaitReady(page: Page, id: string, count: number) {
  let lastReport = -1;
  await expect
    .poll(
      async () => {
        const result = await db
          .from("gallery_photos")
          .select("id", { count: "exact", head: true })
          .eq("gallery_id", id)
          .eq("status", "ready");
        expect(result.error).toBeNull();
        const ready = result.count ?? 0;
        const report = Math.floor(ready / 100);
        if (report !== lastReport) {
          console.log(`Browser scale ${count}: ${ready}/${count} ready`);
          lastReport = report;
        }
        const failed = await page.evaluate(() => {
          const rows = JSON.parse(
            localStorage.getItem("draft_gallery_uploads") || "[]",
          );
          return rows
            .filter((row: { state: string }) => row.state === "failed")
            .map((row: { name: string; error?: string }) => ({
              name: row.name,
              error: row.error,
            }));
        });
        expect(failed).toEqual([]);
        return ready;
      },
      { timeout: 480_000, intervals: [1000, 2000, 3000] },
    )
    .toBe(count);
  const jobs = await db
    .from("gallery_jobs")
    .select("kind,status")
    .eq("gallery_id", id);
  expect(jobs.error).toBeNull();
  expect(jobs.data).toEqual([]);
}

async function verifyPagination(slug: string, expectedIds: string[]) {
  let offset: number | null = 0;
  const actualIds: string[] = [];
  while (offset !== null) {
    const result = await request(
      `/api/galleries/${slug}/photos?offset=${offset}`,
      "GET",
      undefined,
      "",
    );
    expect(result.response.status).toBe(200);
    expect(result.data.photos.length).toBeLessThanOrEqual(60);
    actualIds.push(
      ...result.data.photos.map((photo: { id: string }) => photo.id),
    );
    const next: number | null = result.data.next;
    if (next !== null) expect(next).toBeGreaterThan(offset);
    offset = next;
  }
  expect(actualIds.sort()).toEqual([...expectedIds].sort());
}

async function downloadAndVerify(
  page: Page,
  files: Fixture[],
  expectedIds: string[],
) {
  await page.getByRole("button", { name: /Download gallery/ }).click();
  const dialog = page.getByRole("dialog");
  const responsePromise = page.waitForResponse(
    (response) =>
      new URL(response.url()).pathname.endsWith("/downloads") &&
      response.request().method() === "POST",
    { timeout: 30_000 },
  );
  await dialog
    .getByRole("button", { name: "Prepare download", exact: true })
    .click();
  const response = await responsePromise;
  expect(response.status()).toBe(202);
  const manifest = (await response.json()) as Manifest;
  expect(manifest.mode).toBe("browser");
  expect(manifest.entries.map((entry) => entry.photo_id).sort()).toEqual(
    [...expectedIds].sort(),
  );
  expect(manifest.entries.map((entry) => entry.filename).sort()).toEqual(
    files.map((file) => file.name).sort(),
  );
  await dialog
    .getByRole("button", { name: "Prepare ZIP part", exact: true })
    .click();
  const save = dialog.getByRole("link", { name: /Save gallery-part-1.zip/ });
  await expect(save).toBeVisible({ timeout: 180_000 });
  const downloaded = page.waitForEvent("download");
  await save.click();
  const zip = await downloaded;
  await verifyZip(zip, files);
}

async function verifyZip(zip: Download, files: Fixture[]) {
  const directory = await mkdtemp(`${tmpdir()}/browser-scale-zip-`);
  try {
    await zip.saveAs(`${directory}/gallery.zip`);
    await writeFile(
      `${directory}/hashes.json`,
      JSON.stringify(
        Object.fromEntries(
          files.map((file) => [
            file.name,
            createHash("sha256").update(file.buffer).digest("hex"),
          ]),
        ),
      ),
    );
    execFileSync("python3", [
      "-c",
      "import sys,zipfile,json,hashlib; z=zipfile.ZipFile(sys.argv[1]); expected=json.load(open(sys.argv[2])); assert z.testzip() is None; assert len(z.namelist())==len(expected); assert set(z.namelist())==set(expected); assert all(hashlib.sha256(z.read(name)).hexdigest()==checksum for name,checksum in expected.items())",
      `${directory}/gallery.zip`,
      `${directory}/hashes.json`,
    ]);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
}

async function verifiedPhotoIds(id: string, count: number) {
  const result = await db
    .from("gallery_photos")
    .select("id,checksum,status")
    .eq("gallery_id", id)
    .range(0, count);
  expect(result.error).toBeNull();
  const photos = result.data!;
  expect(photos).toHaveLength(count);
  expect(new Set(photos.map((photo) => photo.id)).size).toBe(count);
  expect(new Set(photos.map((photo) => photo.checksum)).size).toBe(count);
  expect(photos.every((photo) => photo.status === "ready")).toBe(true);
  return photos.map((photo) => photo.id);
}

async function verifyBrowserJob(id: string) {
  const jobs = await db
    .from("gallery_jobs")
    .select("kind,status,payload")
    .eq("gallery_id", id);
  expect(jobs.error).toBeNull();
  expect(jobs.data).toHaveLength(1);
  expect(jobs.data![0]).toMatchObject({
    kind: "zip",
    status: "ready",
    payload: { mode: "browser" },
  });
}

for (const count of [100, 1000]) {
  test(`browser uploads and downloads ${count} distinct photographs without a worker`, async ({
    page,
    context,
  }) => {
    const started = Date.now();
    const gallery = await newGallery({
      title: `${count} browser scale photographs`,
      privacy: "unlisted",
      preset_id: "none",
    });
    galleries.push(gallery.id);
    const files = await fixtures(count);
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await context.addCookies([
      {
        name: "admin_session",
        value: "local-gallery-testing-only",
        domain: "localhost",
        path: "/",
      },
    ]);
    await page.goto(`/admin/galleries/${gallery.id}`);
    await page.locator('input[type="file"]').first().setInputFiles(files);
    await awaitReady(page, gallery.id, count);
    const ids = await verifiedPhotoIds(gallery.id, count);
    await publish(gallery.id);
    await verifyPagination(gallery.slug, ids);
    await context.clearCookies();
    await page.goto(`/gallery/${gallery.slug}`);
    await downloadAndVerify(page, files, ids);
    await verifyBrowserJob(gallery.id);
    expect(errors).toEqual([]);
    console.log(
      `Browser scale ${count}: upload, pagination, manifest and ZIP bytes verified in ${((Date.now() - started) / 1000).toFixed(1)}s`,
    );
  });
}
