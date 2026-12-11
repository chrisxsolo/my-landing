import { NextRequest, NextResponse } from 'next/server';
import { adminInvoiceRoute } from '@/lib/invoices/http';
import { loadAttention } from '@/lib/attention/load';
export const dynamic = 'force-dynamic';
export const maxDuration = 60;
export function GET(req: NextRequest) {
  return adminInvoiceRoute(req, async ({ db, today }) => NextResponse.json(await loadAttention(db, today), { headers: { 'Cache-Control': 'private, no-store' } }));
}
