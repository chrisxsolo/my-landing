import type { EmailContext } from "../invoices/emailSend";
import { normalizeClientSessionDate } from "../clientSessions";
import { loadReminder } from "../admin/reminderService";
import { requireInvoiceRecord } from "../invoices/http";
import { requireContractRecord } from "../contracts/http";
import { standingOf } from "../invoices/adminView";
import { CONTRACTS_TABLE } from "../contracts/constants";
import { INVOICES_TABLE } from "../invoices/constants";
import { GALLERY_TABLES } from "../galleries/constants";
import { galleryFollowup } from "./gallery";
import { checked, entityRuns } from "./store";
import { scheduleNext, type FollowupCandidate, type FollowupPolicy } from "./types";
const SOURCE = {
  unsigned_contract: { table: CONTRACTS_TABLE, status: "sent", start: "sent_at" },
  invoice_due: { table: INVOICES_TABLE, status: "sent", start: "sent_at" },
  gallery_expiring: { table: GALLERY_TABLES.galleries, status: "published", start: "created_at" },
};
export async function* candidateIds(context: EmailContext, policy: FollowupPolicy) {
  if (!policy.enabled_at) return;
  const source = SOURCE[policy.kind];
  for (let offset = 0; ; offset += 100) {
    const rows = checked(await context.db.from(source.table).select("id").eq("is_practice", false)
      .eq("status", source.status).gte(source.start, policy.enabled_at).order("id").range(offset, offset + 99)) ?? [];
    for (const row of rows) yield row.id as string;
    if (rows.length < 100) return;
  }
}
async function sourceCandidate(context: EmailContext, policy: FollowupPolicy, id: string, ownKey?: string) {
  if (policy.kind === "gallery_expiring") {
    const { gallery, problems } = await galleryFollowup(context, id);
    return { label: gallery.title, createdAt: gallery.created_at, anchor: gallery.expires_at, lastSent: null, problems };
  }
  const type = policy.kind === "unsigned_contract" ? "contracts" : "invoices";
  const { preview } = await loadReminder(context, type, id, ownKey);
  if (type === "contracts") {
    const { contract } = await requireContractRecord(context.db, id);
    return { label: preview.label, createdAt: contract.sent_at ?? "", anchor: contract.sent_at, lastSent: preview.lastSentAt,
      problems: [...preview.problems, ...(contract.is_practice !== false ? ["Practice documents are excluded."] : [])] };
  }
  const record = await requireInvoiceRecord(context.db, id);
  const standing = standingOf(record, context.today);
  const anchor = standing.next ? standing.next.due_date ?? normalizeClientSessionDate(record.invoice.sent_at) : null;
  return { label: preview.label, createdAt: record.invoice.sent_at ?? "", anchor, lastSent: preview.lastSentAt,
    problems: [...preview.problems, ...(record.invoice.is_practice !== false ? ["Practice documents are excluded."] : [])] };
}
export async function evaluateCandidate(context: EmailContext, policy: FollowupPolicy, id: string, ownRun?: string): Promise<FollowupCandidate> {
  const source = await sourceCandidate(context, policy, id, ownRun ? `followup-${ownRun}` : undefined);
  const runs = (await entityRuns(context.db, policy.kind, id)).filter(run => run.id !== ownRun);
  const cutoff = policy.enabled_at && source.createdAt && Date.parse(source.createdAt) >= Date.parse(policy.enabled_at);
  return { kind: policy.kind, id, label: source.label, createdAt: source.createdAt,
    nextAt: scheduleNext(policy, source.anchor, runs, source.lastSent),
    problems: [...source.problems, ...(!cutoff ? ["Created or sent before this schedule was enabled."] : [])] };
}
