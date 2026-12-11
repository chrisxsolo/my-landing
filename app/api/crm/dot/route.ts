import { NextRequest, NextResponse } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabaseServer";
import { todayInClientSessionTimeZone } from "@/lib/clientSessions";
import { InvoiceError } from "@/lib/invoices/errors";
import { rateLimit } from "@/lib/rateLimit";
import { validCrmCredential } from "@/lib/dotCrm/auth";
import { requestSchema } from "@/lib/dotCrm/schema";
import { bookingDetails, draftOptions, searchBookings } from "@/lib/dotCrm/read";
import { prepareCrmDrafts } from "@/lib/dotCrm/prepare";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export const maxDuration = 60;
const MAX_BODY_BYTES = 40_000;
const response = (data: unknown, status = 200) => NextResponse.json(data, { status, headers: { "Cache-Control": "no-store" } });
async function bodyJson(req: NextRequest): Promise<unknown> {
  const reader = req.body?.getReader();
  if (!reader) throw new InvoiceError("crm_invalid_request", 400, "A JSON request is required.");
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > MAX_BODY_BYTES) { await reader.cancel(); throw new InvoiceError("crm_request_large", 413, "Request is too large."); }
    chunks.push(value);
  }
  try { return JSON.parse(Buffer.concat(chunks).toString("utf8")); }
  catch { throw new InvoiceError("crm_invalid_request", 400, "A valid JSON request is required."); }
}
/** Dedicated machine credential; admin cookies deliberately confer no access here. */
export async function POST(req: NextRequest) {
  if (!validCrmCredential(req.headers)) return response({ error: "CRM connection is not authorized.", code: "crm_unauthorized" }, 401);
  if (!rateLimit("dot-crm", 60, 60_000).ok) return response({ error: "Too many requests. Retry in one minute." }, 429);
  try {
    const parsed = requestSchema.safeParse(await bodyJson(req));
    if (!parsed.success) return response({ error: "Check the required booking fields.", issues: parsed.error.issues.map(({ path, message }) => ({ path, message })) }, 400);
    const input = parsed.data;
    if (input.action === "status") return response({ connected: true, capabilities: ["search_bookings", "read_booking", "read_draft_options", "create_invoice_contract_drafts"], can_send: false, can_sign: false, can_delete: false });
    const db = createSupabaseServerClient();
    if (input.action === "search") return response(await searchBookings(db, input));
    if (input.action === "booking") return response(await bookingDetails(db, input.inquiry_id));
    if (input.action === "options") return response(await draftOptions(db));
    return response(await prepareCrmDrafts(db, input.request_id, input.booking, todayInClientSessionTimeZone()));
  } catch (error) {
    if (error instanceof InvoiceError) return response({ error: error.message, code: error.code }, error.status);
    console.error("[dot-crm] request failed", error instanceof Error ? error.name : "unknown");
    return response({ error: "The CRM operation could not be confirmed. Check the booking, then retry the same request ID.", code: "crm_failed" }, 500);
  }
}
