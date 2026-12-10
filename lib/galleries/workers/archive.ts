import { ZipArchive } from "archiver";
import { PassThrough, Transform, Readable } from "node:stream";
import { once } from "node:events";
import { finished } from "node:stream/promises";
import type { GalleryStorage } from "../storage/types";
import { safeDownloadFilename } from "../storage/keys";
import { PermanentGalleryError } from "./image";
export function archiveNames(filenames: string[]) {
  const used = new Set<string>();
  return filenames.map((raw) => {
    const safe = safeDownloadFilename(raw);
    const at = safe.lastIndexOf(".");
    const base = at > 0 ? safe.slice(0, at) : safe;
    const ext = at > 0 ? safe.slice(at) : "";
    let name = safe;
    let n = 2;
    while (used.has(name.toLowerCase())) name = `${base} (${n++})${ext}`;
    used.add(name.toLowerCase());
    return name;
  });
}
export function splitArchiveParts<T extends { bytes: number }>(
  items: T[],
  maxBytes: number,
): T[][] {
  const parts: T[][] = [];
  let part: T[] = [];
  let total = 0;
  for (const item of items) {
    if (item.bytes > maxBytes)
      throw new PermanentGalleryError("A file exceeds the ZIP part size");
    if (part.length && total + item.bytes > maxBytes) {
      parts.push(part);
      part = [];
      total = 0;
    }
    part.push(item);
    total += item.bytes;
  }
  if (part.length) parts.push(part);
  return parts;
}
export interface ArchiveEntry {
  key: string;
  filename: string;
  bytes: number;
}
export async function writeArchive(
  storage: GalleryStorage,
  entries: ArchiveEntry[],
  target: string,
  maxBytes: number,
  checkLease: () => void = () => {},
) {
  const flow = new ArchiveFlow(maxBytes, checkLease);
  const upload = Promise.resolve().then(() =>
    storage.put(target, flow.output, { contentType: "application/zip" }),
  );
  upload.catch(flow.fail);
  try {
    for (const entry of entries)
      await appendEntry(flow, storage, entry, checkLease);
    await Promise.race([flow.zip.finalize(), flow.failure]);
    await upload;
    return flow.bytes();
  } catch (error) {
    flow.fail(error as Error);
    await upload.catch(() => undefined);
    throw error;
  }
}

class ArchiveFlow {
  readonly zip = new ZipArchive({ store: true, forceZip64: true });
  readonly output = new PassThrough();
  readonly bound: Transform;
  readonly failure: Promise<never>;
  private count = 0;
  private failureReason: Error | undefined;
  private active: Readable | undefined;
  private rejectFailure!: (error: Error) => void;
  constructor(maxBytes: number, checkLease: () => void) {
    this.failure = new Promise<never>((_, reject) => {
      this.rejectFailure = reject;
    });
    // The owning operation awaits this rejection; attach ownership before I/O.
    void this.failure.catch(() => undefined);
    this.bound = new Transform({
      transform: (chunk, _, callback) => {
        try {
          checkLease();
          this.count += chunk.length;
          if (this.count > maxBytes)
            throw new PermanentGalleryError(
              "ZIP part exceeds configured limit",
            );
          callback(null, chunk);
        } catch (error) {
          callback(error as Error);
        }
      },
    });
    this.zip.on("error", this.fail);
    this.zip.on("warning", this.fail);
    this.bound.on("error", this.fail);
    this.output.on("error", this.fail);
    this.zip.pipe(this.bound).pipe(this.output);
  }
  readonly fail = (error: Error) => {
    if (this.failureReason) return;
    this.failureReason = error;
    this.rejectFailure(error);
    this.active?.destroy();
    this.zip.destroy(error);
    this.bound.destroy(error);
    this.output.destroy(error);
  };
  check() {
    if (this.failureReason) throw this.failureReason;
  }
  source(stream: Readable) {
    this.active = stream;
    if (this.failureReason) {
      stream.destroy();
      throw this.failureReason;
    }
  }
  clearSource() {
    this.active = undefined;
  }
  bytes() {
    return this.count;
  }
}

async function appendEntry(
  flow: ArchiveFlow,
  storage: GalleryStorage,
  entry: ArchiveEntry,
  checkLease: () => void,
) {
  checkLease();
  flow.check();
  const source = await storage.get(entry.key);
  const closed = finished(source).catch(() => undefined);
  source.on("error", flow.fail);
  try {
    flow.source(source);
    checkLease();
    flow.check();
    const appended = once(flow.zip, "entry");
    flow.zip.append(source, { name: entry.filename });
    await Promise.race([appended, flow.failure]);
  } finally {
    source.destroy();
    await closed;
    // Clearing ownership must not hide the original operation error.
    flow.clearSource();
  }
}
