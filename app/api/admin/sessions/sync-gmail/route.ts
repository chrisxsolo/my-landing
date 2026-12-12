import { NextRequest, NextResponse } from "next/server";
import Anthropic from "@anthropic-ai/sdk";
import { getValidTokens } from "@/lib/gmailTokens";
import { requireAdmin } from "@/lib/requireAdmin";
import { createSupabaseAdminClient } from "@/lib/supabaseAdmin";
import { CLIENT_SESSION_TABLE, type ClientSessionRow, toAdminClientSessionDTO } from "@/lib/clientSessions";
import { excludePaymentReportNotices } from "@/lib/paymentReportNotice";
import { toThreadEntries, type GmailFullMessage, type ThreadEntry } from "@/lib/emailTimelineScan";
import { AGREED_SCHEDULE, readSchedule, renderEmails, scheduleMessages, SCHEDULE_FIELDS } from "@/lib/emailSchedule";
import { cleanMeetingPoint } from "@/lib/emailThreadDetails";
import { addCalendarDays } from "@/lib/invoices/deadlinePresets";

export const dynamic = "force-dynamic";

const THREADS = "https://gmail.googleapis.com/gmail/v1/users/me/threads";
const MAX_THREADS = 5;
const MAX_MESSAGES = 30;

async function fetchEmails(email: string, token: string) {
  const headers = { Authorization: `Bearer ${token}` };
  const query = excludePaymentReportNotices(`from:${email} OR to:${email}`);
  const search = await fetch(`${THREADS}?q=${encodeURIComponent(query)}&maxResults=${MAX_THREADS}`, { headers });
  if (!search.ok) throw new Error("Gmail search failed");
  const data = await search.json() as { threads?: { id: string }[] };
  const threads = await Promise.all((data.threads ?? []).slice(0, MAX_THREADS).map(async ({ id }) => {
    const response = await fetch(`${THREADS}/${id}?format=full`, { headers });
    if (!response.ok) throw new Error("Gmail thread unavailable");
    const thread = await response.json() as { messages?: GmailFullMessage[] };
    return thread.messages ?? [];
  }));
  return toThreadEntries(threads.flat(), email).slice(-MAX_MESSAGES).map((entry, i) => ({ ...entry, index: i + 1 }));
}

async function extractDetails(session: ClientSessionRow, entries: ThreadEntry[]) {
  const messages = scheduleMessages(entries);
  const res = await new Anthropic().messages.create({
    model: "claude-haiku-4-5", max_tokens: 400, temperature: 0,
    system: `Extract the current photography booking for this client. Ignore other bookings. ${AGREED_SCHEDULE}
Location is the shoot venue or campus. Meeting point is the specific spot to meet. Use null for absent details.
Return only JSON {${SCHEDULE_FIELDS},"location":<place or null>,"meetingPoint":<spot or null>}.`,
    messages: [{ role: "user", content: `Client: ${session.client_name ?? "unknown"}, shoot type: ${session.session_type ?? "unknown"}
Email thread:
${renderEmails(entries, messages)}` }],
  });
  const raw = res.content[0]?.type === "text" ? res.content[0].text : "";
  const fields = JSON.parse(raw.replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "")) as Record<string, unknown>;
  const schedule = readSchedule(fields, messages);
  return {
    sessionDate: schedule.date, sessionTime: schedule.time, instant: schedule.instant,
    location: cleanMeetingPoint(fields.location), meetingPoint: cleanMeetingPoint(fields.meetingPoint),
  };
}

function sessionUpdates(session: ClientSessionRow, extracted: Awaited<ReturnType<typeof extractDetails>>) {
  const updates: Record<string, string> = {};
  const filled: string[] = [];
  if (extracted.sessionDate && !session.session_date) {
    updates.session_date = extracted.instant ?? extracted.sessionDate;
    filled.push(extracted.instant ? "date & time" : "date");
    if (!session.estimated_delivery_date) {
      updates.estimated_delivery_date = addCalendarDays(extracted.sessionDate, 14);
      filled.push("delivery date (14 days after shoot)");
    }
  }
  if (extracted.location && !session.location) {
    updates.location = extracted.location;
    filled.push("location");
  }
  if (extracted.meetingPoint && !session.meeting_point) {
    updates.meeting_point = extracted.meetingPoint;
    filled.push("meeting point");
  }
  return { updates, filled };
}

export async function POST(req: NextRequest) {
  const deny = requireAdmin(req);
  if (deny) return deny;

  const body = await req.json().catch(() => null);
  const id = body?.session_id;
  if (typeof id !== "string" || !id.trim()) return NextResponse.json({ error: "session_id required" }, { status: 400 });

  const db = createSupabaseAdminClient();
  const { data: session, error } = await db.from(CLIENT_SESSION_TABLE).select("*").eq("id", id).single<ClientSessionRow>();
  if (error || !session) return NextResponse.json({ error: "Session not found" }, { status: 404 });

  const tokens = await getValidTokens();
  if (!tokens) return NextResponse.json({ error: "Gmail not connected. Connect Gmail in Studio Dashboard first." }, { status: 400 });

  let extracted;
  try {
    const entries = await fetchEmails(session.client_email, tokens.access_token);
    if (!entries.length) return NextResponse.json({ error: "No readable Gmail emails found for this client." }, { status: 400 });
    extracted = await extractDetails(session, entries);
  } catch {
    console.error("[sync-gmail] Gmail lookup or extraction failed");
    return NextResponse.json({ error: "Could not read the complete conversation. Try syncing again." }, { status: 502 });
  }
  const { updates, filled } = sessionUpdates(session, extracted);
  if (!filled.length) {
    return NextResponse.json({ session: toAdminClientSessionDTO(session), extracted, message: "No new confirmed details to fill from Gmail." });
  }
  const { data: updated, error: updateErr } = await db.from(CLIENT_SESSION_TABLE)
    .update(updates).eq("id", id).select("*").single<ClientSessionRow>();
  if (updateErr || !updated) {
    console.error("[sync-gmail] session update failed");
    return NextResponse.json({ error: "Failed to save synced details" }, { status: 500 });
  }
  return NextResponse.json({ session: toAdminClientSessionDTO(updated), extracted, message: `Synced from Gmail: ${filled.join(", ")} updated.` });
}
