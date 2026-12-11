import { describe, expect, it } from 'vitest';
import { invoiceAttention, contractAttention, galleryAttention } from '@/lib/attention/items';
import type { InvoiceSummary } from '@/lib/invoices/adminView';
import type { ContractSummary } from '@/lib/contracts/adminView';
const invoice = { id: 'invoice', number: 1, clientName: 'Alex', practice: false, status: 'overdue', overdueCents: 15000, pendingReports: 1, dueDate: '2026-12-01' } as InvoiceSummary;
const contract = { id: 'contract', contract_number: 2, client_name: 'Alex', practice: false, status: 'sent', needs_countersignature: false, sent_at: '2026-12-01' } as ContractSummary;
describe('Needs attention', () => {
  it('prioritizes payment verification separately from overdue invoices', () => {
    const items = invoiceAttention([invoice]);
    expect(items.map(item => item.kind)).toEqual(['payments', 'invoices']);
    expect(items[0].action).toBe('Verify payment');
    expect(items[0].href).toBe('/admin?tab=invoices&invoice=invoice');
  });
  it('excludes practice work and settled invoices', () => {
    expect(invoiceAttention([{ ...invoice, practice: true }])).toEqual([]);
    expect(invoiceAttention([{ ...invoice, status: 'paid', overdueCents: 0, pendingReports: 0 }])).toEqual([]);
    expect(contractAttention([{ ...contract, practice: true }])).toEqual([]);
  });
  it('distinguishes client signing, countersigning and expired agreements', () => {
    expect(contractAttention([contract])[0].action).toBe('Review contract');
    expect(contractAttention([{ ...contract, status: 'partially_signed', needs_countersignature: true }])[0].action).toBe('Countersign');
    expect(contractAttention([{ ...contract, status: 'expired' }])[0].detail).toContain('expired');
    for (const status of ['draft', 'signed', 'void', 'superseded', 'declined'] as const) expect(contractAttention([{ ...contract, status }])).toEqual([]);
  });
  it('includes only published real galleries expiring within seven days', () => {
    const now = new Date('2026-12-10T20:00:00Z');
    const gallery = { id:'g', title:'Session', client_name:'Alex', status:'published', is_practice:false, expires_at:'2026-12-17T20:00:00Z' };
    expect(galleryAttention([gallery], now)).toHaveLength(1);
    for (const change of [{ expires_at:'2026-12-10T20:00:00Z' }, { expires_at:'2026-12-18T20:00:00Z' }, { status:'archived' }, { is_practice:true }, { expires_at:null }]) expect(galleryAttention([{ ...gallery, ...change }], now)).toEqual([]);
  });
});
