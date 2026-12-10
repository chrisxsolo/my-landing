/** Opt-in live check. Uses only generated scratch objects; no database or client photos. */
import { config } from "dotenv";
import { randomUUID, createHash } from "node:crypto";
import { chromium } from "@playwright/test";
import { getGalleryStorage, originalKey } from "../lib/galleries/storage";
import { GALLERY_CACHE_CONTROL } from "../lib/galleries/constants";
config({ path: ".env.gallery-r2.local", override: true, quiet: true });
async function main() {
  if (process.env.GALLERY_STORAGE_DRIVER !== "r2")
    throw new Error("Configure the separate R2 check environment first");
  const storage = getGalleryStorage();
  const gallery = randomUUID();
  const keys = [
    originalKey(gallery, randomUUID(), "image/jpeg"),
    originalKey(gallery, randomUUID(), "image/jpeg"),
  ];
  const browser = await chromium.launch();
  const page = await browser.newPage();
  await page.route("http://localhost:3100/r2-connection-check", (route) =>
    route.fulfill({
      contentType: "text/html",
      body: "<!doctype html><title>R2 connection check</title>",
    }),
  );
  await page.goto("http://localhost:3100/r2-connection-check");
  let multipart: string | undefined;
  try {
    const bytes = Buffer.from("SoloXSnaps synthetic connection check");
    const checksum = createHash("sha256").update(bytes).digest("hex");
    const url = await storage.signUpload(keys[0], {
      bytes: bytes.length,
      contentType: "image/jpeg",
      checksum,
    });
    const uploaded = await page.evaluate(
      async ({ url, bytes, cache }) => {
        const first = await fetch(url, {
          method: "PUT",
          headers: {
            "Content-Type": "image/jpeg",
            "Cache-Control": cache,
            "If-None-Match": "*",
          },
          body: new Uint8Array(bytes),
        });
        const duplicate = await fetch(url, {
          method: "PUT",
          headers: {
            "Content-Type": "image/jpeg",
            "Cache-Control": cache,
            "If-None-Match": "*",
          },
          body: new Uint8Array(bytes),
        });
        return {
          status: first.status,
          etag: !!first.headers.get("ETag"),
          duplicate: duplicate.status,
        };
      },
      { url, bytes: [...bytes], cache: GALLERY_CACHE_CONTROL },
    );
    if (uploaded.status !== 200 || !uploaded.etag || uploaded.duplicate !== 412)
      throw new Error(
        `Browser immutable upload failed: ${JSON.stringify(uploaded)}`,
      );
    const download = await storage.signGet(keys[0]);
    const read = await page.evaluate(async (url) => {
      const r = await fetch(url);
      return {
        status: r.status,
        bytes: [...new Uint8Array(await r.arrayBuffer())],
        cache: r.headers.get("cache-control"),
      };
    }, download);
    if (
      read.status !== 200 ||
      !Buffer.from(read.bytes).equals(bytes) ||
      read.cache !== GALLERY_CACHE_CONTROL
    )
      throw new Error(
        "Browser signed download integrity/cache verification failed",
      );
    console.log(
      "PASS: browser signed PUT, exposed ETag, immutable overwrite rejection, signed GET integrity and private cache policy",
    );
    multipart = await storage.startMultipart(keys[1], "image/jpeg");
    const partBuffers = [
      Buffer.alloc(6 * 1024 * 1024, 65),
      Buffer.alloc(1024, 66),
    ];
    for (const [i, part] of partBuffers.entries()) {
      const signed = await storage.signPart(
        keys[1],
        multipart,
        i + 1,
        part.length,
      );
      const result = await page.evaluate(
        async ({ url, size, value }) => {
          const r = await fetch(url, {
            method: "PUT",
            body: new Uint8Array(size).fill(value),
          });
          return { status: r.status, etag: !!r.headers.get("ETag") };
        },
        { url: signed, size: part.length, value: part[0] },
      );
      if (result.status !== 200 || !result.etag)
        throw new Error("Browser multipart upload failed");
    }
    const parts = await storage.listParts(keys[1], multipart);
    if (parts.length !== 2) throw new Error("Multipart resume listing failed");
    await storage.completeMultipart(keys[1], multipart, parts);
    multipart = undefined;
    const hash = createHash("sha256");
    for await (const chunk of await storage.get(keys[1])) hash.update(chunk);
    if (
      hash.digest("hex") !==
      createHash("sha256").update(Buffer.concat(partBuffers)).digest("hex")
    )
      throw new Error("Multipart integrity failed");
    console.log(
      "PASS: browser multipart PUT, server part listing/completion, original byte integrity",
    );
  } finally {
    if (multipart) await storage.abortMultipart(keys[1], multipart);
    await Promise.all(keys.map((key) => storage.delete(key)));
    await browser.close();
    console.log(
      "Scratch objects removed; no gallery database or client files changed.",
    );
  }
}
main().catch((error) => {
  console.error(
    "R2 verification failed:",
    error instanceof Error ? error.message : "Unknown failure",
  );
  process.exitCode = 1;
});
