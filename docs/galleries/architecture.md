# Native client galleries — Phase 1

Work is isolated on `codex/native-client-galleries`. Production rollout requires Chris's explicit approval. The original specification is in request.md; Phase 2 and Phase 3 are subsequent work.

## Repository audit

- Next.js 16.2.2 App Router, React 19.2.4, TypeScript, Tailwind 4, Vercel. Route params and cookies are asynchronous. Local Next.js route documentation was consulted.
- Admin authorization is the existing `requireAdmin` cookie check. New admin pages inherit `AdminSessionBoundary` and `checkAuth` behavior.
- Supabase holds metadata only. The existing `client_sessions` and `inquiries` are the contact/booking sources; invoices and contracts link to these. There is no new client database. Existing Pixieset `gallery_url` values remain untouched.
- Existing Resend/Gmail document workflows are separate. Phase 1 has no email send call. Gallery delivery drafts belong to Phase 2.
- The practice identity is `PRACTICE_CLIENT_NAME` and the connected Gmail inbox. Practice galleries cannot link to real booking, invoice, or contract records.
- Existing portfolio and Content Engine storage is unrelated. Gallery routes never insert images into either.
- Sharp 0.34.5 is already installed. Derivative creation and streaming ZIP creation run in a separately operated Node worker, never in Vercel request handlers.

## Modules and boundaries

`lib/galleries/types.ts` and `constants.ts` define the shared contract. `storage/` implements private R2 and a filesystem-backed development adapter. `workers/` handles leased background jobs, processing and ZIPs. `lib/galleries/` also owns validation, authorization, repository operations, uploads and downloads. `app/api/admin/galleries/` exposes admin operations; `app/api/galleries/` exposes permission-checked client access. `app/admin/galleries/` is the manager and upload queue. `app/gallery/[slug]/` is the private client experience. Only `app/admin/adminTabs.ts` and the admin tab rendering change existing feature entry points.

New tables and service-role-only RPCs are additive. RLS is enabled and direct anon/authenticated grants revoked. Cross-gallery memberships are enforced by composite foreign keys. Jobs use atomic claims, expiring leases and fencing tokens. Publication and settings changes revoke new authorizations; existing signed media URLs expire within five minutes. Downloads re-check both gallery access and download policy.

## Execution and verification

1. Establish typed domain contracts, private storage adapters, derivative and streaming ZIP workers, and tests for exact originals, safe keys and file validation.
2. Add service-only database migration, gallery CRUD/associations, privacy sessions/rate limits, upload completion, job APIs, and integration/security tests against local infrastructure.
3. Integrate the admin manager, persistent upload queue, gallery editor, sets, covers and client cover/grid/lightbox/download UX.
4. Exercise local APIs, browser flows, 100/1,000-file workloads, interrupted uploads, cross-gallery access, original integrity, metadata handling and existing invoice/contract checks. Document observed results and remaining external setup honestly.

## External configuration

Private R2 Standard bucket, scoped S3 credentials, exact-origin CORS and lifecycle expiration are required for real R2 verification. A persistent Node runtime with bounded concurrency, scratch disk and Supabase/R2 credentials is required for workers. Local adapter verification does not prove Cloudflare integration. Production migration, environment changes, worker deployment and Vercel deployment are intentionally gated on explicit approval.

Sources consulted: [R2 presigned URLs](https://developers.cloudflare.com/r2/api/s3/presigned-urls/), [CORS](https://developers.cloudflare.com/r2/buckets/cors/), [pricing](https://developers.cloudflare.com/r2/pricing/), [Supabase RLS](https://supabase.com/docs/guides/database/postgres/row-level-security), [Sharp](https://sharp.pixelplumbing.com/api-output/), [Pixieset public reference](https://pixieset.com/client-gallery/).
