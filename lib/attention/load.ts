import type { SupabaseClient } from '@supabase/supabase-js';
import { listInvoiceRecords } from '../invoices/store';
import { summarizeInvoice } from '../invoices/adminView';
import { attentionReportCounts } from './paymentReports';
import { listContractRecords } from '../contracts/store';
import { summarizeContract } from '../contracts/adminView';
import { GALLERY_TABLES } from '../galleries/constants';
import { STAGING_TABLE } from '../paymentApproval';
import { contractAttention, EXPIRING_DAYS, galleryAttention, invoiceAttention, type AttentionItem, type AttentionResponse, type ExpiringGallery } from './items';
import { galleryWork } from './galleryWork';
import { deliveryIssues } from './deliveryIssues';
const SOURCE_LIMIT = 1000;

async function invoices(db: SupabaseClient, today: string) {
  const [records, reports] = await Promise.all([listInvoiceRecords(db), attentionReportCounts(db)]);
  return { items: invoiceAttention(records.map(record => summarizeInvoice(record, today, undefined, reports.get(record.invoice.id) ?? 0))), limited: records.length >= SOURCE_LIMIT };
}
async function contracts(db: SupabaseClient, today: string) {
  const records = await listContractRecords(db);
  return { items: contractAttention(records.map(record => summarizeContract(record, today))), limited: records.length >= SOURCE_LIMIT };
}
async function galleries(db: SupabaseClient, now: Date) {
  const end = new Date(now.getTime() + EXPIRING_DAYS * 86400000).toISOString();
  const result = await db.from(GALLERY_TABLES.galleries).select('id,title,client_name,status,is_practice,expires_at', { count: 'exact' })
    .eq('is_practice', false).eq('status', 'published').gt('expires_at', now.toISOString()).lte('expires_at', end).order('expires_at').limit(SOURCE_LIMIT);
  if (result.error) throw result.error;
  return { items: galleryAttention((result.data ?? []) as ExpiringGallery[], now), limited: (result.count ?? 0) > SOURCE_LIMIT };
}
async function stagedPayments(db: SupabaseClient) {
  const result = await db.from(STAGING_TABLE).select('id,client_name,amount_cents,paid_at', { count: 'exact' }).eq('status', 'pending').order('paid_at').limit(SOURCE_LIMIT);
  if (result.error) throw result.error;
  const items: AttentionItem[] = (result.data ?? []).map(row => ({
    id: `staged-${row.id}`, kind: 'payments', title: `Detected payment · ${row.client_name || 'Unmatched client'}`,
    detail: 'Awaiting verification · not counted as paid', date: row.paid_at, action: 'Review payment', href: '/admin?tab=payments&review=payments',
  }));
  return { items, limited: (result.count ?? 0) > SOURCE_LIMIT };
}
export async function loadAttention(db: SupabaseClient, today: string, now = new Date()): Promise<AttentionResponse> {
  const names = ['Invoices and payment reports', 'Contracts', 'Galleries', 'Detected payments', 'Selections and delivery', 'Email delivery'];
  const results = await Promise.allSettled([invoices(db, today), contracts(db, today), galleries(db, now), stagedPayments(db), galleryWork(db), deliveryIssues(db, now)]);
  const warnings: string[] = [];
  const items = results.flatMap((result, index) => {
    if (result.status === 'rejected') {
      console.error(`[attention] ${names[index]} failed`, result.reason);
      warnings.push(`${names[index]} could not be checked. Refresh to try again.`);
      return [];
    }
    if (result.value.limited) warnings.push(`${names[index]} reached the ${SOURCE_LIMIT}-record limit. Open that section to review more.`);
    return result.value.items;
  });
  return { items: items.sort((a,b) => (a.date ?? '').localeCompare(b.date ?? '')), warnings, checkedAt: now.toISOString() };
}
