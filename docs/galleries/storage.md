# Gallery storage and browser operation

## Required production configuration

The default application uses a private R2 bucket with browser preparation and downloads. Set `GALLERY_PROCESSING_MODE=browser` and `GALLERY_DOWNLOAD_MODE=browser` (also the defaults when unset). Existing Vercel/Supabase services handle authentication, metadata, bounded verification and publication; no additional paid worker host is required. Configure `GALLERY_STORAGE_DRIVER=r2`, `GALLERY_R2_ENDPOINT` (HTTPS S3-compatible endpoint), `GALLERY_R2_BUCKET`, `GALLERY_R2_ACCESS_KEY_ID`, and `GALLERY_R2_SECRET_ACCESS_KEY` in server-only environments. Never expose those credentials through `NEXT_PUBLIC_` variables. The user-provided private R2 bucket has been verified using synthetic scratch objects only; real client photos have not been uploaded.

Set bucket CORS to the exact admin application origin, allowing `PUT`, `GET`, and `HEAD`; allow `Content-Type`, `Cache-Control`, `If-None-Match`, and `x-amz-*`, and expose `ETag`. Direct single-object uploads must include `If-None-Match: *` and the declared content type. Upload URLs expire after at most 15 minutes; download URLs after at most 5 minutes. The bucket must not have a public URL or public read policy. Signed URLs are bearer grants and may remain usable until their short expiry after a permission change.

Original keys use gallery and photo UUIDs, never user filenames. Original objects are immutable. Browser derivatives include an immutable attempt UUID; optional worker derivatives/ZIPs use a lease UUID. Database completion publishes references atomically only for the active attempt or lease. R2 streaming uploads use two 10 MiB parts in memory. Upload clients use multipart upload IDs for resume, list server-confirmed parts, and explicitly abort cancelled uploads. Single PUT signatures bind Content-Type and Content-Length. `signPart(key, uploadId, partNumber, expectedBytes)` requires each exact part length (maximum 10 MiB); its signature binds Content-Length. The local equivalent signs and enforces the bytes query value, preserving a previously valid part when a retry has the wrong length.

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

## Browser processing and downloads (default)

Keep the admin tab open through upload and preparation. A Web Worker inspects headers, decodes with orientation and browser color conversion, renders sRGB canvases, and emits WebP browsing derivatives plus a JPEG web download without source EXIF/GPS. Derivatives are hashed before direct upload. Defaults are 2560/1200/400-pixel WebP sizes and a 2048-pixel JPEG, without upscaling. The server bounds derivative reads and checks MIME, byte count, SHA-256, dimensions and metadata before atomic publication. Original bytes remain unchanged in R2. Reselect the same file to resume an interrupted upload/preparation; the UI reports unsupported browser encoding or decoding.

Client ZIPs use uncompressed STORE entries and a 64 MiB maximum per part. Only one part is prepared at a time. The part selector allows independent retries; each source fetch obtains a fresh authorized signed URL. Files too large for a bounded archive are downloaded directly. Keep the client tab open during preparation. This mode does not store ZIP archives in R2. A gallery revision or permission change invalidates a prepared manifest, while already issued signed URLs remain usable until their short expiry.

## Optional background worker

Only when explicitly selecting `GALLERY_PROCESSING_MODE=worker` and/or `GALLERY_DOWNLOAD_MODE=worker`, run `npm run gallery:worker` on a persistent process host with Node.js, the application environment, `NEXT_PUBLIC_SUPABASE_URL`, and a server-only `SUPABASE_SERVICE_ROLE_KEY`. It deliberately refuses execution inside Vercel. One job runs at a time per process, Sharp uses two threads and a 64 MiB cache, and originals are downloaded into an isolated temporary directory. Scale through additional worker processes; Postgres `SKIP LOCKED` claims and lease tokens coordinate them. The host needs at least the largest allowed original plus derivative scratch capacity; originals default to a 250 MiB limit (`GALLERY_MAX_UPLOAD_BYTES` sets the same limit in the API, local service, and worker), and decoding is capped at 100 million pixels.

The worker checks original MIME magic, declared size, SHA-256 checksum, valid dimensions, and rejects animations. It auto-orients, converts embedded image color to sRGB, removes EXIF/GPS from derivatives, and preserves original bytes. WebP browsing derivatives have longest-edge caps of 2560 (fullscreen), 1200 (preview), and 400 (thumbnail); web download JPEGs are capped at 2048, without upscaling. Configure their long edges using `GALLERY_FULLSCREEN_SIZE`, `GALLERY_PREVIEW_SIZE`, `GALLERY_THUMBNAIL_SIZE` and `GALLERY_WEB_SIZE` (1–10,000 pixels). Changes apply to newly processed images. EXIF DateTimeOriginal is extracted for capture-date sorting. Its embedded UTC offset is honored; without an offset the camera wall time is retained in UTC for ordering and is not treated as a confirmed session time. No capture time is invented from file or upload timestamps.

A 30-second heartbeat renews a two-minute lease. Derivative and ZIP progress writes are fenced by `gallery_job_progress`. Permanent validation failures fail immediately; transient failures requeue until three attempts; abandoned jobs become reclaimable after lease expiry. SIGTERM/SIGINT stop claiming new work after the current job. Use a process supervisor to restart crashed workers.

ZIP jobs recheck gallery revision, publication, expiry, download settings, and exact ready/non-hidden selected photo IDs before each part and before completion. An explicitly server-created `payload.admin=true` permits admin preview on drafts/archived galleries and bypasses client download toggles. The SQL finish function must repeat atomic eligibility checks. Originals are streamed byte-for-byte; web downloads use JPEG derivatives. Paths and control characters are removed from filenames, and case-insensitive collisions receive suffixes. Each source is opened only as its archive entry is consumed. ZIPs use stored entries and ZIP64, never a whole-archive buffer. Default part limit is 2 GiB; `GALLERY_ZIP_PART_BYTES` overrides it. Header allowance is reserved before grouping and a streaming byte counter enforces the hard cap.

## Recovery and retention

Browser permanent deletion remains retention-gated and requires explicit confirmation. The admin continues bounded purge requests at `/api/admin/galleries/{id}/purge`; each pass removes at most 25 objects and aborts pending multipart uploads. Metadata is removed only after the prefix is empty and the 15-minute signed-upload window has elapsed. Returning to the gallery resumes unfinished deletion.

Explicit admin maintenance at `POST /api/admin/galleries/maintenance` with `{"action":"cleanup_browser_files"}` calls `cleanupBrowserFiles`. It retires at most ten expired attempts, then processes bounded cleanup records with a 25-object budget. Retired derivative manifests wait until their expiry/retirement plus 15 minutes. Published and active attempt references are preserved. Confirmed permanently deleted prefixes are checked again for late uploads. Records survive gallery deletion and successful sweeps and become eligible again after 15 minutes; callers must invoke future passes. This is not automatic scheduled cleanup or permission to delete arbitrary unreferenced originals.

Optional worker failures remove their new derivative/ZIP keys when safe; ambiguous database completion retains objects for reconciliation. The optional worker cleans expired ZIPs every 15 minutes with a five-minute signed-URL grace period. `npm run gallery:maintenance -- --expire-zips` performs explicit ZIP cleanup, while `npm run gallery:maintenance` only reports inventory candidates. Do not apply blanket lifecycle expiry to photo prefixes. Configure R2 lifecycle aborts for incomplete multipart uploads.

## Verification performed

Local tests cover immutable originals, key validation, HMAC tampering/expiry, real signed HTTP uploads/downloads, multipart assembly, orientation and metadata removal, no upscaling, invalid image/checksum rejection, duplicate ZIP names and extracted original contents, and worker fenced completion. Synthetic ZIP selections with 100 and 1000 entries use a 2400×1600 generated JPEG and assert bounded simultaneous source streams. These do not constitute production R2 throughput, full-resolution RAW processing, deployment, or cross-region tests. The legacy worker evidence is separate from the new browser implementation; see [verification.md](verification.md) for its verification status and production limits.

## Live R2 verification

`npx tsx scripts/gallery-r2-check.ts` loads the ignored `.env.gallery-r2.local` file. It creates UUID-scoped synthetic scratch objects, exercises actual Chromium PUT/GET with checksums and private no-store caching, verifies exposed ETag, rejects an immutable overwrite, uploads/completes a two-part object, compares exact bytes, and removes its objects. It does not access the gallery database or client files. This passed against the supplied bucket on 2026-12-10; it does not establish production throughput or production deployment readiness. The check origin is `http://localhost:3100`; remove this CORS origin after local verification if the bucket is used only by production.
