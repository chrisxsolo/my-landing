# Gallery storage and worker operation

## Required production configuration

The application and worker use a private R2 bucket. Configure `GALLERY_STORAGE_DRIVER=r2`, `GALLERY_R2_ENDPOINT` (HTTPS S3-compatible endpoint), `GALLERY_R2_BUCKET`, `GALLERY_R2_ACCESS_KEY_ID`, and `GALLERY_R2_SECRET_ACCESS_KEY` in server-only environments. Never expose those credentials through `NEXT_PUBLIC_` variables. No production bucket or credentials were accessed for implementation verification.

Set bucket CORS to the exact admin application origin, allowing `PUT`, `GET`, and `HEAD`; allow `Content-Type`, `If-None-Match`, and `x-amz-checksum-sha256`, and expose `ETag`. Direct single-object uploads must include `If-None-Match: *` and the declared content type. Upload URLs expire after at most 15 minutes; download URLs after at most 5 minutes. The bucket must not have a public URL or public read policy. Signed URLs are bearer grants and may remain usable until their short expiry after a permission change.

Original keys use gallery and photo UUIDs, never user filenames. Original objects are immutable. Derivatives and ZIP parts include the worker lease UUID, preventing an expired worker from replacing a current result. DB completion publishes references atomically only under the active lease. R2 streaming uploads use two 10 MiB parts in memory. Upload clients use multipart upload IDs for resume, list server-confirmed parts, and explicitly abort cancelled uploads. Single PUT signatures bind Content-Type and Content-Length. `signPart(key, uploadId, partNumber, expectedBytes)` requires each exact part length (maximum 10 MiB); its signature binds Content-Length. The local equivalent signs and enforces the bytes query value, preserving a previously valid part when a retry has the wrong length.

## Local development

Local storage is intentionally opt-in and rejects `NODE_ENV=production` and `VERCEL_ENV=production`. Example `.env.local` entries:

```
GALLERY_STORAGE_DRIVER=local
GALLERY_LOCAL_ROOT=/absolute/path/to/private/gallery-development-data
GALLERY_LOCAL_URL=http://127.0.0.1:7331
GALLERY_LOCAL_SECRET=<generate-a-random-development-secret>
GALLERY_LOCAL_ALLOWED_ORIGIN=http://localhost:3000
```

Run `npm run gallery:storage` in a separate terminal. It listens only on loopback, validates method/key/query/expiry HMAC signatures, constrains upload lengths, and serves private no-store responses. Start the application normally. Keep the storage directory outside the public folder and version control. Local multipart files are under `.multipart` and are removed on completion or abort. Development HTTP is not a production adapter.

## Background worker

Run `npm run gallery:worker` on a persistent process host with Node.js, the application environment, `NEXT_PUBLIC_SUPABASE_URL`, and a server-only `SUPABASE_SERVICE_ROLE_KEY`. It deliberately refuses execution inside Vercel. One job runs at a time per process, Sharp uses two threads and a 64 MiB cache, and originals are downloaded into an isolated temporary directory. Scale through additional worker processes; Postgres `SKIP LOCKED` claims and lease tokens coordinate them. The host needs at least the largest allowed original plus derivative scratch capacity; originals default to a 250 MiB limit (`GALLERY_MAX_UPLOAD_BYTES` sets the same limit in the API, local service, and worker), and decoding is capped at 100 million pixels.

The worker checks original MIME magic, declared size, SHA-256 checksum, valid dimensions, and rejects animations. It auto-orients, converts embedded image color to sRGB, removes EXIF/GPS from derivatives, and preserves original bytes. WebP browsing derivatives have longest-edge caps of 2560 (fullscreen), 1200 (preview), and 400 (thumbnail); web download JPEGs are capped at 2048, without upscaling. Configure their long edges using `GALLERY_FULLSCREEN_SIZE`, `GALLERY_PREVIEW_SIZE`, `GALLERY_THUMBNAIL_SIZE` and `GALLERY_WEB_SIZE` (1–10,000 pixels). Changes apply to newly processed images. EXIF DateTimeOriginal is extracted for capture-date sorting. Its embedded UTC offset is honored; without an offset the camera wall time is retained in UTC for ordering and is not treated as a confirmed session time. No capture time is invented from file or upload timestamps.

A 30-second heartbeat renews a two-minute lease. Derivative and ZIP progress writes are fenced by `gallery_job_progress`. Permanent validation failures fail immediately; transient failures requeue until three attempts; abandoned jobs become reclaimable after lease expiry. SIGTERM/SIGINT stop claiming new work after the current job. Use a process supervisor to restart crashed workers.

ZIP jobs recheck gallery revision, publication, expiry, download settings, and exact ready/non-hidden selected photo IDs before each part and before completion. An explicitly server-created `payload.admin=true` permits admin preview on drafts/archived galleries and bypasses client download toggles. The SQL finish function must repeat atomic eligibility checks. Originals are streamed byte-for-byte; web downloads use JPEG derivatives. Paths and control characters are removed from filenames, and case-insensitive collisions receive suffixes. Each source is opened only as its archive entry is consumed. ZIPs use stored entries and ZIP64, never a whole-archive buffer. Default part limit is 2 GiB; `GALLERY_ZIP_PART_BYTES` overrides it. Header allowance is reserved before grouping and a streaming byte counter enforces the hard cap.

## Recovery and retention

Failed attempts delete their new derivative/ZIP keys where safe. If completion was sent but its database response was ambiguous, objects are retained to avoid deleting a successfully published result. A lost process can similarly leave unreferenced lease-scoped keys. Run a reconciler before enabling long-running production usage: enumerate job and derivative prefixes, retain every DB-referenced key, and delete unreferenced attempt objects only after a conservative age exceeding the maximum job lease/runtime. Do not apply a blanket lifecycle expiry to all photo objects. Expired ZIP results should be cleaned by reference-aware retention; aborted/incomplete R2 multipart uploads should have a bucket lifecycle rule. The worker cleans expired ZIPs every 15 minutes after an additional five-minute URL grace period. `npm run gallery:maintenance` reports orphan candidates without deleting them. Automatic orphan deletion is intentionally not implemented.

A purge job deletes objects only after confirming the gallery is already soft-deleted. Its API authorization and retention/confirmation policy belong to the caller. This worker does not create purge jobs or send emails.

## Verification performed

Local tests cover immutable originals, key validation, HMAC tampering/expiry, real signed HTTP uploads/downloads, multipart assembly, orientation and metadata removal, no upscaling, invalid image/checksum rejection, duplicate ZIP names and extracted original contents, and worker fenced completion. Synthetic ZIP selections with 100 and 1000 entries use a 2400×1600 generated JPEG and assert bounded simultaneous source streams. These do not constitute production R2 throughput, full-resolution RAW processing, deployment, or cross-region tests. Production R2 CORS, signatures, multipart behavior, worker-host provisioning, and retention cleanup need deployment-environment verification.
