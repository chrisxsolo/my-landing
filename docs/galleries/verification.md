# Gallery verification — December 10, 2026

The implementation is on `codex/native-client-galleries`. Default operation now uses browser image preparation and bounded browser ZIP parts with R2 and existing Vercel/Supabase services. No additional paid worker host is required. All nine gallery migrations (02–10) have been applied to production Supabase and the private-boundary verification passed. Seven R2/browser configuration variables are installed in the existing Vercel project; the R2 credentials are Secret variables. Application deployment readiness is checked separately against the release commit. No client messages were sent.

## Current browser-mode evidence

| Check | Observed result |
|---|---|
| Actual R2 signed browser PUT/GET and multipart | Passed in Chromium using synthetic scratch objects; exact bytes, cache headers, exposed ETag and immutable-overwrite rejection checked; scratch objects removed |
| Migrations 02–10 and private database boundary | All nine applied to a separate empty database cloned from the local schema only; updated verification SQL passed |
| Empty-install rollback and reapplication | Rollback passed, followed by another complete application of all nine migrations and verification; scratch database removed |
| Cleanup table RLS | Added forced RLS to migration 10; applied the same ALTER to isolated `native_gallery_dev`; private-boundary verification passed |
| Browser-only app with actual R2 | Chromium passed: immutable original SHA-256, EXIF orientation, P3-to-sRGB comparison, metadata removal, bulk download with individual downloads disabled, valid ZIP and exact extracted original; no processing worker jobs; generated objects removed |
| Interrupted browser preparation | Lost begin response, reload and reselect resumed the same photo/attempt; original bytes unchanged, transparent WebP and white-background JPEG verified |
| Browser scale, local object service | 100 and 1,000 actual browser uploads reached Ready; every client page/photo ID, full manifest, ZIP CRC and extracted original SHA-256 verified; 10.4s and 243.7s; zero processing jobs; fixtures removed |
| Large archive selection | 501-photo manifest, repeated-request reuse and distinct 500-photo subset passed against local PostgREST |
| Browser download recovery UI | Three tests passed: jump to a later part, fresh authorization after expiry, cancellation when changing parts |
| Repository unit suite | 286 files / 3,944 tests passed, plus the three new browser download UI tests |
| Local database/API/storage regression | 45 tests passed across 11 files; the two legacy load cases passed when rerun alone after concurrent browser worker consumers caused premature count assertions |
| Legacy Chromium regression suite | Six tests passed, including mobile favorites, design, local delivery draft and storage workspace switching; Gmail was not contacted |
| TypeScript / lint / production build | Passed; lint has zero errors and 58 existing warnings |

`verify.sql` checks forced RLS and browser-role grant denial for all fifteen gallery tables, service access, all gallery function execution boundaries, and explicit presence of browser lifecycle functions. `rollback-empty.sql` refuses any populated gallery table, including surviving cleanup records. The schema-only rehearsal copied no records and did not alter the existing local database except the stated RLS correction. All nine production migration calls succeeded. Production `verify.sql` passed for all fifteen tables and gallery RPC grants. The security advisor reports informational no-policy findings for these intentionally service-only tables; browser-role grants are explicitly revoked.

## Earlier Phase 1 worker-mode results

The results below were observed before the browser-mode changes and are preserved as historical regression evidence, not as a claim that the new final tree has passed them. They exercised isolated PostgreSQL/PostgREST, a signed loopback object service, the application and the optional image/ZIP worker.

| Check | Observed result |
|---|---|
| Entire repository unit suite | 275 files, 3,872 tests passed |
| TypeScript | `npx tsc --noEmit` passed |
| Repository ESLint | Zero errors; 58 existing warnings outside the new gallery modules |
| Optimized Next.js production build | Passed locally; this is a build, not a deployment |
| Local database/API/storage integration | 17 tests across four files passed |
| Chromium browser end-to-end | Four tests passed |
| Fresh migration installation | All four migrations applied to a separate empty schema clone; verification SQL passed |
| Empty-install rollback | Executed successfully on the empty verification database, followed by a successful fresh install |
| New code file size / whitespace | All new code files below 400 lines; `git diff --check` passed |

The pre-change unit baseline was 3,814 passing tests. The Phase 1 branch incorporated invoice/contract changes through main commit `1da6ffd`; the current branch additionally merges main through `28806d1` without replacing those changes. The suite exercises existing booking, invoice, contract, admin authentication and public-site behavior as well as the new gallery tests. No live client booking/payment/email workflow was exercised.

## What the integration tests actually exercised

- Existing booking/contact associations and unambiguous invoice/contract links, without duplicating clients or replacing Pixieset links.
- Standalone and isolated practice galleries; draft-by-default creation and explicit publication.
- Anonymous database/RPC denial; unauthorized admin, draft preview, password and cross-gallery access rejection.
- Correct download PIN requirements, authorization receipts for ZIP polling, and byte-for-byte original SHA-256 comparison.
- Access revocation after unpublishing, expiry, archiving and Trash; restore returns to Draft.
- A concurrent stale settings save cannot undo a password/PIN rotation.
- Same-file multipart recovery, including an object committed before its completion acknowledgment was lost.
- Lease expiration/reclaim, fencing against a superseded worker, and successful retry after an older failed processing job.
- Copy/move/remove set references, manual ordering, hidden-photo visibility and cover behavior.
- Retention-gated permanent deletion, deleted object verification and retained audit evidence.
- Temporary ZIP expiration and read-only object inventory.

## Load evidence and limits

The earlier worker-mode 100-photo and 1,000-photo tests uploaded every file through the real HTTP upload workflow, processed every photo through Sharp/worker jobs, and traversed every client API page. All photos reached Ready and all pages were read successfully. The final four-file integration run took about 53 seconds.

These fixtures were **synthetic 320 × 480 JPEGs of 1,168 bytes each**. They test queue/database/pagination behavior, not professional high-resolution transfer throughput or photographic color fidelity. Upload concurrency was six and processing used two queue consumers.

A separate Chromium check of the 1,000-photo gallery observed 60 rendered photos initially, 120 after Load more, and zero original-file requests during browsing. Images are derivatives and lazy loaded. ZIP unit tests streamed 100 and 1,000 entries using a generated 2400 × 1600 JPEG, asserted no more than two simultaneous source streams, verified extracted original contents, and exercised output-size failure cleanup. This is **not** evidence of a multi-gigabyte archive completed on a production worker.

Multipart recovery uses a 21 MiB padded JPEG transport fixture. It demonstrates part transport and interrupted-completion recovery; it is not a representative large camera photograph.

The new browser-mode scale test uses small generated JPEGs and actual file-input selection, Web Worker preparation, signed local storage transfers, client pagination and ZIP saving. It establishes queue and correctness behavior, not full-resolution transfer speeds or mobile memory capacity. The 1,000-photo case completed in 243.7 seconds with zero processing jobs.

## Browser and visual QA

The repeatable suite in `tests/gallery-browser/gallery.spec.ts` verifies:

1. Password rejection and correction, PIN rejection and correction, exact original download, and a fresh web-size download after changing resolution.
2. A 390-pixel mobile viewport, loaded portrait/landscape images, no horizontal overflow, arrow-key lightbox navigation and Escape.
3. Asynchronous ZIP preparation/download and unavailable state after unpublishing.
4. Direct cross-origin browser upload, worker completion to Ready, queue persistence during dashboard navigation, and no queue after sign-out.

Additional interactive Chromium checks covered practice-gallery creation, sets, settings, preview and ZIP downloads. Review caught and corrected stale pagination responses across sets/workspaces, cancellation ownership after immediate retry, partial year filtering, signed-out upload metadata visibility, and wrong-password retry behavior. Focused regressions cover those cases. Independent specification and quality reviews reported no remaining blockers in the reviewed scope.

Screenshots were visually inspected:

- [Client desktop](screenshots/ui-client-desktop.png)
- [Client mobile](screenshots/ui-client-mobile.png)
- [Admin desktop](screenshots/ui-admin-desktop.png)
- [Admin mobile](screenshots/ui-admin-mobile.png)

These use local practice fixtures and existing repository photographs. They show browser emulation, not physical iPhone/Android testing.

## Remaining verification before production readiness

- Confirm production private-bucket configuration, scoped credentials, exact-origin CORS and incomplete multipart lifecycle. Actual R2 browser PUT/GET/multipart has passed with synthetic scratch objects; full production deployment and large-camera-file throughput remain separate checks.
- Verify browser upload/preparation recovery and bounded ZIP part selection/retry using representative large photographs. Keep tabs open during preparation; oversized ZIP entries use direct download. Optional worker provisioning is not a release requirement for browser mode.
- Review representative camera profiles and photographs on calibrated displays. Automated tests check sRGB output, orientation, GPS removal, original integrity, configurable derivative dimensions and no upscaling; they do not establish visual color accuracy for every camera profile.
- Verify download/save/unzip behavior on physical iOS and Android browsers.
- Review existing dependency advisories before production release. `npm audit` reports 28 advisories (2 critical, 10 high, 15 moderate, 1 low), consistent with the pre-existing dependency set after removing newly introduced archive dependency advisories. This branch does not remediate unrelated framework/toolchain packages.
- Complete the project deployment workflow and confirm Vercel READY after production migration/configuration. This document adds no separate approval gate. See [README](README.md) for configuration, backups and rollback.

Phase 2 now includes favorites/proofing, Lightroom exports, delivery drafts and design presets; see [phase-2.md](phase-2.md). Verified-email invitations, edited-photo version replacement and additional per-set cover customization remain outside this implementation. Existing local archive copies and a separate backup remain necessary.

## Reproduction

Use the isolated local environment described in [README](README.md). Run the unit, lint and TypeScript commands normally. With the local app/API/object service running, stop the standalone worker and run `npm run test:galleries`, wait for completion, then run `npm run test:galleries:browser` sequentially; these legacy worker-mode tests explicitly drain jobs themselves. Run the browser-mode application suite separately with `npx playwright test -c playwright.gallery-browsermode.config.ts` and browser mode enabled; it does not need a worker. The database guard rejects any API other than loopback port 55320. Build separately after stopping the development server so they do not share `.next` output.
