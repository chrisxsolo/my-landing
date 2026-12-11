import type { SupabaseClient } from '@supabase/supabase-js';
import { expect, it, vi } from 'vitest';
import { attentionReportCounts } from '@/lib/attention/paymentReports';
it('includes payment reports beyond the database response cap', async () => {
  const query = { select: vi.fn(), eq: vi.fn(), order: vi.fn(), range: vi.fn() };
  [query.select, query.eq, query.order].forEach(fn => fn.mockReturnValue(query));
  query.range.mockResolvedValueOnce({ data: Array.from({ length: 500 }, () => ({ invoice_id:'first' })) })
    .mockResolvedValueOnce({ data: Array.from({ length: 500 }, () => ({ invoice_id:'second' })) })
    .mockResolvedValueOnce({ data: [{ invoice_id:'last' }] });
  const counts = await attentionReportCounts({ from: () => query } as unknown as SupabaseClient);
  expect(counts.get('last')).toBe(1);
  expect(counts.get('first')).toBe(500);
  expect(query.range).toHaveBeenLastCalledWith(1000,1499);
});
