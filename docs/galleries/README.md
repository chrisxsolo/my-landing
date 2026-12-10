# SoloXSnaps native client galleries

Phases 1 and 2 are implemented on `codex/native-client-galleries`. R2 credentials and browser CORS have been verified against the private `gallery` bucket with temporary synthetic objects. The default architecture uses browser processing, private R2, and the existing Vercel/Supabase services; no additional worker host is required. The gallery schema and private-access checks are installed in production Supabase. R2/browser settings are configured on the existing Vercel project; application release status is tracked in Vercel. The complete product request is preserved in [request.md](request.md); the repository audit is in [architecture.md](architecture.md).

## Entry points

- Admin: **Client Galleries**, `/admin?tab=galleries`, or `/admin/galleries`.
- Gallery editor: `/admin/galleries/{id}`.
- Client: `/gallery/{slug}`. Private by default; a new gallery is always a draft.
- Optional worker mode: `npm run gallery:worker`; not required for the default browser configuration.
- Local object service: `npm run gallery:storage`.
- Read-only object inventory: `npm run gallery:maintenance`.
- Temporary ZIP cleanup: `npm run gallery:maintenance -- --expire-zips`.

## Implemented boundaries

The manager uses existing `client_sessions` and `inquiries`, with invoice and contract links when a single matching record exists. It does not create a second client database. Ambiguous multiple documents are not arbitrarily associated. Existing Pixieset links remain unchanged.

Originals, derivatives and ZIPs live in private object storage. Supabase stores metadata, relationships, access grants, activity and leased jobs. No gallery image is inserted into the portfolio, Image Library or Content Engine. The local filesystem adapter is explicitly a development service and is rejected in production.

Uploads go directly from the browser to storage. The server signs each object/part with the declared size and MIME type, verifies committed object metadata, and accepts browser-prepared derivatives after bounded server validation. SHA-256 checksums identify duplicate bytes; duplicate filenames are retained as separate immutable objects. An interrupted multipart upload resumes after the administrator selects the same original again. Keep the admin tab open through transfer and preparation. A Web Worker inspects image headers, honors orientation/browser color conversion, generates sRGB canvas previews without source EXIF/GPS, and hashes the derivatives. Closing the tab interrupts browser processing; reselect the same original to resume.

R2 object writes carry `Cache-Control: private, no-store`, including signed browser PUTs. Original bytes are never changed. Browser preparation generates WebP browsing sizes and JPEG web downloads without upscaling. The server validates derivative size, MIME, checksum, dimensions and private metadata before an atomic publication tied to the active attempt. Browsing is paginated and loads derivatives only. Original downloads return the exact uploaded bytes. The client builds ZIP STORE parts of at most 64 MiB, preserving file bytes and using safe filenames with collision suffixes. A part selector supports preparing each part independently; oversized individual photographs download directly. Keep the client tab open while preparing a part. Each photograph receives a fresh authorized storage grant as it is fetched. Default browser downloads create no stored ZIP objects. Optional worker mode retains streaming ZIP jobs and expiration cleanup.

Private access uses gallery passwords or manually shared, expiring possession links. The link is exchanged for an HttpOnly cookie and removed from the address fragment. This does **not** claim email verification. Unlisted/public access requires an explicit admin choice. Passwords and PINs use salted scrypt hashes, failures are rate limited, and each media/download request checks gallery status, expiry, permissions and photo ownership. ZIP polling additionally requires the download grant earned through PIN/email checks. Publishing never sends a message.

Previously issued signed object URLs remain usable for at most five minutes after unpublishing, expiry, archiving or changing access permissions. Already downloaded files cannot be revoked. Gallery routes are private/no-store/no-referrer/noindex; public site analytics discard gallery URLs. Gallery tables/RPCs are service-role-only, with forced row-level security and no browser grants.

Practice galleries use the existing designated practice name/inbox, have no real booking/document links, and are separated from real-client metrics. Development may supply a local-only practice email. Delivery supports saved drafts, preview, .eml export and an explicit Gmail draft action. It never sends email or marks an inquiry delivered. Practice drafts stay addressed to the configured practice inbox.

## Local setup

1. Install dependencies with `npm ci` using Node 22 or newer.
2. Use an isolated local Supabase database/API. Never point tests at production. Apply the nine migrations listed below to that database and reload the PostgREST schema cache.
3. Set local Supabase URL, anonymous key, service key, `ADMIN_PASSWORD` and `ADMIN_SESSION_SECRET` in ignored `.env.local`. Set `GALLERY_PROCESSING_MODE=browser`, `GALLERY_DOWNLOAD_MODE=browser`, `GALLERY_STORAGE_DRIVER=local`, an external scratch directory in `GALLERY_LOCAL_ROOT`, a random `GALLERY_LOCAL_SECRET`, `GALLERY_LOCAL_URL=http://127.0.0.1:7331`, and `GALLERY_LOCAL_ALLOWED_ORIGIN=http://localhost:3100`.
4. Start `npm run dev -- -p 3100` and `npm run gallery:storage` in separate processes. Browser mode does not start a worker. Sign into the local admin.
5. Use practice galleries and synthetic/local test photographs. Files uploaded to the local adapter do not exist in Cloudflare.

Run `npm test`, `npx tsc --noEmit` and `npm run lint`. With the isolated application/API/storage services running, run `npm run test:galleries` and `npm run test:galleries:browser` sequentially. Legacy worker tests explicitly configure worker mode and claim/drain jobs themselves; do not run a competing standalone worker. Browser-mode tests use `playwright.gallery-browsermode.config.ts`. Install the browser once with `npx playwright install chromium`.

The integration tests are deliberately guarded to the isolated API `http://127.0.0.1:55320`, with the application on port 3100. They refuse other database URLs. `tests/gallery-local/support.ts` describes the fixture environment. The implementation session used a new `native_gallery_dev` database cloned **schema-only from the existing local development database**, a separate PostgREST container and a loopback prefix proxy. It did not copy production data. Local credentials and test fixture objects are untracked.

For this isolated test fixture, use `ADMIN_SESSION_SECRET=local-gallery-testing-only` and `GALLERY_PRACTICE_EMAIL=practice@example.invalid`; these are deliberately local test values, never production configuration. The separate PostgREST service exposes port 55321, connects to `native_gallery_dev`, and uses the same local Supabase JWT configuration. Run `node scripts/gallery-test-api.mjs` to expose its `/rest/v1` prefix on port 55320. The prepared container is named `solox-gallery-rest`. The existing local Supabase services and their database remain separate. No test copies production records or requires real client email addresses.

## Cloudflare and browser configuration

See [storage.md](storage.md) for adapter details. For production rollout:

1. Create separate development and production **R2 Standard** buckets. Disable public access, `r2.dev` and public custom domains.
2. Issue bucket-scoped object read/write credentials. Configure `GALLERY_R2_ENDPOINT=https://{account-id}.r2.cloudflarestorage.com`, `GALLERY_R2_BUCKET`, `GALLERY_R2_ACCESS_KEY_ID`, `GALLERY_R2_SECRET_ACCESS_KEY`, and `GALLERY_STORAGE_DRIVER=r2` as server-only secrets in the application. Keep `GALLERY_PROCESSING_MODE=browser` and `GALLERY_DOWNLOAD_MODE=browser`. The adapter uses path-style URLs; CSP permits only the configured upload origin.
3. Configure CORS for the actual application origins. Example for production:

```json
[
  {
    "AllowedOrigins": ["https://www.soloxsnaps.com", "https://soloxsnaps.com"],
    "AllowedMethods": ["GET", "HEAD", "PUT"],
    "AllowedHeaders": ["Content-Type", "Content-Length", "Cache-Control", "If-None-Match", "x-amz-checksum-sha256"],
    "ExposeHeaders": ["ETag"],
    "MaxAgeSeconds": 3600
  }
]
```

Use a separate development bucket/CORS policy for localhost and preview origins. Do not use `*` origins. Confirm actual browser PUT and multipart requests against Cloudflare; local CORS is not evidence of Cloudflare behavior.

4. Configure an R2 lifecycle rule to abort incomplete multipart uploads after a conservative interval. Do not put original/derivative photo prefixes under a blanket expiry rule. ZIP expiration is reference-aware application maintenance.
5. Use the existing Vercel and Supabase deployment. Browser processing and ZIP preparation do not require Render or another paid persistent worker. Worker mode remains an optional CLI alternative described in [storage.md](storage.md).
6. Open **Client Galleries → Storage & costs** to enter the storage rate, manual operations/processing/compute budgets, and alert thresholds. Tracked bytes include retained trash and known temporary ZIPs; they are not a Cloudflare bill or complete bucket inventory. Record observed daily usage to see dated monthly changes. Use the inventory command and Cloudflare billing for reconciliation.
7. Verify original integrity, color reproduction using representative camera files, mobile Safari/Chrome downloads, upload recovery and large ZIPs on the actual browser/storage environment before switching clients away from Pixieset.

No gallery storage quota is imposed. Defaults are a configurable 250 MiB per-upload safety limit, 100 million decoded pixels and 64 MiB browser ZIP parts (2 GiB by default in optional worker mode). These are processing safeguards, not a 100 GB storage cap. ZIP requests currently support up to 10,000 selected photos; larger collections should be organized into sets.

Official references: [R2 signed URLs](https://developers.cloudflare.com/r2/api/s3/presigned-urls/), [CORS](https://developers.cloudflare.com/r2/buckets/cors/), [pricing](https://developers.cloudflare.com/r2/pricing/), [Supabase RLS](https://supabase.com/docs/guides/database/postgres/row-level-security).

## Migrations and rollout

In order:

1. `20261210000002_native_client_galleries.sql`
2. `20261210000003_gallery_jobs_and_operations.sql`
3. `20261210000004_gallery_dashboard.sql`
4. `20261210000005_gallery_purge.sql`
5. `20261210000006_gallery_presentation.sql`
6. `20261210000007_gallery_proofing.sql`
7. `20261210000008_gallery_reporting.sql`
8. `20261210000009_gallery_browser_processing.sql`
9. `20261210000010_gallery_browser_cleanup.sql`

These add gallery tables/functions and do not rewrite existing booking, invoice or contract data. [verify.sql](verify.sql) checks the private access boundary after migration. The installed Supabase CLI was killed on launch in this session; version-controlled migrations were created directly and exercised with local PostgreSQL tooling. All nine gallery migrations were subsequently applied to production through Supabase migration tooling; private-access verification passed.

Follow the project deployment workflow after implementation and verification: apply migrations to the intended production project, configure private R2/server secrets, merge and push to `main`, then confirm Vercel is READY. This document does not add an approval gate to the project instructions. Keep current Pixieset delivery links until actual gallery migration is verified and Chris retires them.

## Recovery, deletion and backups

Archive, expiry and Trash disable new access while retaining files. Restore returns to Draft. Nothing silently deletes galleries for cost savings. Trash retention defaults to 30 days and can be configured from 1–365 days. After retention, permanent deletion requires typing `PERMANENTLY DELETE {gallery title}`. Once queued, restoration is blocked, including after partial deletion; continue permanent deletion instead. In browser mode the admin explicitly continues bounded purge API calls, which abort multipart transfers and remove only that immutable gallery prefix. Final metadata deletion waits for the 15-minute upload-signature window and retains an audit event. Keep the admin tab open or return to continue. Copies into additional sets are references inside the same gallery, not duplicated originals.

The inventory command only reports unreferenced candidates. Explicit admin maintenance (`POST /api/admin/galleries/maintenance` with `action=cleanup_browser_files`) runs bounded `cleanupBrowserFiles` passes. It retires expired browser attempts, deletes only unreferenced attempt derivatives, and revisits prefixes of already confirmed permanent deletions for late uploads. Cleanup records survive successful passes and gallery deletion; no scheduler or arbitrary original-file deletion is implied. Compare other inventory candidates against all references before manual cleanup.

R2 hosting is not an independent backup. Retain the photographer's original local archives and a separate offsite backup. Back up database metadata separately (including gallery IDs, filenames, checksums and object references). Keep encrypted backups outside the hosting account and periodically restore a sample gallery into a separate bucket/database, verify original SHA-256 checksums, regenerate derivatives, and rehearse client link rotation. A database backup without originals, or originals without metadata, is not a full gallery recovery.

For application rollback, stop any optional worker and revert gallery app/navigation changes; retain the new tables and private objects. Do not drop populated tables or delete R2 objects as a code rollback. This preserves photographs for recovery. The recovery boundary for already issued media URLs is five minutes. [rollback-empty.sql](rollback-empty.sql) is restricted to empty development installations and refuses to run when gallery or activity records exist.

## Subsequent phases

Phase 2 adds named favorite lists, notes, transactional proofing limits/deadlines, review/lock/reopen, filename/CSV/Lightroom exports, photo-set creation, cover/grid customization, presets, expiration shortcuts, branded delivery drafts, activity, and storage estimates/history. See [phase-2.md](phase-2.md) for boundaries and [storage.md](storage.md) for browser processing and the optional worker. Phase 3 retains bulk migration, watermarking, additional templates and advanced cleanup. There is no print store, payment processing, video/RAW delivery, facial recognition or SaaS tenant system.
