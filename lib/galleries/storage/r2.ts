import {
  S3Client,
  PutObjectCommand,
  GetObjectCommand,
  HeadObjectCommand,
  DeleteObjectCommand,
  ListObjectsV2Command,
  CreateMultipartUploadCommand,
  UploadPartCommand,
  ListPartsCommand,
  CompleteMultipartUploadCommand,
  AbortMultipartUploadCommand,
} from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { Upload } from "@aws-sdk/lib-storage";
import type { Readable } from "node:stream";
import {
  MEDIA_TTL_SECONDS,
  UPLOAD_TTL_SECONDS,
  MULTIPART_PART_BYTES,
  GALLERY_CACHE_CONTROL,
} from "../constants";
import { assertKey, contentDisposition } from "./keys";
import type {
  GalleryStorage,
  SignedGetOptions,
  UploadOptions,
  StoragePart,
} from "./types";
export class R2GalleryStorage implements GalleryStorage {
  constructor(
    private readonly client: S3Client,
    private readonly bucket: string,
  ) {}
  private object(Key: string) {
    return { Bucket: this.bucket, Key: assertKey(Key) };
  }
  async signUpload(key: string, o: UploadOptions) {
    return getSignedUrl(
      this.client,
      new PutObjectCommand({
        ...this.object(key),
        ContentType: o.contentType,
        ContentLength: o.bytes,
        CacheControl: GALLERY_CACHE_CONTROL,
        IfNoneMatch: "*",
        ...(o.checksum
          ? {
              ChecksumSHA256: Buffer.from(o.checksum, "hex").toString("base64"),
            }
          : {}),
      }),
      {
        signableHeaders: new Set(["content-type", "content-length", "cache-control"]),
        expiresIn: Math.min(
          o.expiresIn ?? UPLOAD_TTL_SECONDS,
          UPLOAD_TTL_SECONDS,
        ),
      },
    );
  }
  async signGet(key: string, o: SignedGetOptions = {}) {
    return getSignedUrl(
      this.client,
      new GetObjectCommand({
        ...this.object(key),
        ...(o.filename
          ? { ResponseContentDisposition: contentDisposition(o.filename) }
          : {}),
      }),
      {
        expiresIn: Math.min(
          o.expiresIn ?? MEDIA_TTL_SECONDS,
          MEDIA_TTL_SECONDS,
        ),
      },
    );
  }
  async head(key: string) {
    try {
      const x = await this.client.send(new HeadObjectCommand(this.object(key)));
      return {
        key,
        bytes: x.ContentLength ?? 0,
        contentType: x.ContentType ?? "application/octet-stream",
        etag: x.ETag,
      };
    } catch (e) {
      if (
        (e as { $metadata?: { httpStatusCode?: number } }).$metadata
          ?.httpStatusCode === 404
      )
        return null;
      throw e;
    }
  }
  async get(key: string) {
    const x = await this.client.send(new GetObjectCommand(this.object(key)));
    if (!x.Body) throw new Error("Empty object response");
    return x.Body as Readable;
  }
  async put(key: string, body: Readable, o: UploadOptions) {
    if (await this.head(key))
      throw new Error("Immutable storage key already exists");
    await new Upload({
      client: this.client,
      params: {
        ...this.object(key),
        Body: body,
        ContentType: o.contentType,
        CacheControl: GALLERY_CACHE_CONTROL,
        IfNoneMatch: "*",
      },
      queueSize: 2,
      partSize: 10 * 1024 * 1024,
      leavePartsOnError: false,
    }).done();
    return (await this.head(key))!;
  }
  async delete(key: string) {
    await this.client.send(new DeleteObjectCommand(this.object(key)));
  }
  async *list(prefix: string) {
    let token: string | undefined;
    do {
      const r = await this.client.send(
        new ListObjectsV2Command({
          Bucket: this.bucket,
          Prefix: prefix === "galleries/" ? prefix : assertKey(prefix),
          ContinuationToken: token,
        }),
      );
      for (const o of r.Contents ?? [])
        if (o.Key)
          yield {
            key: o.Key,
            bytes: o.Size ?? 0,
            contentType: "application/octet-stream",
            etag: o.ETag,
          };
      token = r.NextContinuationToken;
    } while (token);
  }
  async startMultipart(key: string, contentType: string) {
    const r = await this.client.send(
      new CreateMultipartUploadCommand({
        ...this.object(key),
        ContentType: contentType,
        CacheControl: GALLERY_CACHE_CONTROL,
      }),
    );
    if (!r.UploadId) throw new Error("Missing multipart upload ID");
    return r.UploadId;
  }
  async signPart(
    key: string,
    uploadId: string,
    partNumber: number,
    expectedBytes: number,
  ) {
    if (
      !Number.isSafeInteger(expectedBytes) ||
      expectedBytes < 1 ||
      expectedBytes > MULTIPART_PART_BYTES
    )
      throw new Error("Invalid multipart size");
    if (!Number.isInteger(partNumber) || partNumber < 1 || partNumber > 10000)
      throw new Error("Invalid multipart part");
    return getSignedUrl(
      this.client,
      new UploadPartCommand({
        ...this.object(key),
        UploadId: uploadId,
        PartNumber: partNumber,
        ContentLength: expectedBytes,
      }),
      {
        expiresIn: UPLOAD_TTL_SECONDS,
        signableHeaders: new Set(["content-length"]),
      },
    );
  }
  async listParts(key: string, uploadId: string) {
    const parts: StoragePart[] = [];
    let marker: string | undefined;
    do {
      const r = await this.client.send(
        new ListPartsCommand({
          ...this.object(key),
          UploadId: uploadId,
          PartNumberMarker: marker,
        }),
      );
      for (const p of r.Parts ?? [])
        if (p.PartNumber && p.ETag)
          parts.push({ partNumber: p.PartNumber, etag: p.ETag, bytes: p.Size });
      marker = r.IsTruncated ? r.NextPartNumberMarker : undefined;
    } while (marker);
    return parts;
  }
  async completeMultipart(key: string, uploadId: string, parts: StoragePart[]) {
    await this.client.send(
      new CompleteMultipartUploadCommand({
        ...this.object(key),
        UploadId: uploadId,
        IfNoneMatch: "*",
        MultipartUpload: {
          Parts: parts.map((p) => ({ PartNumber: p.partNumber, ETag: p.etag })),
        },
      }),
    );
  }
  async abortMultipart(key: string, uploadId: string) {
    await this.client.send(
      new AbortMultipartUploadCommand({
        ...this.object(key),
        UploadId: uploadId,
      }),
    );
  }
}
