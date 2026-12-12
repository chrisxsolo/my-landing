import { PT } from "@/lib/pacific";
import { NextRequest, NextResponse } from "next/server";
import { budgetedAnthropic } from "@/lib/ai/budgetedAnthropic";
import { getValidTokens } from "@/lib/gmailTokens";
import { createSupabaseServerClient } from "@/lib/supabaseServer";
import { requireAdmin } from "@/lib/requireAdmin";
import { fetchClientThread, type ThreadEntry } from "@/lib/emailTimelineScan";
import { declined, DATE_EVIDENCE, emailDay, readSchedule, renderEmails, scheduleMessages } from "@/lib/emailSchedule";
import { businessDate } from "@/lib/extension/sessionDates";

export const dynamic = "force-dynamic";

const MAX_EMAILS = 15;

function suggestion(date: string, source: "email" | "inquiry", confidence: unknown) {
  const readable = new Intl.DateTimeFormat("en-US", {
    timeZone: PT, weekday: "long", year: "numeric", month: "long", day: "numeric",
  }).format(new Date(date + "T12:00:00Z"));
  return NextResponse.json({ date, readable, source, confidence: confidence === "high" || confidence === "medium" ? confidence : "low" });
}

async function fromThread(entries: ThreadEntry[], inquiry: { name: string; date_in_mind: string | null; message: string | null }) {
  const messages = scheduleMessages(entries);
  if (declined(messages)) return NextResponse.json({ date: null, reason: "The client declined or canceled." });
  const response = await budgetedAnthropic().messages.create({
    model: "claude-haiku-4-5", max_tokens: 200, temperature: 0,
    system: `Identify the photography session date for review. ${DATE_EVIDENCE}
Prefer the final agreed date (high confidence). If none is agreed, a single current proposal is medium confidence. If unresolved or absent, use null. Ignore other bookings.
Return only JSON {"date_text":<quote or null>,"date_message":<number or null>,"confidence":"high|medium|low"}.`,
    messages: [{ role: "user", content: `Client: ${inquiry.name}
Original request: ${inquiry.date_in_mind ?? ""} ${inquiry.message ?? ""}
Email thread:
${renderEmails(entries, messages)}` }],
  });
  const raw = response.content[0]?.type === "text" ? response.content[0].text : "{}";
  const result = JSON.parse(raw.replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "")) as Record<string, unknown>;
  const { date } = readSchedule(result, messages);
  return date ? suggestion(date, "email", result.confidence) : null;
}

export async function POST(req: NextRequest) {
  const deny = requireAdmin(req);
  if (deny) return deny;
  const body = await req.json().catch(() => null);
  const id = body?.inquiry_id;
  if (!id || !["string", "number"].includes(typeof id)) {
    return NextResponse.json({ date: null, reason: "inquiry_id required" }, { status: 400 });
  }

  const { data: inquiry } = await createSupabaseServerClient().from("inquiries")
    .select("name, email, date_in_mind, message, created_at").eq("id", id).single();
  if (!inquiry) return NextResponse.json({ date: null, reason: "Inquiry not found" }, { status: 404 });

  let count = 0;
  try {
    const tokens = await getValidTokens();
    if (tokens && inquiry.email) {
      const entries = await fetchClientThread(`Bearer ${tokens.access_token}`, inquiry.email, MAX_EMAILS);
      count = entries.length;
      const match = count && await fromThread(entries, inquiry);
      if (match) return match;
    }
  } catch {
    console.error("[detect-session-date] email lookup or extraction failed");
  }

  // A form's relative date is anchored to submission, even on a later scan.
  if (inquiry.date_in_mind && inquiry.created_at && Number.isFinite(Date.parse(inquiry.created_at))) {
    const date = emailDay(inquiry.date_in_mind, businessDate(new Date(inquiry.created_at)));
    if (date) return suggestion(date, "inquiry", "medium");
  }
  return NextResponse.json({
    date: null, readable: null, confidence: "low",
    reason: count ? `Scanned ${count} emails but no clear session date found — try the manual date picker`
      : "No readable emails found — use the manual date picker",
  });
}
