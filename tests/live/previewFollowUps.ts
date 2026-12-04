// ─────────────────────────────────────────────────────────────────────────────
// Dry run of the 48-hour follow-up worker against the real inbox and CRM.
//
//   FOLLOW_UP_PREVIEW=1 npx tsx --env-file=.env.local tests/live/previewFollowUps.ts
//
// Read-only. It lists what the worker WOULD do for each open inquiry: no row
// is written, no Gmail draft is created, no model is called and nothing is
// sent. It also reports whether the connected Gmail token may create drafts.
// Works before the migration is applied.
// ─────────────────────────────────────────────────────────────────────────────

import { runFollowUps } from "../../lib/inquiryFollowUp/run";
import { createRunDeps } from "../../lib/inquiryFollowUp/service";
import { canCreateDrafts } from "../../lib/inquiryFollowUp/gmailClient";
import { getValidTokens } from "../../lib/gmailTokens";
import { REASON_LABELS, type FollowUpReason } from "../../lib/inquiryFollowUp/types";

async function main(): Promise<void> {
  if (process.env.FOLLOW_UP_PREVIEW !== "1") {
    console.log("Set FOLLOW_UP_PREVIEW=1 to run the read-only preview.");
    return;
  }
  const tokens = await getValidTokens();
  if (!tokens) throw new Error("Gmail is not connected.");
  console.log(`Gmail can create drafts: ${(await canCreateDrafts(tokens.access_token)) ? "yes" : "NO — reconnect Gmail to grant gmail.compose"}`);

  const summary = await runFollowUps(await createRunDeps(), { mode: "preview" });
  console.log(`Switch is ${summary.enabled ? "ON" : "OFF"}. Checked ${summary.checked} open inquiries.\n`);
  for (const item of [...summary.items].sort((a, b) => a.firstReplyAt.localeCompare(b.firstReplyAt))) {
    const reason = item.reason ? ` — ${REASON_LABELS[item.reason as FollowUpReason] ?? item.reason}` : "";
    console.log(`#${item.inquiryId} ${item.name} | first reply ${item.firstReplyAt} | 48h ${item.dueAt} | ${item.outcome}${reason}${item.backfill ? " | older lead" : ""}`);
    if (item.detail) console.log(`    ${item.detail}`);
  }
  for (const error of summary.errors) console.log(`ERROR ${error}`);
}

main().catch((error) => { console.error(error); process.exit(1); });
