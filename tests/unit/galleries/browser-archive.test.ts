import { expect, it } from "vitest";
import { archiveParts, buildBrowserArchive } from "@/lib/galleries/client/browserArchive";
import { execFileSync } from "node:child_process";
import { mkdtemp, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
it("splits bounded parts, safely deduplicates names and leaves oversized photographs as direct downloads", () => {
  const parts = archiveParts([{ photo_id: "1", filename: "../Photo.jpg", bytes: 600 }, { photo_id: "2", filename: "Photo.jpg", bytes: 600 }, { photo_id: "3", filename: "large.jpg", bytes: 2000 }], 1024);
  expect(parts.map((p) => p.direct)).toEqual([false, false, true]);
  expect(parts[0].entries[0].filename).toBe("Photo.jpg");
  expect(parts[1].entries[0].filename).toBe("Photo (2).jpg");
  expect(parts.filter((p) => !p.direct).every((p) => p.bytes <= 1024)).toBe(true);
});
it("writes valid UTF-8 STORE ZIPs with exact source contents and CRC", async () => {
  const source = new Map([["1", new TextEncoder().encode("original photograph bytes")], ["2", new TextEncoder().encode("second original")]]);
  const part = archiveParts([{ photo_id: "1", filename: "Été.jpg", bytes: source.get("1")!.length }, { photo_id: "2", filename: "Portrait.jpg", bytes: source.get("2")!.length }], 1024)[0];
  const progress: number[] = [];
  const blob = await buildBrowserArchive(part, async (entry) => new Response(source.get(entry.photo_id)!), new AbortController().signal, (n) => progress.push(n));
  expect(blob.size).toBe(part.bytes);
  expect(progress.at(-1)).toBe([...source.values()].reduce((sum, bytes) => sum + bytes.length, 0));
  const dir = await mkdtemp(`${tmpdir()}/browser-archive-unit-`);
  try {
    await writeFile(`${dir}/part.zip`, new Uint8Array(await blob.arrayBuffer()));
    expect(execFileSync("python3", ["-c", "import sys,zipfile;z=zipfile.ZipFile(sys.argv[1]);assert z.testzip() is None;assert z.read('Été.jpg')==b'original photograph bytes';assert z.read('Portrait.jpg')==b'second original';print('valid')", `${dir}/part.zip`], { encoding: "utf8" }).trim()).toBe("valid");
  } finally { await rm(dir, { recursive: true, force: true }); }
});
it("rejects interrupted, oversized or revoked source transfers without producing a partial archive", async () => {
  const part = archiveParts([{ photo_id: "1", filename: "one.jpg", bytes: 4 }], 1024)[0];
  for (const response of [new Response("123"), new Response("12345"), new Response("denied", { status: 403 })]) {
    await expect(buildBrowserArchive(part, async () => response, new AbortController().signal, () => undefined)).rejects.toThrow();
  }
  const stopped = new AbortController(); stopped.abort();
  await expect(buildBrowserArchive(part, async () => new Response("1234"), stopped.signal, () => undefined)).rejects.toMatchObject({ name: "AbortError" });
});
