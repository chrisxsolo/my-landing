import {
  createHmac,
  timingSafeEqual,
  randomUUID,
  createHash,
} from "node:crypto";
import {
  mkdir,
  stat,
  readFile,
  writeFile,
  readdir,
  rm,
  rename,
} from "node:fs/promises";
import { createReadStream, createWriteStream } from "node:fs";
import { dirname, join } from "node:path";
import { Readable, Transform } from "node:stream";
import { pipeline } from "node:stream/promises";
import {
  MEDIA_TTL_SECONDS,
  UPLOAD_TTL_SECONDS,
  MULTIPART_PART_BYTES,
} from "../constants";
import { assertKey } from "./keys";
import type {
  GalleryStorage,
  SignedGetOptions,
  UploadOptions,
  StoragePart,
} from "./types";
interface LocalOptions {
  root: string;
  secret: string;
  baseUrl: string;
  production?: boolean;
}
function signingText(url: URL, method: string) {
  const params = new URLSearchParams(url.searchParams);
  params.delete("signature");
  params.sort();
  return `${method}\n${url.pathname}\n${params.toString()}`;
}
export function verifyLocalSignature(
  url: URL,
  method: string,
  secret: string,
  now = Date.now(),
) {
  const expires = Number(url.searchParams.get("expires"));
  const sig = url.searchParams.get("signature") ?? "";
  if (
    !Number.isSafeInteger(expires) ||
    expires * 1000 <= now ||
    expires * 1000 > now + UPLOAD_TTL_SECONDS * 1000 ||
    !/^[a-f0-9]{64}$/.test(sig)
  )
    return false;
  const expected = createHmac("sha256", secret)
    .update(signingText(url, method))
    .digest();
  return timingSafeEqual(Buffer.from(sig, "hex"), expected);
}
export class LocalGalleryStorage implements GalleryStorage {
  readonly root: string;
  readonly secret: string;
  readonly baseUrl: string;
  constructor(o: LocalOptions) {
    if (
      o.production ||
      process.env.NODE_ENV === "production" ||
      process.env.VERCEL_ENV === "production"
    )
      throw new Error("Local gallery storage is forbidden in production");
    if (
      !["127.0.0.1", "localhost", "[::1]"].includes(new URL(o.baseUrl).hostname)
    )
      throw new Error("Local storage must use loopback");
    this.root = o.root;
    this.secret = o.secret;
    this.baseUrl = o.baseUrl;
  }
  path(key: string) {
    return join(this.root, assertKey(key));
  }
  private sign(
    method: string,
    key: string,
    params: Record<string, string>,
    seconds: number,
  ) {
    const u = new URL(`/objects/${assertKey(key)}`, this.baseUrl);
    for (const [k, v] of Object.entries(params)) u.searchParams.set(k, v);
    u.searchParams.set(
      "expires",
      String(Math.floor(Date.now() / 1000) + seconds),
    );
    u.searchParams.set(
      "signature",
      createHmac("sha256", this.secret)
        .update(signingText(u, method))
        .digest("hex"),
    );
    return u.toString();
  }
  async signUpload(key: string, o: UploadOptions) {
    return this.sign(
      "PUT",
      key,
      {
        contentType: o.contentType,
        ...(o.bytes === undefined ? {} : { bytes: String(o.bytes) }),
        ...(o.checksum ? { checksum: o.checksum } : {}),
      },
      Math.min(o.expiresIn ?? UPLOAD_TTL_SECONDS, UPLOAD_TTL_SECONDS),
    );
  }
  async signGet(key: string, o: SignedGetOptions = {}) {
    return this.sign(
      "GET",
      key,
      o.filename ? { filename: o.filename } : {},
      Math.min(o.expiresIn ?? MEDIA_TTL_SECONDS, MEDIA_TTL_SECONDS),
    );
  }
  async head(key: string) {
    try {
      const info = await stat(this.path(key));
      const meta = JSON.parse(
        await readFile(`${this.path(key)}.metadata`, "utf8"),
      );
      return {
        key,
        bytes: info.size,
        contentType: String(meta.contentType),
        etag: String(meta.etag),
      };
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code === "ENOENT") return null;
      throw e;
    }
  }
  async get(key: string) {
    return createReadStream(this.path(key));
  }
  async put(key: string, body: Readable, o: UploadOptions) {
    const file = this.path(key);
    await mkdir(dirname(file), { recursive: true });
    const hash = createHash("sha256");
    let bytes = 0;
    const meter = new Transform({
      transform(chunk, _, cb) {
        bytes += chunk.length;
        if (o.bytes !== undefined && bytes > o.bytes)
          return cb(new Error("Upload exceeds declared size"));
        hash.update(chunk);
        cb(null, chunk);
      },
    });
    let created = false;
    const output = createWriteStream(file, { flags: "wx" });
    output.on("open", () => {
      created = true;
    });
    try {
      await pipeline(body, meter, output);
      const etag = hash.digest("hex");
      if (o.bytes !== undefined && o.bytes !== bytes)
        throw new Error("Upload size mismatch");
      if (o.checksum && o.checksum !== etag)
        throw new Error("Upload checksum mismatch");
      await writeFile(
        `${file}.metadata`,
        JSON.stringify({ contentType: o.contentType, etag }),
      );
      return { key, bytes, contentType: o.contentType, etag };
    } catch (e) {
      if (created) await rm(file, { force: true });
      throw e;
    }
  }
  async delete(key: string) {
    await rm(this.path(key), { force: true });
    await rm(`${this.path(key)}.metadata`, { force: true });
  }
  async *list(prefix: string) {
    const base = prefix === "galleries/" ? join(this.root, "galleries") : this.path(prefix);
    let entries;
    try {
      entries = await readdir(base, { recursive: true, withFileTypes: true });
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code === "ENOENT") return;
      throw e;
    }
    for (const entry of entries)
      if (entry.isFile() && !entry.name.endsWith(".metadata")) {
        const key = join(entry.parentPath, entry.name).slice(
          this.root.length + 1,
        );
        const info = await this.head(key);
        if (info) yield info;
      }
  }
  private multipartPath(uploadId: string) {
    if (!/^[a-f0-9-]{36}$/.test(uploadId)) throw new Error("Invalid upload ID");
    return join(this.root, ".multipart", uploadId);
  }
  async multipartInfo(key: string, uploadId: string) {
    const path = this.multipartPath(uploadId);
    const info = JSON.parse(await readFile(join(path, "info.json"), "utf8"));
    if (info.key !== assertKey(key)) throw new Error("Upload key mismatch");
    return { ...info, path } as {
      key: string;
      contentType: string;
      path: string;
    };
  }
  async startMultipart(key: string, contentType: string) {
    const uploadId = randomUUID();
    const path = this.multipartPath(uploadId);
    await mkdir(path, { recursive: true });
    await writeFile(
      join(path, "info.json"),
      JSON.stringify({ key: assertKey(key), contentType }),
    );
    return uploadId;
  }
  async signPart(
    key: string,
    uploadId: string,
    partNumber: number,
    expectedBytes: number,
  ) {
    validatePartBytes(expectedBytes);
    await this.multipartInfo(key, uploadId);
    if (!Number.isInteger(partNumber) || partNumber < 1 || partNumber > 10000)
      throw new Error("Invalid multipart part");
    return this.sign(
      "PUT",
      key,
      {
        uploadId,
        partNumber: String(partNumber),
        bytes: String(expectedBytes),
      },
      UPLOAD_TTL_SECONDS,
    );
  }
  async writePart(
    key: string,
    uploadId: string,
    partNumber: number,
    expectedBytes: number,
    body: Readable,
  ) {
    const { path } = await this.multipartInfo(key, uploadId);
    if (!Number.isInteger(partNumber) || partNumber < 1 || partNumber > 10000)
      throw new Error("Invalid multipart part");
    validatePartBytes(expectedBytes);
    const hash = createHash("sha256");
    let bytes = 0;
    const meter = new Transform({
      transform(chunk, _, cb) {
        bytes += chunk.length;
        if (bytes > expectedBytes)
          return cb(new Error("Multipart size exceeds expected bytes"));
        hash.update(chunk);
        cb(null, chunk);
      },
    });
    const pending = join(path, `pending-${randomUUID()}`);
    try {
      await pipeline(body, meter, createWriteStream(pending, { flags: "wx" }));
      if (bytes !== expectedBytes) throw new Error("Multipart size mismatch");
      const part = { partNumber, etag: hash.digest("hex"), bytes };
      await rename(pending, join(path, `${partNumber}-${part.etag}`));
      await writeFile(`${pending}.json`, JSON.stringify(part));
      await rename(`${pending}.json`, join(path, `${partNumber}.json`));
      return part;
    } finally {
      await rm(pending, { force: true });
      await rm(`${pending}.json`, { force: true });
    }
  }
  async listParts(key: string, uploadId: string) {
    const { path } = await this.multipartInfo(key, uploadId);
    const files = (await readdir(path)).filter((f) => /^\d+\.json$/.test(f));
    return (
      await Promise.all(
        files.map(
          async (f) =>
            JSON.parse(await readFile(join(path, f), "utf8")) as StoragePart,
        ),
      )
    ).sort((a, b) => a.partNumber - b.partNumber);
  }
  async completeMultipart(key: string, uploadId: string, parts: StoragePart[]) {
    const info = await this.multipartInfo(key, uploadId);
    const actual = await this.listParts(key, uploadId);
    if (
      !parts.length ||
      parts.some(
        (p, i) =>
          p.partNumber !== i + 1 ||
          actual.find((a) => a.partNumber === p.partNumber)?.etag !== p.etag ||
          actual.find((a) => a.partNumber === p.partNumber)?.bytes !== p.bytes,
      )
    )
      throw new Error("Multipart parts mismatch");
    async function* chunks() {
      for (const part of parts)
        for await (const chunk of createReadStream(
          join(info.path, `${part.partNumber}-${part.etag}`),
        ))
          yield chunk;
    }
    await this.put(key, Readable.from(chunks()), {
      contentType: info.contentType,
    });
    await rm(info.path, { recursive: true, force: true });
  }
  async abortMultipart(key: string, uploadId: string) {
    const info = await this.multipartInfo(key, uploadId);
    await rm(info.path, { recursive: true, force: true });
  }
}

function validatePartBytes(bytes: number) {
  if (!Number.isSafeInteger(bytes) || bytes < 1 || bytes > MULTIPART_PART_BYTES)
    throw new Error("Invalid multipart size");
}
