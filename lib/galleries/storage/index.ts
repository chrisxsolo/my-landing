import { S3Client } from "@aws-sdk/client-s3";
import { isAbsolute } from "node:path";
import { LocalGalleryStorage } from "./local";
import { R2GalleryStorage } from "./r2";
import type { GalleryStorage } from "./types";
export * from "./types";
export * from "./keys";
function required(name: string) {
  const value = process.env[name];
  if (!value) throw new Error(`Missing ${name}`);
  return value;
}
export function getGalleryStorage(): GalleryStorage {
  if (process.env.GALLERY_STORAGE_DRIVER === "local") {
    const root = required("GALLERY_LOCAL_ROOT");
    if (!isAbsolute(root)) throw new Error("GALLERY_LOCAL_ROOT must be an absolute development storage directory");
    return new LocalGalleryStorage({
      root,
      secret: required("GALLERY_LOCAL_SECRET"),
      baseUrl: process.env.GALLERY_LOCAL_URL ?? "http://127.0.0.1:7331",
    });
  }
  if (process.env.GALLERY_STORAGE_DRIVER !== "r2")
    throw new Error(
      "Set GALLERY_STORAGE_DRIVER to r2 or explicitly local for development",
    );
  const endpoint = required("GALLERY_R2_ENDPOINT");
  if (new URL(endpoint).protocol !== "https:")
    throw new Error("R2 endpoint must use HTTPS");
  return new R2GalleryStorage(
    new S3Client({
      region: "auto",
      endpoint,
      forcePathStyle: true,
      credentials: {
        accessKeyId: required("GALLERY_R2_ACCESS_KEY_ID"),
        secretAccessKey: required("GALLERY_R2_SECRET_ACCESS_KEY"),
      },
      requestChecksumCalculation: "WHEN_REQUIRED",
      responseChecksumValidation: "WHEN_REQUIRED",
    }),
    required("GALLERY_R2_BUCKET"),
  );
}
