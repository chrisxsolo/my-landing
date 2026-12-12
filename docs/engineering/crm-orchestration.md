# CRM orchestration and AI Operations

**Local implementation, December 11, 2026 Pacific. Keep automation off.** Manual Sync Gmail in Booking approvals runs separately from the paused workflow. The evidence below refers to the initial local implementation before release checks.

## What changed

At the pinned baseline `1a93c1decaa82049119b6ec43b48e79a8e2967c5`, the inbox assistant already reconciled mailbox history and could create guarded Gmail drafts. Booking approvals had a separate manual Sync Gmail action. The missing step was a durable handoff from a verified inbox event to that same booking workflow.

| Area | Reused behavior and ownership |
| --- | --- |
| Inbox | `lib/inboxAssistant/{worker,process,mail,history,evidence,draft,draftBudget}.ts` retains cursor management, identity, sender checks, draft fingerprint, editor and follow-up guards, signature and email spending. The handoff happens at evidence persistence. |
| Booking | `lib/bookingApprovals/{gmail,evidence,model,store,review,pricing}.ts` supplies the bounded scan, assessment, facts schema, availability checks, templates and native review. Manual Sync Gmail and Confirm & prepare still use this code. |
| Roles | `lib/crmOrchestration/{registry,policy,booking,documents,worker,store,extraction}.ts` defines v1 capabilities, routing, field provenance, deterministic adapters, leases and an optional review suggestion. No new framework or service. |
| Storage | `supabase/migrations/20261212050424_crm_orchestration.sql` adds jobs, event history, controls, service-only functions and a generation trigger. The existing booking approval is authoritative. Its preparation links native records. The questionnaire revision stays independent. |
| Admin | `app/admin/ai-operations/OperationsPanel.tsx`, `app/api/admin/ai-operations/route.ts` and `lib/crmOrchestration/admin.ts` use the existing Studio AI tab. Writing & training opens the existing AI training and rules UI. |
| Manual paths | With the new switch on outside shadow, `app/api/admin/sessions/sync-gmail/route.ts` checks managed session ownership before Gmail suggestions. `lib/dotCrm/prepare.ts` checks existing idempotency keys first and directs new conflicting requests to Booking approvals. The native Dot transaction retains its inquiry lock and document checks. |

Read-only checks on the intended Supabase project found both original RPCs, the booking and inbox migration families and an active ten-minute `inbox-assistant-tick`. The migration timestamps differed from the checkout. There were zero live or preview inbox accounts and no active watch or sync heartbeat was verified. Vercel configuration metadata was unavailable. Neither a scheduled job nor checked-in flags establish that production is working. No new cron, subscription or OAuth scope was added.

## Event sequence and safety

1. Authenticated push and scheduled inbox processing keep their existing responsibilities. The inbox owns all history and reconciliation. Only the latest uniquely timed, linked live message can request a handoff. Older messages, preview and disabled mode use the original path. Recovery and uncertain writes cannot start a new evaluation.
2. In one transaction `crm_handoff` verifies the inbox lease, calls `inbox_apply_evidence` and records work. A failed enqueue rolls back that reconciliation. The inbox already has one row per mailbox and Gmail message. A unique constraint allows one job per inbox row, version and origin. A manual shadow comparison has its own origin and can run once per original event.
3. Only the existing authenticated scheduled route `POST /api/inbox-assistant/worker` drains booking work after the inbox returns. The route has a 60-second limit. The booking cutoff is 52 seconds from entry, with at least 26 seconds required before starting a claim and a maximum of two claims per invocation. Slow inbox runs can defer the entire booking queue. Push performs no booking scan.
4. The worker verifies live generation, mailbox, lease, inquiry snapshot hash and approval revision. It uses the native search from inquiry creation, capped at 25 messages, because the inbox thread alone cannot rule out a second conversation. The worker checks direct authenticated headers, current blocked senders, thread and reference coverage. It checks Gmail profile identity and history again before returning a write. A Gmail change during the last network round trip remains possible. Gmail and Postgres do not share a transaction.
5. Only a complete studio offer followed by explicit client acceptance in the same two-message conversation can reach automatic preflight. Earlier terms, multiple sessions, ambiguous time, a different location or service, group ambiguity, price disagreement, known venue-hours checks, owner edits and existing records require review. Pacific dates use message time. A DST gap or fold cannot be resolved by guessing. The calendar is the local availability and overlap check. No external free/busy or venue hours are fetched.
6. The invoice, contract and gallery adapters inspect one native review. They have no model, email or independent write interface. Integer cents, taxes, travel, retainer, deadlines, active template and client-only gallery settings come from the native domain. The worker checks current flags again. `crm_finish` locks the current records and checks the generation, lease, input hash, revision, references, template and active document conflicts. It calls `save_booking_review` inside the same transaction as job completion. New linked drafts use `prepare_booking_bundle`. Failure rolls back the whole bundle. Existing matching evidence is a no-op. Partial records are never adopted.
7. A changed agreement after preparation is an owner review. It cannot delete a gallery, cancel a contract, change payment history or overwrite saved facts. While delivery is sending or unknown the run can flag an amendment without changing the delivery revision. A held agreement is saved as review so a manual cache hit cannot silently promote it.
8. Email stays on its existing draft path. In review and prepare modes sensitive replies must pass an additional clarification check. A booking run never authorizes a statement of delivery, payment, signature or confirmed reservation. A Gmail draft, a Sent match, an accepted delivery, a signature and a verified payment are separate events. The existing explicit owner flow retains `claim_booking_delivery`, preview and revision checks, and `finish_booking_delivery`.

## Configuration and permissions

All new switches are server-side and disabled by default. Literal `true` is required. A queued job can lose permissions after enqueue and cannot gain a stronger mode.

| Control | Effect |
| --- | --- |
| `CRM_ORCHESTRATION_ENABLED` | Missing or false bypasses new handoffs and booking claims. New session and Dot conflict checks apply when this switch is true outside shadow. |
| `BOOKING_APPROVALS`, `INBOX_LIVE_APPROVED` | Both must be true for the new handoff. A live, connected inbox, current generation and a configured worker are also required. |
| `BOOKING_SHADOW` | Comparison only. Stores field statuses and differences in the job. No new approval, document, Gmail write or extraction call. This existing flag also affects manual booking preparation and sending. |
| `BOOKING_AUTO_PREPARE`, `BOOKING_GALLERIES` | Both must be true outside shadow for automatic bundles. Otherwise the maximum is review. A paused dependent role blocks preparation. |
| `BOOKING_SEND` | Existing independent owner delivery setting. The worker has no send action. Leave it unchanged. |
| `CRM_EXTRACTION_ENABLED`, `CRM_EXTRACTION_DAILY_USD` | Optional suggestions require both explicit opt-in and a finite positive separate daily allowance in USD. Missing or invalid values disable extraction. |
| `INBOX_ASSISTANT_AI_APPROVED`, `CLAUDE_EMAIL_MODEL`, `CLAUDE_EMAIL_EFFORT`, `AI_EMAIL_MONTHLY_BUDGET_USD` | Existing consent, priced model, effort and monthly email controls. Provider authentication stays server-side. No admin prompt can grant capabilities. |

Use the [inbox activation checklist](inbox-assistant.md) for watch ownership, verified OAuth identity, authenticated Pub/Sub, Vault, worker authorization, preview and consent. Production configuration checks remain in `lib/inboxAssistant/auth.ts`. Do not fake production configuration to run local tests. Inbox preview produces no booking jobs. **Booking shadow requires a live inbox.** It does not pause independent email drafting or follow-ups. Use synthetic adapters for a completely offline comparison.

The API requires `requireAdmin`, returns private no-store data, validates filter and action shapes and requires same-origin JSON writes. A server-selected mailbox scopes job actions. The job tables enforce RLS and deny anonymous and authenticated browser access. The new routines use invoker privileges. Review [Supabase API security](https://supabase.com/docs/guides/api/securing-your-api) and the [changelog](https://supabase.com/changelog.md) before applying grants. No raw inbox data, approval notes, private document links, prompts or credentials belong in job logs.

## Costs, review and recovery

- Deterministic extraction runs first. Only an unparsed short studio offer with a simple client reply can reach the optional model. The request carries the studio excerpt and a source ID. The output must identify a verbatim span that the native parser accepts. Forged IDs, invented terms, extra fields and missing cost evidence cannot authorize preparation. Suggestions always require owner review. This path uses the existing automatic Anthropic caller, a 20-second timeout, 300 output tokens, no retries and no provider fallback.
- Before a call, email accounting must be available and below its configured cap. Extraction uses a **separate** Pacific daily allowance. A serialized database reservation permits at most one call per job and one unresolved call across the studio. Failed or ambiguous accounting leaves a hold. Check provider records privately before settling verified usage. A verified unused hold requires a separately reviewed accounting correction. Never clear a hold by replaying a job. Email and extraction estimates are separate from the provider's total bill.
- Open **Studio → AI Operations** at `/admin?tab=ai`. The health threshold is 30 minutes. Check the watch, last inbox sync, worker check and success together. A successful empty poll updates success. Pending, failed and review counts describe job states. A review flag is historical even after an owner fixes the booking. The Gmail uncertainty count includes the connected inbox. Seven-day metrics use run creation time and latest attempt duration. Document counts represent the same atomic bundle. Only labeled candidates have a correctness denominator. No draft approval rate, edit rate, independent per-document failure rate or cost per owner-validated booking is inferred.
- Filter by inquiry, status, trigger, role or Pacific date. Compare evidence, current saved details, native statuses and payments. The Gmail link uses the browser's active account, so confirm the mailbox. **Looks correct** and **Needs correction** label the matching candidate only. Use Booking approvals for edits. A mismatch, missing evidence or a stale revision calls for checking the newest mail and using manual Sync Gmail if needed. A new verified event can start a fresh evaluation.
- Claims use row locks, skipped locked rows and a 55-second lease. Temporary failures wait 60, 120 or 240 seconds plus up to 15 seconds of jitter, subject to the next scheduled tick. A fourth failed attempt or expired final claim stops automatically. A lost commit acknowledgement is recovered by checking durable state and lease expiry. Do not replay a payload directly.
- **Retry evaluation** accepts only failed or cancelled original jobs with matching current inquiry and revision. **Run shadow check** uses a separate read-only evaluation. Neither action retries a Gmail write. Inspect uncertain writes privately in Gmail Drafts and Sent using the original inbox recovery procedure. The system makes no exactly-once guarantee for external calls.
- **Pause workflow** or a role change rotates the generation and cancels pending and leased evaluations. Pausing the inbox retires work for its old generation. Already accepted provider calls cannot be recalled and may still settle accounting. The migration starts paused. After inbox and flag authorization, use **Resume workflow** to accept new work. Resume does not silently requeue cancelled work. Inbox replies and independent follow-ups retain separate controls.
- The proposed manual retention policy awaits owner review. After 30 days review closed evidence excerpts for redaction, and after 90 days review terminal event detail for minimization. Preserve unresolved cases, audit requirements, booking revisions, idempotency keys, accounting, financial and signed records. Confirm applicable retention requirements and back up before any purge. No automatic deletion or retention schedule was installed.

## Verification and release gates

1. Review the branch diff against the pinned baseline, compare remote objects by definition and verify a restorable backup. Inspect the migration and run it with all new flags off on an isolated disposable Supabase project first. The existing integration harness drops and recreates the local public schema. Never point it at a shared database. It now includes `supabase/test/crm-orchestration.sql` for read-only privilege, trigger and RLS checks.
2. Run the commands below with existing dependencies and synthetic local fixtures. For Playwright, clear any remote admin URL override and use the local fixture server. Keep Gmail and model calls mocked. Use the normal release environment for the full build only after verifying permitted data access.

```sh
node_modules/.bin/vitest run tests/unit/crmOrchestration tests/unit/bookingBundles tests/unit/inboxAssistant tests/unit/dotCrm tests/unit/emailScheduleRoutes.test.ts
node_modules/.bin/tsc --noEmit
npm run lint
npm test
npm run test:legacy
npm run test:integration -- tests/integration/crmOrchestration.test.ts tests/integration/inboxQueue.test.ts tests/integration/inboxWorker.test.ts tests/integration/inboxEvidence.test.ts tests/integration/inboxBudget.test.ts tests/integration/bookingApprovals.test.ts
node_modules/.bin/playwright test ai-operations.spec.ts inbox-assistant.spec.ts booking-approvals.spec.ts --config playwright.admin.config.ts --project chromium
npm run build
```

3. Replay a synthetic offer for a future 60-minute graduation session at SJSU with one extra outfit and a $575 quote. Expect $287.50 each with the default retainer and zero tax. Without the outfit expect $500. Confirm one draft invoice, one draft contract, one private draft gallery without expiry, one pending session and no sends, signatures or payments. Repeat concurrently, expire a lease, edit the approval and interrupt preparation. Verify no duplicates or partial links. Try cancellation, DST ambiguity, alternate dates, old quotes, a different mailbox, a practice recipient, malformed model data and unresolved usage. Each unsafe case must hold or become stale.
4. Verify Studio authorization, keyboard navigation, light and dark contrast, 320/390/1280 pixel widths, filtering, evidence comparison, feedback, pause and recovery. Compare job state with the native records. Confirm no secret URL or message body appears in telemetry. Check the [Gmail history procedure](https://developers.google.com/workspace/gmail/api/guides/sync), [push configuration](https://developers.google.com/workspace/gmail/api/guides/push) and [Workspace data policy](https://developers.google.com/workspace/workspace-api-user-data-developer-policy) before any approved mailbox use.
5. Each live step requires owner approval. After the isolated gates pass, verify the production destination and backup, apply the additive migration with flags off, rerun grant checks and verify a healthy deployed build. Start with supervised shadow, then synthetic review and only then limited draft preparation. Review false positives, label coverage and actual owner review time before widening. Model suggestions require separate consent and budget review. No automated action can enable sending.
6. To roll back, pause the booking workflow first so leases are invalidated. Disable both new switches, restore the prior application if needed and verify that manual booking, inbox, follow-up and Dot paths retain their intended settings. Preserve the additive schema, jobs, evidence, drafts and all issued records. Do not reset the database or drop populated tables.

### Evidence from this checkout

| Check | Observed result |
| --- | --- |
| Baseline focused checks | 165 passed before implementation. |
| Final focused checks | 195 passed in 27 files including synthetic native pricing, template rendering, gallery rules, mocked Gmail/model, admin controls and DOM interaction. |
| Full Vitest run | 4,904 passed out of 4,905. The gallery storage HTTP test failed to listen on loopback with EPERM, including on an isolated retry. |
| Legacy, TypeScript and lint | 191 legacy tests passed. TypeScript passed. ESLint reported 0 errors and 50 warnings across the repository. |
| Next.js 16.5.1 | Isolated Webpack compile mode passed with cached fonts and synthetic config. A full offline Webpack build passed compilation and TypeScript, then public pages failed during prerender with unavailable Supabase and CDN reads. The default Turbopack attempt stalled. |
| Database and browser | Five new integration scenarios and the grant assertions were written but not executed. Local Supabase was unavailable and the Colima socket was inaccessible. Playwright discovered nine Chromium cases across the three files. Local listener and Chromium launch permissions prevented visual and keyboard verification. |

No live email, client document, signature, payment, gallery, provider charge, migration, release or flag change was made. Database concurrency, rollback, rendered browser behavior and production readiness remain unverified. See also [Booking approvals](booking-approvals.md) and [Dot CRM](../dot-crm.md).
