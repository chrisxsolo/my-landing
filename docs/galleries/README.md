# SoloXSnaps native client galleries

Phase 1 is implemented on `codex/native-client-galleries`, with local verification. Nothing has been deployed to production. Production Cloudflare credentials, bucket configuration and a worker host remain required. The complete product request is preserved in [request.md](request.md); the repository audit is in [architecture.md](architecture.md).

## Entry points

- Admin: **Client Galleries**, `/admin?tab=galleries`, or `/admin/galleries`.
- Gallery editor: `/admin/galleries/{id}`.
- Client: `/gallery/{slug}`. Private by default; a new gallery is always a draft.
- Worker: `npm run gallery:worker` on a persistent Node process host.
- Local object service: `npm run gallery:storage`.
- Read-only object inventory: `npm run gallery:maintenance`.
- Temporary ZIP cleanup: `npm run gallery:maintenance -- --expire-zips`.

## Implemented boundaries

The manager uses existing `client_sessions` and `inquiries`, with invoice and contract links when a single matching record exists. It does not create a second client database. Ambiguous multiple documents are not arbitrarily associated. Existing Pixieset links remain unchanged.

Originals, derivatives and ZIPs live in private object storage. Supabase stores metadata, relationships, access grants, activity and leased jobs. No gallery image is inserted into the portfolio, Image Library or Content Engine. The local filesystem adapter is explicitly a development service and is rejected in production.

Uploads go directly from the browser to storage. The server signs each object/part with the declared size and MIME type, verifies committed object metadata, and queues image validation/processing. SHA-256 checksums identify duplicate bytes; duplicate filenames are retained as separate immutable objects. An interrupted multipart upload resumes after the administrator selects the same original again. The browser must remain open for transfer; processing continues on the worker once upload completion is acknowledged.

R2 object writes carry `Cache-Control: private, no-store`, including signed browser PUTs. The worker verifies image signatures, size and checksum, respects orientation and color profiles, strips GPS metadata from derivatives, and never changes original bytes. It generates WebP browsing sizes and JPEG web downloads without upscaling. Browsing is paginated and loads derivatives only. Original downloads return the exact uploaded bytes. ZIPs stream from storage, use safe filenames with collision suffixes, split into bounded parts, report progress and expire after 24 hours. The worker removes expired ZIP objects after an additional five-minute signed-URL grace period.

Private access uses gallery passwords or manually shared, expiring possession links. The link is exchanged for an HttpOnly cookie and removed from the address fragment. This does **not** claim email verification. Unlisted/public access requires an explicit admin choice. Passwords and PINs use salted scrypt hashes, failures are rate limited, and each media/download request checks gallery status, expiry, permissions and photo ownership. ZIP polling additionally requires the download grant earned through PIN/email checks. Publishing never sends a message.

Previously issued signed object URLs remain usable for at most five minutes after unpublishing, expiry, archiving or changing access permissions. Already downloaded files cannot be revoked. Gallery routes are private/no-store/no-referrer/noindex; public site analytics discard gallery URLs. Gallery tables/RPCs are service-role-only, with forced row-level security and no browser grants.

Practice galleries use the existing designated practice name/inbox, have no real booking/document links, and are separated from real-client metrics. Development may supply a local-only practice email. No delivery/send integration is present in Phase 1, so creation, publishing, uploads, downloads and tests cannot send client gallery emails.

## Local setup

1. Install dependencies with `npm ci` using Node 22 or newer.
2. Use an isolated local Supabase database/API. Never point tests at production. Apply the four migrations listed below to that database and reload the PostgREST schema cache.
3. Set local Supabase URL, anonymous key, service key, `ADMIN_PASSWORD` and `ADMIN_SESSION_SECRET` in ignored `.env.local`. Set `GALLERY_STORAGE_DRIVER=local`, an external scratch directory in `GALLERY_LOCAL_ROOT`, a random `GALLERY_LOCAL_SECRET`, `GALLERY_LOCAL_URL=http://127.0.0.1:7331`, and `GALLERY_LOCAL_ALLOWED_ORIGIN=http://localhost:3100`.
4. Start `npm run dev -- -p 3100`, `npm run gallery:storage`, and `npm run gallery:worker` in separate processes. Sign into the local admin.
5. Use practice galleries and synthetic/local test photographs. Files uploaded to the local adapter do not exist in Cloudflare.

Run `npm test`, `npx tsc --noEmit` and `npm run lint`. With the isolated application/API/storage services running, run `npm run test:galleries` and `npm run test:galleries:browser` sequentially. Stop the standalone worker during these tests because the tests explicitly claim/drain jobs. Install the browser once with `npx playwright install chromium`.

The integration tests are deliberately guarded to the isolated API `http://127.0.0.1:55320`, with the application on port 3100. They refuse other database URLs. `tests/gallery-local/support.ts` describes the fixture environment. The implementation session used a new `native_gallery_dev` database cloned **schema-only from the existing local development database**, a separate PostgREST container and a loopback prefix proxy. It did not copy production data. Local credentials and test fixture objects are untracked.

For this isolated test fixture, use `ADMIN_SESSION_SECRET=local-gallery-testing-only` and `GALLERY_PRACTICE_EMAIL=practice@example.invalid`; these are deliberately local test values, never production configuration. The separate PostgREST service exposes port 55321, connects to `native_gallery_dev`, and uses the same local Supabase JWT configuration. Run `node scripts/gallery-test-api.mjs` to expose its `/rest/v1` prefix on port 55320. The prepared container is named `solox-gallery-rest`. The existing local Supabase services and their database remain separate. No test copies production records or requires real client email addresses.

## Cloudflare and worker configuration

See [storage.md](storage.md) for adapter details. Before production approval:

1. Create separate development and production **R2 Standard** buckets. Disable public access, `r2.dev` and public custom domains.
2. Issue bucket-scoped object read/write credentials. Configure `GALLERY_R2_ENDPOINT=https://{account-id}.r2.cloudflarestorage.com`, `GALLERY_R2_BUCKET`, `GALLERY_R2_ACCESS_KEY_ID`, `GALLERY_R2_SECRET_ACCESS_KEY`, and `GALLERY_STORAGE_DRIVER=r2` as server-only secrets in the application and worker. The adapter uses path-style URLs; CSP permits only the configured upload origin.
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
5. Provision a persistent Node 22 worker with bounded memory and scratch disk, outbound Supabase/R2 access, a process supervisor and private secrets. Run `npm ci` including development dependencies because the worker command uses `tsx`; then `npm run gallery:worker`. One job runs per process. Additional processes coordinate through database leases. This must not be a Vercel request/cron handler.
6. Set the actual storage rate in `GALLERY_STORAGE_PRICE_PER_GB_MONTH`. Dashboard storage is tracked bytes, including retained trash and known temporary ZIPs; it is not a Cloudflare bill or complete bucket inventory. Object operations, image processing and worker compute are not included in that estimate. Use the inventory command and Cloudflare billing for reconciliation.
7. Verify original integrity, color reproduction using representative camera files, mobile Safari/Chrome downloads, upload recovery and large ZIPs on the actual worker/storage environment before switching clients away from Pixieset.

No gallery storage quota is imposed. Defaults are a configurable 250 MiB per-upload safety limit, 100 million decoded pixels and 2 GiB ZIP parts. These are processing safeguards, not a 100 GB storage cap. ZIP requests currently support up to 10,000 selected photos; larger collections should be organized into sets.

Official references: [R2 signed URLs](https://developers.cloudflare.com/r2/api/s3/presigned-urls/), [CORS](https://developers.cloudflare.com/r2/buckets/cors/), [pricing](https://developers.cloudflare.com/r2/pricing/), [Supabase RLS](https://supabase.com/docs/guides/database/postgres/row-level-security).

## Migrations and rollout gate

In order:

1. `20261210000002_native_client_galleries.sql`
2. `20261210000003_gallery_jobs_and_operations.sql`
3. `20261210000004_gallery_dashboard.sql`
4. `20261210000005_gallery_purge.sql`

These add gallery tables/functions and do not rewrite existing booking, invoice or contract data. [verify.sql](verify.sql) checks the private access boundary after migration. The installed Supabase CLI was killed on launch in this session; version-controlled migrations were created directly and exercised with local PostgreSQL tooling. Production migration history has not been altered.

Obtain Chris's explicit production approval after reviewing the implementation, environment setup and verification results. Only then apply the migrations to the intended production project, provision the worker and private R2 bucket, configure server secrets, release the application and confirm deployment readiness. Keep current Pixieset delivery links until actual gallery migration is verified and Chris retires them.

## Recovery, deletion and backups

Archive, expiry and Trash disable new access while retaining files. Restore returns to Draft. Nothing silently deletes galleries for cost savings. Trash retention defaults to 30 days and can be configured from 1–365 days. After retention, permanent deletion requires typing `PERMANENTLY DELETE {gallery title}`. Once queued, restoration is blocked, including after a partial worker failure; retry permanent deletion instead. The worker removes only that immutable gallery prefix, then atomically removes its metadata and retains a deletion audit event. Copies into additional sets are references inside the same gallery, not duplicated originals.

The inventory command only reports unreferenced candidates. It never automatically deletes original photographs. In-flight worker attempts can be temporarily unreferenced. Compare inventories after uploads/jobs stop, reconcile every referenced key, and review candidates before any manual cleanup. Automatic orphan deletion is deferred.

R2 hosting is not an independent backup. Retain the photographer's original local archives and a separate offsite backup. Back up database metadata separately (including gallery IDs, filenames, checksums and object references). Keep encrypted backups outside the hosting account and periodically restore a sample gallery into a separate bucket/database, verify original SHA-256 checksums, regenerate derivatives, and rehearse client link rotation. A database backup without originals, or originals without metadata, is not a full gallery recovery.

For application rollback, stop the worker and revert gallery app/navigation changes; retain the new tables and private objects. Do not drop populated tables or delete R2 objects as a code rollback. This preserves photographs for recovery. The recovery boundary for already issued media URLs is five minutes. [rollback-empty.sql](rollback-empty.sql) is restricted to empty development installations and refuses to run when gallery or activity records exist.

## Subsequent phases

Phase 2 retains favorites/named lists, proofing limits and Lightroom exports, design presets/cover customization, branded delivery drafts, richer activity and storage analytics. Phase 3 retains bulk migration, watermarking, additional templates and advanced cleanup. This branch does not claim these workflows are implemented. There is no print store, payment processing, video/RAW delivery, facial recognition or SaaS tenant system.
