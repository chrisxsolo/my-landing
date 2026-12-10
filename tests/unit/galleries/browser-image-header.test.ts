import { expect, it } from "vitest";
import sharp from "sharp";
import { inspectBrowserImage } from "@/lib/galleries/client/imageHeader";
it.each(["jpeg", "png", "webp"] as const)("inspects static %s dimensions before decoding", async (format) => {
  const bytes = await sharp({ create: { width: 80, height: 120, channels: 3, background: "red" } })[format]().toBuffer();
  expect(await inspectBrowserImage(new Blob([new Uint8Array(bytes)]))).toMatchObject({ width: 80, height: 120, mime: `image/${format === "jpeg" ? "jpeg" : format}` });
});
it("reads EXIF capture time separately without treating file timestamps as capture dates", async () => {
  const bytes = await sharp({ create: { width: 100, height: 60, channels: 3, background: "red" } }).jpeg().withExif({ IFD2: { DateTimeOriginal: "2026:12:10 10:30:00", OffsetTimeOriginal: "-08:00" } }).toBuffer();
  expect((await inspectBrowserImage(new Blob([new Uint8Array(bytes)]))).capture_date).toBe("2026-12-10T18:30:00.000Z");
  await expect(inspectBrowserImage(new Blob(["not an image"]))).rejects.toThrow("static JPEG");
});
