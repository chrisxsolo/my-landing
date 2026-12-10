# Gallery Phase 1 verification — December 10, 2026

The core gallery implementation is on `codex/native-client-galleries`. It has been exercised against isolated local PostgreSQL/PostgREST, a signed loopback object service, the actual application, and the actual image/ZIP worker. It has **not** been deployed to production or verified against Cloudflare R2. No production database changes or client messages were made.

## Automated results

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

The pre-change unit baseline was 3,814 passing tests. The final feature branch also incorporates the latest invoice/contract changes through main commit `1da6ffd`; four additional existing-feature tests arrived with that update. The suite exercises existing booking, invoice, contract, admin authentication and public-site behavior as well as the new gallery tests. No live client booking/payment/email workflow was exercised.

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

Both the 100-photo and 1,000-photo tests uploaded every file through the real HTTP upload workflow, processed every photo through Sharp/worker jobs, and traversed every client API page. All photos reached Ready and all pages were read successfully. The final four-file integration run took about 53 seconds.

These fixtures were **synthetic 320 × 480 JPEGs of 1,168 bytes each**. They test queue/database/pagination behavior, not professional high-resolution transfer throughput or photographic color fidelity. Upload concurrency was six and processing used two queue consumers.

A separate Chromium check of the 1,000-photo gallery observed 60 rendered photos initially, 120 after Load more, and zero original-file requests during browsing. Images are derivatives and lazy loaded. ZIP unit tests streamed 100 and 1,000 entries using a generated 2400 × 1600 JPEG, asserted no more than two simultaneous source streams, verified extracted original contents, and exercised output-size failure cleanup. This is **not** evidence of a multi-gigabyte archive completed on a production worker.

Multipart recovery uses a 21 MiB padded JPEG transport fixture. It demonstrates part transport and interrupted-completion recovery; it is not a representative large camera photograph.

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

- Authenticated Cloudflare setup: separate private Standard bucket, scoped credentials, exact-origin CORS, incomplete multipart lifecycle, and actual R2 PUT/GET/multipart/cache headers. Locally generated S3 signatures and the local adapter cannot prove Cloudflare integration.
- Provision a persistent worker host, configure its secrets/scratch space/process supervisor, then verify real throughput and recovery on representative large photographs and multi-part ZIPs.
- Review representative camera profiles and photographs on calibrated displays. Automated tests check sRGB output, orientation, GPS removal, original integrity, configurable derivative dimensions and no upscaling; they do not establish visual color accuracy for every camera profile.
- Verify download/save/unzip behavior on physical iOS and Android browsers.
- Review existing dependency advisories before production release. `npm audit` reports 28 advisories (2 critical, 10 high, 15 moderate, 1 low), consistent with the pre-existing dependency set after removing newly introduced archive dependency advisories. This branch does not remediate unrelated framework/toolchain packages.
- Obtain explicit approval before production migrations, secrets, worker rollout or Vercel production deployment. See [README](README.md) for configuration, backups and rollback.

Favorites/proofing, Lightroom exports, verified-email invitations, delivery drafts, design presets, edited-photo version replacement and advanced per-set cover customization remain subsequent work. No controls pretend those workflows are available. Existing local archive copies and a separate backup remain necessary.

## Reproduction

Use the isolated local environment described in [README](README.md). Run the unit, lint and TypeScript commands normally. With the local app/API/object service running, stop the standalone worker and run `npm run test:galleries`, then `npm run test:galleries:browser`; these tests explicitly drain jobs themselves. The database guard rejects any API other than loopback port 55320. Build separately after stopping the development server so they do not share `.next` output.
