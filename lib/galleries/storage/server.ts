import {
  createServer,
  type IncomingMessage,
  type ServerResponse,
} from "node:http";
import { pipeline } from "node:stream/promises";
import { LocalGalleryStorage, verifyLocalSignature } from "./local";
import { contentDisposition } from "./keys";
import { DEFAULT_MAX_UPLOAD_BYTES } from "../constants";
export function createLocalStorageServer(
  storage: LocalGalleryStorage,
  allowedOrigin = "http://localhost:3000",
) {
  return createServer(async (req, res) => {
    if (req.headers.origin === allowedOrigin) {
      res.setHeader("Access-Control-Allow-Origin", allowedOrigin);
      res.setHeader("Vary", "Origin");
      res.setHeader("Access-Control-Expose-Headers", "ETag");
    }
    if (req.method === "OPTIONS") {
      res.setHeader("Access-Control-Allow-Methods", "GET, PUT");
      res.setHeader(
        "Access-Control-Allow-Headers",
        "Content-Type, Content-Length, Cache-Control, If-None-Match, x-amz-checksum-sha256",
      );
      res.writeHead(204);
      res.end();
      return;
    }
    try {
      await handle(storage, req, res);
    } catch (e) {
      console.error(
        "[gallery local storage]",
        e instanceof Error ? e.message : e,
      );
      if (!res.headersSent) res.writeHead(400);
      res.end("Storage request failed");
    }
  });
}
async function handle(
  storage: LocalGalleryStorage,
  req: IncomingMessage,
  res: ServerResponse,
) {
  const url = new URL(req.url ?? "/", storage.baseUrl);
  const method = req.method ?? "";
  if (
    !url.pathname.startsWith("/objects/") ||
    !verifyLocalSignature(url, method, storage.secret)
  ) {
    res.writeHead(403);
    res.end("Invalid or expired signature");
    return;
  }
  const key = decodeURIComponent(url.pathname.slice("/objects/".length));
  if (method === "GET") {
    await serveObject(storage, key, url, res);
    return;
  }
  if (method !== "PUT") {
    res.writeHead(405);
    res.end();
    return;
  }
  const uploadId = url.searchParams.get("uploadId");
  if (uploadId) {
    const result = await storage.writePart(
      key,
      uploadId,
      Number(url.searchParams.get("partNumber")),
      Number(url.searchParams.get("bytes")),
      req,
    );
    finishUpload(res, result.etag);
    return;
  }
  const bytes = Number(url.searchParams.get("bytes"));
  const maxBytes = Number(
    process.env.GALLERY_MAX_UPLOAD_BYTES ?? DEFAULT_MAX_UPLOAD_BYTES,
  );
  if (
    !Number.isSafeInteger(maxBytes) ||
    maxBytes < 1 ||
    !Number.isSafeInteger(bytes) ||
    bytes < 1 ||
    bytes > maxBytes
  )
    throw new Error("Invalid upload size");
  const result = await storage.put(key, req, {
    contentType:
      url.searchParams.get("contentType") ?? "application/octet-stream",
    bytes,
    checksum: url.searchParams.get("checksum") ?? undefined,
  });
  finishUpload(res, result.etag);
}

async function serveObject(
  storage: LocalGalleryStorage,
  key: string,
  url: URL,
  res: ServerResponse,
) {
  const info = await storage.head(key);
  if (!info) {
    res.writeHead(404);
    res.end();
    return;
  }
  res.setHeader("Content-Type", info.contentType);
  res.setHeader("Content-Length", info.bytes);
  res.setHeader("Cache-Control", "private, no-store");
  const filename = url.searchParams.get("filename");
  if (filename)
    res.setHeader("Content-Disposition", contentDisposition(filename));
  await pipeline(await storage.get(key), res);
  return;
}

function finishUpload(res: ServerResponse, etag: string) {
  res.setHeader("ETag", etag);
  res.writeHead(200);
  res.end();
}
