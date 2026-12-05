// ─────────────────────────────────────────────────────────────────────────────
// /api/admin/inquiry-follow-ups   (admin-only, service-role)
//
//   GET              → { settings, gmail, rows }   the review queue
//   GET ?summary=1   → FollowUpSummary             counts + one status per
//                      inquiry, for the CRM navigation. Database only.
//   GET ?preview=1   → { summary }                 dry run: what WOULD happen.
//                      Writes nothing and makes no model call.
//   PATCH { action: "enable" | "disable" }
//   PATCH { action: "dismiss" | "snooze" | "approve", id, days? }
//   PATCH { action: "draft_lead", inquiryId }      one older lead, by hand
//
// Nothing here sends mail. "draft_lead" runs the same worker path for one
// inquiry, which still waits out the 48 hours and re-checks Gmail first.
// ─────────────────────────────────────────────────────────────────────────────
import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/requireAdmin";
import { getValidTokens } from "@/lib/gmailTokens";
import { createSupabaseAdminClient } from "@/lib/supabaseAdmin";
import { runFollowUps } from "@/lib/inquiryFollowUp/run";
import { createRunDeps, GmailNotConnected } from "@/lib/inquiryFollowUp/service";
import { createFollowUpStore } from "@/lib/inquiryFollowUp/store";
import { canCreateDrafts, gmailThreadUrl } from "@/lib/inquiryFollowUp/gmailClient";
import { applyRowAction, ROW_ACTIONS, setFollowUpsEnabled, type RowAction } from "@/lib/inquiryFollowUp/adminActions";
import { summarizeFollowUps } from "@/lib/inquiryFollowUp/summary";
import { INQUIRIES_TABLE, type FollowUpRow } from "@/lib/inquiryFollowUp/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300;

type Body = { action?: unknown; id?: unknown; days?: unknown; inquiryId?: unknown };

async function gmailState() {
  const tokens = await getValidTokens();
  if (!tokens) return { connected: false, canDraft: false, email: null as string | null };
  return { connected: true, canDraft: await canCreateDrafts(tokens.access_token), email: tokens.email };
}

async function queueRows(rows: FollowUpRow[], accountEmail: string | null) {
  const ids = rows.map((row) => row.inquiry_id);
  const { data, error } = ids.length
    ? await createSupabaseAdminClient().from(INQUIRIES_TABLE).select("id, name, email, session_type").in("id", ids)
    : { data: [], error: null };
  if (error) throw error;
  const inquiries = new Map((data ?? []).map((inquiry) => [inquiry.id as number, inquiry]));
  return rows.map((row) => ({
    ...row,
    inquiry: inquiries.get(row.inquiry_id) ?? null,
    gmail_url: accountEmail ? gmailThreadUrl(accountEmail, row.first_reply_thread_id) : null,
  }));
}

function fail(error: unknown): NextResponse {
  if (error instanceof GmailNotConnected) {
    return NextResponse.json({ error: "Gmail is not connected. Connect it in the admin Inquiries tab." }, { status: 503 });
  }
  console.error("[admin/inquiry-follow-ups] failed:", error);
  return NextResponse.json({ error: error instanceof Error ? error.message : "Request failed" }, { status: 500 });
}

export async function GET(req: NextRequest) {
  const deny = requireAdmin(req);
  if (deny) return deny;
  try {
    if (req.nextUrl.searchParams.get("preview") === "1") {
      return NextResponse.json({ summary: await runFollowUps(await createRunDeps(), { mode: "preview" }) });
    }
    const store = createFollowUpStore(createSupabaseAdminClient());
    if (req.nextUrl.searchParams.get("summary") === "1") {
      const [settings, rows] = await Promise.all([store.getSettings(), store.listRows()]);
      return NextResponse.json(summarizeFollowUps(rows, settings));
    }
    const [settings, rows, gmail] = await Promise.all([store.getSettings(), store.listRows(), gmailState()]);
    return NextResponse.json({ settings, gmail, rows: await queueRows(rows, gmail.email) });
  } catch (error) {
    return fail(error);
  }
}

async function handleRowAction(body: Body, action: RowAction): Promise<NextResponse> {
  if (typeof body.id !== "string") return NextResponse.json({ error: "id is required." }, { status: 400 });
  const store = createFollowUpStore(createSupabaseAdminClient());
  const row = (await store.listRows()).find((candidate) => candidate.id === body.id);
  if (!row) return NextResponse.json({ error: "Follow-up not found." }, { status: 404 });
  const days = typeof body.days === "number" ? body.days : undefined;
  const result = await applyRowAction(store, row, action, Date.now(), days);
  return result.ok ? NextResponse.json({ ok: true }) : NextResponse.json({ error: result.error }, { status: 409 });
}

export async function PATCH(req: NextRequest) {
  const deny = requireAdmin(req);
  if (deny) return deny;
  let body: Body;
  try { body = (await req.json()) as Body; }
  catch { return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 }); }

  try {
    const { action } = body;
    if (action === "enable" || action === "disable") {
      const store = createFollowUpStore(createSupabaseAdminClient());
      const canDraft = action === "enable" ? (await gmailState()).canDraft : true;
      const result = await setFollowUpsEnabled(store, action === "enable", Date.now(), canDraft);
      return result.ok ? NextResponse.json({ ok: true }) : NextResponse.json({ error: result.error }, { status: 409 });
    }
    if (action === "draft_lead") {
      const inquiryId = Number(body.inquiryId);
      if (!Number.isInteger(inquiryId) || inquiryId <= 0) {
        return NextResponse.json({ error: "inquiryId is required." }, { status: 400 });
      }
      const summary = await runFollowUps(await createRunDeps(), { mode: "live", approveInquiryId: inquiryId });
      return NextResponse.json({ ok: true, summary });
    }
    if (typeof action === "string" && (ROW_ACTIONS as readonly string[]).includes(action)) {
      return await handleRowAction(body, action as RowAction);
    }
    return NextResponse.json({ error: "Unknown action." }, { status: 400 });
  } catch (error) {
    return fail(error);
  }
}
