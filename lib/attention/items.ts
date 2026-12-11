import type { InvoiceSummary } from '../invoices/adminView';
import type { ContractSummary } from '../contracts/adminView';
import { AWAITING_SIGNATURE_STATUSES } from '../contracts/constants';
import { formatCents } from '../invoices/money';
export const EXPIRING_DAYS = 7;
export const ATTENTION_GROUPS = { payments: 'Payments awaiting verification', invoices: 'Overdue invoices', contracts: 'Unsigned contracts', selections: 'Selections awaiting review', delivery: 'Galleries ready to deliver', galleries: 'Galleries nearing expiration', followups: 'Email delivery needs review' } as const;
export type AttentionKind = keyof typeof ATTENTION_GROUPS;
export interface AttentionItem { id: string; kind: AttentionKind; title: string; detail: string; date: string | null; action: string; href: string }
export interface AttentionResponse { items: AttentionItem[]; warnings: string[]; checkedAt: string }
export interface ExpiringGallery { id: string; title: string; client_name: string; status: string; is_practice: boolean; expires_at: string | null }

export function invoiceAttention(rows: readonly InvoiceSummary[]): AttentionItem[] {
  return rows.filter(row => !row.practice).flatMap(row => {
    const common = { title: `Invoice #${row.number} · ${row.clientName || 'No client'}`, date: row.dueDate, href: `/admin?tab=invoices&invoice=${encodeURIComponent(row.id)}` };
    const items: AttentionItem[] = [];
    if (row.pendingReports > 0) items.push({ ...common, id: `report-${row.id}`, kind: 'payments', detail: `${row.pendingReports} payment report${row.pendingReports === 1 ? '' : 's'} to verify`, action: 'Verify payment' });
    if (row.overdueCents > 0) items.push({ ...common, id: `invoice-${row.id}`, kind: 'invoices', detail: `${formatCents(row.overdueCents)} overdue${row.pendingReports > 0 ? ' · verify reported payment first' : ''}`, action: row.pendingReports ? 'Verify payment' : 'Review invoice' });
    return items;
  });
}
export function contractAttention(rows: readonly ContractSummary[]): AttentionItem[] {
  return rows.filter(row => !row.practice && (AWAITING_SIGNATURE_STATUSES.includes(row.status) || row.status === 'expired')).map(row => ({
    id: `contract-${row.id}`, kind: 'contracts', title: `Contract #${row.contract_number} · ${row.client_name || 'No client'}`,
    detail: row.needs_countersignature ? 'Client signed · needs your signature' : row.status === 'expired' ? 'Signing deadline or link expired · follow up with client' : 'Awaiting client signature',
    date: row.sent_at, action: row.needs_countersignature ? 'Countersign' : 'Review contract', href: `/admin?tab=contracts&contract=${encodeURIComponent(row.id)}`,
  }));
}
export function galleryAttention(rows: readonly ExpiringGallery[], now: Date): AttentionItem[] {
  const end = now.getTime() + EXPIRING_DAYS * 86400000;
  return rows.filter(row => !row.is_practice && row.status === 'published' && row.expires_at && Date.parse(row.expires_at) > now.getTime() && Date.parse(row.expires_at) <= end).map(row => ({
    id: `gallery-${row.id}`, kind: 'galleries', title: `${row.title} · ${row.client_name || 'No client'}`, detail: 'Expires within 7 days', date: row.expires_at,
    action: 'Manage expiration', href: `/admin/galleries/${encodeURIComponent(row.id)}`,
  }));
}
