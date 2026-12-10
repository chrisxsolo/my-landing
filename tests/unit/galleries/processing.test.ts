import { expect, it, vi } from "vitest";
import sharp from "sharp";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { createHash } from "node:crypto";
import { processImage } from "@/lib/galleries/workers/image";
it("applies configured derivative dimensions without changing original dimensions", async () => {
  const dir = await mkdtemp(`${tmpdir()}/image-size-test-`);
  vi.stubEnv("GALLERY_PREVIEW_SIZE", "32");
  try {
    const bytes = await sharp({ create: { width: 100, height: 60, channels: 3, background: "red" } }).jpeg().toBuffer();
    const path = `${dir}/original`;
    await writeFile(path, bytes);
    const result = await processImage(path, dir, { mimeType: "image/jpeg", bytes: bytes.length, checksum: "" });
    expect(result.width).toBe(100);
    expect(result.derivatives.preview.width).toBe(32);
    expect((await sharp(path).metadata()).width).toBe(100);
  } finally {
    vi.unstubAllEnvs();
    await rm(dir, { recursive: true, force: true });
  }
});
import {
  archiveNames,
  splitArchiveParts,
} from "@/lib/galleries/workers/archive";
it("auto-orients, strips GPS, preserves bytes, and never upscales", async () => {
  const dir = await mkdtemp(`${tmpdir()}/image-test-`);
  try {
    const bytes = await sharp({
      create: { width: 100, height: 60, channels: 3, background: "red" },
    })
      .jpeg()
      .withExif({
        IFD0: { Orientation: "6" },
        IFD2: { DateTimeOriginal: "2026:12:10 10:30:00", OffsetTimeOriginal: "-08:00" },
        IFD3: { GPSLatitudeRef: "N", GPSLatitude: "37/1 0/1 0/1" },
      })
      .withMetadata({ orientation: 6 })
      .toBuffer();
    const path = `${dir}/original`;
    await writeFile(path, bytes);
    const result = await processImage(path, dir, {
      mimeType: "image/jpeg",
      bytes: bytes.length,
      checksum: createHash("sha256").update(bytes).digest("hex"),
    });
    expect(result.width).toBe(60);
    expect(result.height).toBe(100);
    expect(result.capture_date).toBe("2026-12-10T18:30:00.000Z");
    expect(
      (await sharp(result.derivatives.preview.path).metadata()).format,
    ).toBe("webp");
    expect((await sharp(result.derivatives.web.path).metadata()).format).toBe(
      "jpeg",
    );
    for (const variant of Object.values(result.derivatives)) {
      const m = await sharp(variant.path).metadata();
      expect(m.width).toBe(60);
      expect(m.height).toBe(100);
      expect(m.exif).toBeUndefined();
    }
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
it("rejects fake images and mismatched checksums", async () => {
  const dir = await mkdtemp(`${tmpdir()}/image-test-`);
  try {
    const path = `${dir}/bad`;
    await writeFile(path, "not a JPEG");
    await expect(
      processImage(path, dir, {
        mimeType: "image/jpeg",
        bytes: 10,
        checksum: "",
      }),
    ).rejects.toThrow();
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
it("uses safe unique ZIP filenames and bounded part sizing", () => {
  expect(
    archiveNames(["../photo.jpg", "photo.jpg", "photo (2).jpg", "photo.jpg"]),
  ).toEqual([
    "photo.jpg",
    "photo (2).jpg",
    "photo (2) (2).jpg",
    "photo (3).jpg",
  ]);
  expect(
    splitArchiveParts([{ bytes: 5 }, { bytes: 5 }, { bytes: 5 }], 12),
  ).toHaveLength(2);
  expect(() => splitArchiveParts([{ bytes: 20 }], 12)).toThrow();
});
it("rejects a valid image with an incorrect integrity checksum", async () => {
  const dir = await mkdtemp(`${tmpdir()}/image-test-`);
  try {
    const bytes = await sharp({
      create: { width: 4, height: 4, channels: 3, background: "blue" },
    })
      .png()
      .toBuffer();
    const path = `${dir}/image`;
    await writeFile(path, bytes);
    await expect(
      processImage(path, dir, {
        mimeType: "image/png",
        bytes: bytes.length,
        checksum: "0".repeat(64),
      }),
    ).rejects.toThrow(/checksum/);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
it("streams original ZIP contents with collision-free filenames", async () => {
  const { LocalGalleryStorage } = await import("@/lib/galleries/storage/local");
  const { writeArchive } = await import("@/lib/galleries/workers/archive");
  const { Readable } = await import("node:stream");
  const { execFile } = await import("node:child_process");
  const { promisify } = await import("node:util");
  const dir = await mkdtemp(`${tmpdir()}/zip-test-`);
  try {
    const s = new LocalGalleryStorage({
      root: dir,
      secret: "long-local-test-secret",
      baseUrl: "http://localhost:7331",
    });
    const base = "galleries/11111111-1111-4111-8111-111111111111";
    await s.put(`${base}/a`, Readable.from("one"), {
      contentType: "image/jpeg",
    });
    await s.put(`${base}/b`, Readable.from("two"), {
      contentType: "image/jpeg",
    });
    const names = archiveNames(["../photo.jpg", "photo.jpg"]);
    const key = `${base}/archive.zip`;
    await writeArchive(
      s,
      [
        { key: `${base}/a`, filename: names[0], bytes: 3 },
        { key: `${base}/b`, filename: names[1], bytes: 3 },
      ],
      key,
      100000,
    );
    const run = promisify(execFile);
    const files = await run("unzip", ["-Z1", s.path(key)]);
    expect(files.stdout.trim().split("\n")).toEqual([
      "photo.jpg",
      "photo (2).jpg",
    ]);
    const bytes = await run("unzip", ["-p", s.path(key), "photo.jpg"]);
    expect(bytes.stdout).toBe("one");
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
it.each([100, 1000])(
  "streams %i archive entries without opening every source at once",
  async (count) => {
    const { LocalGalleryStorage } =
      await import("@/lib/galleries/storage/local");
    const { writeArchive } = await import("@/lib/galleries/workers/archive");
    const { Readable } = await import("node:stream");
    const dir = await mkdtemp(`${tmpdir()}/zip-scale-`);
    try {
      const s = new LocalGalleryStorage({
        root: dir,
        secret: "long-local-test-secret",
        baseUrl: "http://localhost:7331",
      });
      const base = "galleries/11111111-1111-4111-8111-111111111111";
      const source = `${base}/original`;
      const image = await sharp({
        create: { width: 2400, height: 1600, channels: 3, background: "blue" },
      })
        .jpeg()
        .toBuffer();
      await s.put(source, Readable.from(image), { contentType: "image/jpeg" });
      let open = 0;
      let maximum = 0;
      const get = s.get.bind(s);
      s.get = async (key) => {
        const stream = await get(key);
        open++;
        maximum = Math.max(maximum, open);
        stream.once("close", () => open--);
        return stream;
      };
      const entries = Array.from({ length: count }, (_, i) => ({
        key: source,
        filename: `photo-${i}.jpg`,
        bytes: image.length,
      }));
      const bytes = await writeArchive(
        s,
        entries,
        `${base}/large.zip`,
        100 * 1024 * 1024,
      );
      expect(bytes).toBeGreaterThan(count * image.length);
      expect(maximum).toBeLessThanOrEqual(2);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  },
  30000,
);
it("rejects oversized ZIP output and cleans up an incomplete local object", async () => {
  const { LocalGalleryStorage } = await import("@/lib/galleries/storage/local");
  const { writeArchive } = await import("@/lib/galleries/workers/archive");
  const { Readable } = await import("node:stream");
  const dir = await mkdtemp(`${tmpdir()}/zip-limit-`);
  try {
    const s = new LocalGalleryStorage({
      root: dir,
      secret: "test-secret",
      baseUrl: "http://localhost:7331",
    });
    const base = "galleries/11111111-1111-4111-8111-111111111111";
    await s.put(`${base}/original`, Readable.from(Buffer.alloc(1024)), {
      contentType: "image/jpeg",
    });
    await expect(
      writeArchive(
        s,
        [{ key: `${base}/original`, filename: "image.jpg", bytes: 1024 }],
        `${base}/limited.zip`,
        100,
      ),
    ).rejects.toThrow(/limit/);
    expect(await s.head(`${base}/limited.zip`)).toBeNull();
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

it("handles an immediate archive upload rejection before the adapter reads the stream", async () => {
  const { writeArchive } = await import("@/lib/galleries/workers/archive");
  const { Readable } = await import("node:stream");
  const storage = {
    get: async () => Readable.from("original"),
    put: async () => {
      throw new Error("upload unavailable");
    },
  } as unknown as import("@/lib/galleries/storage/types").GalleryStorage;
  await expect(
    writeArchive(
      storage,
      [{ key: "source", filename: "photo.jpg", bytes: 8 }],
      "target",
      10000,
    ),
  ).rejects.toThrow("upload unavailable");
  await new Promise((resolve) => setImmediate(resolve));
});

it("closes the active original source when destination upload fails midstream", async () => {
  const { writeArchive } = await import("@/lib/galleries/workers/archive");
  const { Readable } = await import("node:stream");
  const source = new Readable({
    read() {
      this.push(Buffer.alloc(64 * 1024));
    },
  });
  let sourceClosed = false;
  source.once("close", () => {
    sourceClosed = true;
  });
  const storage = {
    get: async () => source,
    put: async (_key: string, output: import("node:stream").Readable) => {
      await new Promise<void>((resolve, reject) => {
        output.once("data", () => resolve());
        output.once("error", reject);
      });
      throw new Error("destination unavailable");
    },
  } as unknown as import("@/lib/galleries/storage/types").GalleryStorage;
  try {
    await expect(
      writeArchive(
        storage,
        [{ key: "source", filename: "photo.jpg", bytes: 64 * 1024 * 1024 }],
        "target",
        100 * 1024 * 1024,
      ),
    ).rejects.toThrow("destination unavailable");
    await new Promise((resolve) => setImmediate(resolve));
    expect(source.destroyed).toBe(true);
    expect(sourceClosed).toBe(true);
  } finally {
    source.destroy();
  }
});
