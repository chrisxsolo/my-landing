import type { Readable } from "node:stream";
export interface ObjectInfo {
  key: string;
  bytes: number;
  contentType: string;
  etag?: string;
}
export interface UploadOptions {
  contentType: string;
  bytes?: number;
  checksum?: string;
  expiresIn?: number;
}
export interface SignedGetOptions {
  filename?: string;
  expiresIn?: number;
}
export interface StoragePart {
  partNumber: number;
  etag: string;
  bytes?: number;
}
export interface GalleryStorage {
  signUpload(key: string, options: UploadOptions): Promise<string>;
  signGet(key: string, options?: SignedGetOptions): Promise<string>;
  head(key: string): Promise<ObjectInfo | null>;
  get(key: string): Promise<Readable>;
  put(key: string, body: Readable, options: UploadOptions): Promise<ObjectInfo>;
  delete(key: string): Promise<void>;
  list(prefix: string): AsyncIterable<ObjectInfo>;
  startMultipart(key: string, contentType: string): Promise<string>;
  signPart(
    key: string,
    uploadId: string,
    partNumber: number,
    expectedBytes: number,
  ): Promise<string>;
  listParts(key: string, uploadId: string): Promise<StoragePart[]>;
  completeMultipart(
    key: string,
    uploadId: string,
    parts: StoragePart[],
  ): Promise<void>;
  abortMultipart(key: string, uploadId: string): Promise<void>;
}
