// GET /api/admin/invoices/bookings — recent bookings to start an invoice from.

import { NextRequest, NextResponse } from "next/server";
import { INQUIRIES_TABLE } from "@/lib/extension/bookingResolution";
import { INVOICES_TABLE } from "@/lib/invoices/constants";
import { throwInvoiceError } from "@/lib/invoices/errors";
import { adminInvoiceRoute } from "@/lib/invoices/http";

export const dynamic = "force-dynamic";

const RECENT_BOOKINGS = 300;

interface BookingRow { id: number; name: string | null; email: string | null; session_type: string | null; date_in_mind: string | null; created_at: string }

export function GET(req: NextRequest) {
  return adminInvoiceRoute(req, async ({ db }) => {
    const [bookings, invoiced] = await Promise.all([
      db.from(INQUIRIES_TABLE).select("id,name,email,session_type,date_in_mind,created_at").order("created_at", { ascending: false }).limit(RECENT_BOOKINGS),
      db.from(INVOICES_TABLE).select("inquiry_id,invoice_number").neq("status", "void").not("inquiry_id", "is", null),
    ]);
    const failed = bookings.error ?? invoiced.error;
    if (failed) throwInvoiceError("load bookings", failed);
    const numbers = new Map((invoiced.data ?? []).map((row) => [row.inquiry_id as number, row.invoice_number as number]));
    return NextResponse.json({
      bookings: ((bookings.data ?? []) as BookingRow[]).map((row) => ({
        id: row.id, name: row.name ?? "", email: row.email ?? "", sessionType: row.session_type ?? "", dateInMind: row.date_in_mind ?? "",
        createdAt: row.created_at, invoiceNumber: numbers.get(row.id) ?? null,
      })),
    });
  });
}
