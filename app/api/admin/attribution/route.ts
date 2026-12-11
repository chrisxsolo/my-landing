// Admin-only full-funnel attribution. Loads inquiries, payments, visitor
// sessions, and the funnel event stream, then returns the computed report.
// All joins/aggregation happen server-side (content_events can grow large).
import { type NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/requireAdmin";
import { createSupabaseServerClient } from "@/lib/supabaseServer";
import { journalAttribution } from "@/lib/attribution/journal";
import { fetchAllPages } from "@/lib/supabasePaging";
import { buildAttributionReport } from "@/lib/attribution/build";
import type {
  FunnelEventLite, InquiryLite, PaymentLite, VisitorSessionRow,
} from "@/lib/attribution/types";

export const dynamic = "force-dynamic";

const INQUIRY_SELECT =
  "id,created_at,anonymous_session_id,session_type,school,location,message,email,payment_status";
const PAYMENT_SELECT = "id,inquiry_id,amount_cents,status,payment_type,paid_at";
const SESSION_SELECT =
  "anonymous_session_id,landing_page,first_referrer,latest_referrer," +
  "utm_source,utm_medium,utm_campaign,utm_content,first_seen_at";
const EVENT_SELECT = "anonymous_session_id,event_type,viewed_at";
const FUNNEL_EVENT_TYPES = ["page_view", "estimator_complete", "inquiry_submit"];

export async function GET(req: NextRequest) {
  const deny = requireAdmin(req);
  if (deny) return deny;

  try {
    const supabase = createSupabaseServerClient();
    const [inquiries, payments, sessions, events] = await Promise.all([
      fetchAllPages<InquiryLite>((from, to) => supabase.from("inquiries").select(INQUIRY_SELECT)
        .order("id").range(from, to), "inquiries"),
      fetchAllPages<PaymentLite>((from, to) => supabase.from("payments").select(PAYMENT_SELECT)
        .eq("status", "active").order("id").range(from, to), "payments"),
      fetchAllPages<VisitorSessionRow>((from, to) => supabase.from("visitor_sessions").select(SESSION_SELECT)
        .order("anonymous_session_id").range(from, to), "visitor sessions"),
      fetchAllPages<FunnelEventLite>((from, to) => supabase.from("content_events").select(EVENT_SELECT)
        .in("event_type", FUNNEL_EVENT_TYPES).not("anonymous_session_id", "is", null)
        .order("id").range(from, to), "funnel events"),
    ]);
    const data = { inquiries, payments, sessions };
    const report = buildAttributionReport({ ...data, events });
    const search = req.nextUrl.searchParams.get("search") === "1" ? await journalAttribution(data) : undefined;
    return NextResponse.json({ report, search }, { headers: { "Cache-Control": "private, no-store" } });
  } catch {
    console.error("[admin/attribution] GET failed");
    return NextResponse.json({ error: "Failed to load attribution." }, { status: 500 });
  }
}
