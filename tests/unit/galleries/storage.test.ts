import { afterEach, describe, expect, it } from "vitest";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { Readable } from "node:stream";
import {
  LocalGalleryStorage,
  verifyLocalSignature,
} from "@/lib/galleries/storage/local";
import { originalKey } from "@/lib/galleries/storage/keys";
const gallery = "11111111-1111-4111-8111-111111111111";
const photo = "22222222-2222-4222-8222-222222222222";
const dirs: string[] = [];
afterEach(async () => {
  await Promise.all(
    dirs.splice(0).map((d) => rm(d, { recursive: true, force: true })),
  );
});
async function storage() {
  const root = await mkdtemp(`${tmpdir()}/gallery-test-`);
  dirs.push(root);
  return new LocalGalleryStorage({
    root,
    secret: "test-secret-which-is-long-enough-12345",
    baseUrl: "http://127.0.0.1:7331",
  });
}
describe("gallery storage", () => {
  it("rejects user paths and creates filename-independent keys", () => {
    expect(originalKey(gallery, photo)).toBe(
      `galleries/${gallery}/photos/${photo}/original`,
    );
    expect(() => originalKey("../bad", photo)).toThrow();
  });
  it("preserves original bytes and forbids immutable-key overwrite", async () => {
    const s = await storage();
    const key = originalKey(gallery, photo);
    await s.put(key, Readable.from(Buffer.from("original")), {
      contentType: "image/jpeg",
    });
    expect((await s.head(key))?.bytes).toBe(8);
    const chunks = [];
    for await (const c of await s.get(key)) chunks.push(c);
    expect(Buffer.concat(chunks).toString()).toBe("original");
    await expect(
      s.put(key, Readable.from("changed"), { contentType: "image/jpeg" }),
    ).rejects.toThrow();
  });
  it("binds signatures to method, key and expiry", async () => {
    const s = await storage();
    const url = new URL(
      await s.signGet(originalKey(gallery, photo), { expiresIn: 60 }),
    );
    expect(verifyLocalSignature(url, "GET", s.secret)).toBe(true);
    expect(verifyLocalSignature(url, "PUT", s.secret)).toBe(false);
    url.searchParams.set("expires", "1");
    expect(verifyLocalSignature(url, "GET", s.secret)).toBe(false);
  });
  it("cannot enable local storage in production", () => {
    expect(
      () =>
        new LocalGalleryStorage({
          root: "/tmp",
          secret: "test",
          baseUrl: "http://127.0.0.1",
          production: true,
        }),
    ).toThrow(/production/);
  });
});

it("serves signed HTTP uploads, rejects tampering, and assembles multipart bytes", async () => {
  const { createLocalStorageServer } =
    await import("@/lib/galleries/storage/server");
  const s = await storage();
  const server = createLocalStorageServer(s);
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  try {
    const port = (server.address() as { port: number }).port;
    const local = (value: string) => {
      const u = new URL(value);
      u.port = String(port);
      return u;
    };
    const key = originalKey(gallery, photo);
    const signed = await s.signUpload(key, {
      contentType: "image/jpeg",
      bytes: 8,
    });
    expect(
      (await fetch(local(signed), { method: "PUT", body: "original" })).status,
    ).toBe(200);
    const get = await s.signGet(key);
    expect(await (await fetch(local(get))).text()).toBe("original");
    const bad = local(get);
    bad.searchParams.set("filename", "changed");
    expect((await fetch(bad)).status).toBe(403);
    const multi = originalKey(gallery, "33333333-3333-4333-8333-333333333333");
    const id = await s.startMultipart(multi, "image/jpeg");
    for (const part of [1, 2]) {
      const url = await s.signPart(multi, id, part, 5);
      expect(
        (await fetch(local(url), { method: "PUT", body: `part${part}` }))
          .status,
      ).toBe(200);
    }
    const parts = await s.listParts(multi, id);
    expect(parts).toHaveLength(2);
    await s.completeMultipart(multi, id, parts);
    expect(await (await fetch(local(await s.signGet(multi)))).text()).toBe(
      "part1part2",
    );
  } finally {
    await new Promise<void>((resolve, reject) =>
      server.close((e) => (e ? reject(e) : resolve())),
    );
  }
});
it("signs private R2 requests with short expiry and immutable upload condition", async () => {
  const { S3Client } = await import("@aws-sdk/client-s3");
  const { R2GalleryStorage } = await import("@/lib/galleries/storage/r2");
  const client = new S3Client({
    region: "auto",
    forcePathStyle: true,
    endpoint: "https://example.r2.cloudflarestorage.com",
    credentials: {
      accessKeyId: "local-test-key",
      secretAccessKey: "local-test-secret",
    },
  });
  const s = new R2GalleryStorage(client, "private-gallery");
  const upload = new URL(
    await s.signUpload(originalKey(gallery, photo, "image/jpeg"), {
      contentType: "image/jpeg",
      bytes: 12,
      checksum: "0".repeat(64),
      expiresIn: 9999,
    }),
  );
  expect(upload.searchParams.get("X-Amz-Expires")).toBe("900");
  expect(upload.searchParams.get("X-Amz-SignedHeaders")).toContain("cache-control");
  expect(upload.searchParams.get("X-Amz-SignedHeaders")).toContain(
    "if-none-match",
  );
  expect(upload.searchParams.get("X-Amz-SignedHeaders")).toContain(
    "content-type",
  );
  const part = new URL(
    await s.signPart(originalKey(gallery, photo), "upload-id", 1, 5),
  );
  expect(part.searchParams.get("X-Amz-SignedHeaders")).toContain(
    "content-length",
  );
  const otherSize = new URL(
    await s.signPart(originalKey(gallery, photo), "upload-id", 1, 6),
  );
  expect(part.searchParams.get("X-Amz-Signature")).not.toBe(
    otherSize.searchParams.get("X-Amz-Signature"),
  );
  const get = new URL(
    await s.signGet(originalKey(gallery, photo), {
      filename: "../hello.jpg",
      expiresIn: 9999,
    }),
  );
  expect(get.searchParams.get("X-Amz-Expires")).toBe("300");
  expect(get.searchParams.get("response-content-disposition")).toContain(
    "hello.jpg",
  );
  expect(get.pathname).toContain("/private-gallery/galleries/");
  client.destroy();
});

it("enforces signed multipart length and preserves an earlier valid part on failed retry", async () => {
  const s = await storage();
  const key = originalKey(gallery, photo);
  const id = await s.startMultipart(key, "image/jpeg");
  const signed = new URL(await s.signPart(key, id, 1, 5));
  expect(signed.searchParams.get("bytes")).toBe("5");
  signed.searchParams.set("bytes", "6");
  expect(verifyLocalSignature(signed, "PUT", s.secret)).toBe(false);
  await s.writePart(key, id, 1, 5, Readable.from("valid"));
  await expect(
    s.writePart(key, id, 1, 5, Readable.from("toolong")),
  ).rejects.toThrow(/size|large/);
  await expect(
    s.writePart(key, id, 1, 5, Readable.from("tiny")),
  ).rejects.toThrow(/size/);
  const parts = await s.listParts(key, id);
  expect(parts[0].bytes).toBe(5);
  await expect(
    s.completeMultipart(key, id, [{ ...parts[0], bytes: 6 }]),
  ).rejects.toThrow(/mismatch/);
  await s.completeMultipart(key, id, parts);
  const chunks = [];
  for await (const c of await s.get(key)) chunks.push(c);
  expect(Buffer.concat(chunks).toString()).toBe("valid");
});
