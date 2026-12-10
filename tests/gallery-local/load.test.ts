import { it, expect } from "vitest";
import { newGallery, upload, drain, publish, request, db } from "./support";
import sharp from "sharp";
import { writeFile, mkdir } from "node:fs/promises";
async function limited<T>(
  items: T[],
  limit: number,
  fn: (item: T, index: number) => Promise<void>,
) {
  let next = 0;
  await Promise.all(
    Array.from({ length: limit }, async () => {
      while (next < items.length) {
        const i = next++;
        await fn(items[i], i);
      }
    }),
  );
}
for (const count of [100, 1000])
  it(`uploads, processes and paginates ${count} synthetic photographs`, async () => {
    const gallery = await newGallery({
      title: `${count} photograph load test`,
      privacy: "unlisted",
    });
    const buffer = await sharp({
      create: {
        width: 320,
        height: 480,
        channels: 3,
        background: { r: 154, g: 139, b: 124 },
      },
    })
      .jpeg({ quality: 90 })
      .toBuffer();
    let uploaded = 0;
    await limited(
      Array.from({ length: count }, (_, i) => i),
      6,
      async (_, i) => {
        await upload(
          gallery.id,
          `Portrait-${String(i + 1).padStart(4, "0")}.jpg`,
          buffer,
        );
        uploaded++;
        if (uploaded % 100 === 0)
          console.log(`${count}-photo test uploaded ${uploaded}`);
      },
    );
    await Promise.all([drain(), drain()]);
    const result = await db
      .from("gallery_photos")
      .select("id", { count: "exact", head: true })
      .eq("gallery_id", gallery.id)
      .eq("status", "ready");
    expect(result.error).toBeNull();
    expect(result.count).toBe(count);
    await publish(gallery.id);
    let next: number | null = 0,
      total = 0;
    while (next !== null) {
      const page = await request(
        `/api/galleries/${gallery.slug}/photos?offset=${next}`,
        "GET",
        undefined,
        "",
      );
      expect(page.response.status).toBe(200);
      expect(page.data.photos.length).toBeLessThanOrEqual(60);
      total += page.data.photos.length;
      next = page.data.next;
    }
    expect(total).toBe(count);
    await mkdir("/tmp/gallery-evidence", { recursive: true });
    await writeFile(
      `/tmp/gallery-evidence/load-${count}.json`,
      JSON.stringify({
        count,
        gallery_id: gallery.id,
        slug: gallery.slug,
        uploaded,
        processed: result.count,
        browsed: total,
        fixture_dimensions: [320, 480],
        fixture_bytes: buffer.length,
      }),
    );
  }, 600000);
