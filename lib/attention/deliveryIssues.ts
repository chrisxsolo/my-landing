import type { SupabaseClient } from "@supabase/supabase-js";
import { RECOVERY_TABLE } from "@/lib/clientDocumentRecovery";
import { FOLLOWUP_TABLES } from "@/lib/followups/types";
import type { AttentionItem } from "./items";

export async function deliveryIssues(db: SupabaseClient, now = new Date()) {
  const [recoveries, followups] = await Promise.all([
    db.from(RECOVERY_TABLE).select("id,scope,document_id,status,requested_at").in("status", ["sending", "uncertain"]).order("requested_at").limit(1000),
    db.from(FOLLOWUP_TABLES.runs).select("id,kind,status,claimed_at").in("status", ["claimed", "uncertain"]).order("claimed_at").limit(1000),
  ]);
  if (recoveries.error || followups.error) throw recoveries.error || followups.error;
  const stalled = (status: string, date: string) => status === "uncertain" || Date.parse(date) < now.getTime() - 10 * 60_000;
  const items: AttentionItem[] = (recoveries.data ?? []).filter(row => stalled(row.status, row.requested_at)).map(row => ({
    id: `recovery-${row.id}`, kind: "followups", title: "Fresh document link needs review", date: row.requested_at,
    detail: "Check Gmail Sent, then resend the current document link if needed. The expired link was replaced.", action: "Review document",
    href: row.scope === "contract" ? `/admin?tab=contracts&contract=${row.document_id}` : `/admin?tab=invoices&invoice=${row.document_id}`,
  }));
  const scheduled: AttentionItem[] = (followups.data ?? []).filter(row => stalled(row.status, row.claimed_at)).map(row => ({
    id: `followup-${row.id}`, kind: "followups", title: "Scheduled email needs review", date: row.claimed_at,
    detail: "Delivery could not be confirmed. Automatic retries are held; check Gmail Sent.", action: "Review follow-ups", href: "/admin/followups",
  }));
  return { items: [...items, ...scheduled], limited: recoveries.data?.length === 1000 || followups.data?.length === 1000 };
}
