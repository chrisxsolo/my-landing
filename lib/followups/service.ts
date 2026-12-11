import { followupTransport } from "./transport";
import type { EmailContext } from "../invoices/emailSend";
import { loadReminder } from "../admin/reminderService";
import { candidateIds, evaluateCandidate } from "./candidates";
import { sendGalleryFollowup } from "./gallery";
import { claimFollowup, finishFollowup, loadPolicies, recentRuns } from "./store";
import type { FollowupCandidate, FollowupPolicy, FollowupPreview } from "./types";
const PREVIEW_LIMIT = 100;
const MAX_SENDS_PER_RUN = 20;
const WORKER_TIME_MS = 240_000;
export async function previewFollowups(context: EmailContext): Promise<FollowupPreview> {
  const policies = await loadPolicies(context.db);
  const checkedAt = new Date().toISOString();
  const candidates: FollowupCandidate[] = [];
  for (const policy of policies) {
    for await (const id of candidateIds(context, policy)) {
      candidates.push(await evaluateCandidate(context, policy, id));
      if (candidates.length >= PREVIEW_LIMIT) return { policies, candidates, runs: await recentRuns(context.db), truncated: true, checkedAt };
    }
  }
  return { policies, candidates, runs: await recentRuns(context.db), truncated: false, checkedAt };
}
function eligible(candidate: FollowupCandidate): boolean {
  return candidate.problems.length === 0 && candidate.nextAt !== null && Date.parse(candidate.nextAt) <= Date.now();
}
async function deliveryGuard(context: EmailContext, policy: FollowupPolicy, id: string, runId: string) {
  const latestPolicy = (await loadPolicies(context.db)).find(item => item.kind === policy.kind);
  if (!latestPolicy?.enabled || latestPolicy.updated_at !== policy.updated_at) throw new Error("Schedule was paused or changed before delivery.");
  const current = await evaluateCandidate(context, latestPolicy, id, runId);
  if (!eligible(current)) throw new Error(current.problems[0] ?? "This follow-up is no longer due.");
}
async function deliverCandidate(context: EmailContext, policy: FollowupPolicy, candidate: FollowupCandidate, runId: string) {
  const guard = () => deliveryGuard(context, policy, candidate.id, runId);
  await guard();
  if (policy.kind === "gallery_expiring") return sendGalleryFollowup(context, candidate.id, guard);
  const type = policy.kind === "unsigned_contract" ? "contracts" : "invoices";
  const reminder = await loadReminder(context, type, candidate.id);
  if (reminder.preview.problems.length) throw new Error(reminder.preview.problems[0]);
  await reminder.send(`followup-${runId}`, async email => {
    await guard();
    const current = await loadReminder(context, type, candidate.id, `followup-${runId}`);
    if (current.preview.problems.length) throw new Error(current.preview.problems[0]);
    if (current.preview.to !== email.to || current.preview.subject !== email.subject || current.preview.html !== email.html || current.preview.text !== email.text)
      throw new Error("The document changed during delivery preparation.");
  });
}
export async function runFollowups(context: EmailContext) {
  const started = Date.now();
  const summary = { sent: 0, held: 0, scanned: 0, limited: false };
  const policies = await loadPolicies(context.db);
  for (const policy of policies.filter(item => item.enabled)) {
    for await (const id of candidateIds(context, policy)) {
      if (Date.now() - started > WORKER_TIME_MS || summary.sent + summary.held >= MAX_SENDS_PER_RUN) return { ...summary, limited: true };
      summary.scanned++;
      const candidate = await evaluateCandidate(context, policy, id);
      if (!eligible(candidate)) continue;
      const runId = await claimFollowup(context.db, policy, id, candidate.createdAt, candidate.nextAt!);
      if (!runId) continue;
      try {
        await deliverCandidate(followupTransport(context), policy, candidate, runId);
        await finishFollowup(context.db, runId, "sent", "Sent through connected Gmail.");
        summary.sent++;
      } catch (error) {
        // Conservative even for preflight failures: no automatic retry after a claimed send.
        // A crash leaves `claimed`, which is also a permanent automatic-send hold.
        console.error("[client-followups] delivery held:", error instanceof Error ? error.message : "Unknown error");
        const reason = error instanceof Error ? error.message : "Delivery result unavailable.";
        await finishFollowup(context.db, runId, "uncertain", `Automatic delivery held: ${reason.slice(0, 160)} Review Gmail Sent before sending any manual reminder.`);
        summary.held++;
      }
    }
  }
  return summary;
}
