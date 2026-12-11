import type { SupabaseClient } from '@supabase/supabase-js';
import { INVOICE_PAYMENT_REPORTS_TABLE } from '../invoices/constants';
const PAGE_SIZE = 500;
/** Page the complete queue: a capped count could hide a client's payment report. */
export async function attentionReportCounts(db: SupabaseClient): Promise<Map<string, number>> {
  const counts = new Map<string, number>();
  for (let offset = 0; ; offset += PAGE_SIZE) {
    const { data, error } = await db.from(INVOICE_PAYMENT_REPORTS_TABLE).select('invoice_id').eq('status', 'pending')
      .order('id').range(offset, offset + PAGE_SIZE - 1);
    if (error) throw error;
    for (const row of data ?? []) counts.set(row.invoice_id, (counts.get(row.invoice_id) ?? 0) + 1);
    if ((data?.length ?? 0) < PAGE_SIZE) return counts;
  }
}
