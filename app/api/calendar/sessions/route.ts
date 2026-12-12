import { NextRequest, NextResponse } from "next/server";
import { createSupabaseAdminClient } from "@/lib/supabaseAdmin";
import { portalSchedule } from "@/lib/portalSchedule";
import { CLIENT_SESSION_TABLE, normalizeClientSessionDate, type ClientSessionRow } from "@/lib/clientSessions";

export const dynamic = "force-dynamic";

function icsDate(dateStr: string): string {
  return dateStr.slice(0, 10).replace(/-/g, "");
}

function icsEscape(str: string): string {
  return str.replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\n/g, "\\n");
}

// RFC 5545 §3.1: fold lines longer than 75 octets with CRLF + single space
function icsFold(prop: string): string {
  const enc = new TextEncoder();
  const dec = new TextDecoder();
  const bytes = enc.encode(prop);
  if (bytes.length <= 75) return prop;
  const chunks: string[] = [];
  let offset = 0;
  while (offset < bytes.length) {
    const limit = chunks.length === 0 ? 75 : 74;
    let end = Math.min(offset + limit, bytes.length);
    while (end < bytes.length && (bytes[end]! & 0xc0) === 0x80) end--;
    chunks.push(dec.decode(bytes.slice(offset, end)));
    offset = end;
  }
  return chunks.join("\r\n ");
}

function stamp(): string {
  return new Date().toISOString().replace(/[-:]/g, "").split(".")[0] + "Z";
}

function nextDayStr(dateStr: string): string {
  const d = new Date(dateStr.slice(0, 10) + "T12:00:00Z");
  d.setUTCDate(d.getUTCDate() + 1);
  return d.toISOString().slice(0, 10).replace(/-/g, "");
}

type CalEvent = {
  uid: string;
  summary: string;
  dateStr: string;
  location: string | null;
  meetingPoint: string | null;
  preferredTime: string | null;
  email: string | null;
  phone: string | null;
};

function buildDescription(ev: CalEvent): string | null {
  const parts: string[] = [];
  if (ev.email) parts.push(`Email: ${ev.email}`);
  if (ev.phone) parts.push(`Phone: ${ev.phone}`);
  if (ev.preferredTime) parts.push(`Time: ${ev.preferredTime}`);
  if (ev.location) parts.push(`Location: ${ev.location}`);
  if (ev.meetingPoint) parts.push(`Meeting point: ${ev.meetingPoint}`);
  if (!parts.length) return null;
  // icsEscape each part, then join with iCal's \n sequence for line breaks
  return parts.map(p => icsEscape(p)).join("\\n");
}

export async function GET(req: NextRequest) {
  const secret = process.env.ICS_SECRET;
  const token = req.nextUrl.searchParams.get("token");

  if (!secret || token !== secret) {
    return new NextResponse("Unauthorized", { status: 401 });
  }

  let supabase;
  try {
    supabase = createSupabaseAdminClient();
  } catch (e) {
    return new NextResponse(`Supabase init failed: ${e}`, { status: 500 });
  }

  // Pull from both tables in parallel
  const [portalRes, inquiryRes] = await Promise.all([
    supabase
      .from(CLIENT_SESSION_TABLE)
      .select("id, client_name, client_email, session_type, session_date, session_day, location, meeting_point")
      .not("session_date", "is", null)
      .order("session_date", { ascending: true }),
    supabase
      .from("inquiries")
      .select("id, name, email, phone, session_type, session_date, location, preferred_time")
      .eq("booking_confirmed", true)
      .not("session_date", "is", null)
      .order("session_date", { ascending: true }),
  ]);

  if (portalRes.error) {
    return new NextResponse(`Failed to load sessions: ${portalRes.error.message}`, { status: 500 });
  }
  if (inquiryRes.error) {
    return new NextResponse(`Failed to load inquiries: ${inquiryRes.error.message}`, { status: 500 });
  }

  const events: CalEvent[] = [];

  // Portal sessions (client_sessions table)
  const portalRows = (portalRes.data ?? []) as Pick<ClientSessionRow, "id" | "client_name" | "client_email" | "session_type" | "session_date" | "session_day" | "location" | "meeting_point">[];
  for (const row of portalRows) {
    const summary = [row.session_type, row.client_name].filter(Boolean).join(" — ");
    events.push({
      uid: `soloxsnaps-session-${row.id}@soloxsnaps.com`,
      summary: summary || "Photography Session",
      // Unreviewed legacy calendar entries keep the day already published.
      dateStr: row.session_day ? normalizeClientSessionDate(portalSchedule(row))! : row.session_date!.slice(0, 10),
      location: row.location ?? null,
      meetingPoint: row.meeting_point ?? null,
      preferredTime: null,
      email: row.client_email ?? null,
      phone: null,
    });
  }

  // Inquiry-based sessions — only add if not already covered by a portal session
  // (portal sessions are the source of truth when both exist for same client/date).
  // Key on client + date: two different clients booked on the same day must
  // BOTH appear, so date alone can never suppress an event.
  const portalKeys = new Set(
    events.map(r => `${(r.email ?? "").toLowerCase()}|${r.dateStr}`),
  );
  const inquiryRows = inquiryRes.data ?? [];
  for (const row of inquiryRows) {
    const dateKey = `${(row.email ?? "").toLowerCase()}|${row.session_date.slice(0, 10)}`;
    if (portalKeys.has(dateKey)) continue;
    const summary = [row.session_type, row.name].filter(Boolean).join(" — ");
    events.push({
      uid: `soloxsnaps-inquiry-${row.id}@soloxsnaps.com`,
      summary: summary || "Photography Session",
      dateStr: row.session_date,
      location: row.location ?? null,
      meetingPoint: null,
      preferredTime: row.preferred_time ?? null,
      email: row.email ?? null,
      phone: row.phone ?? null,
    });
  }

  // Sort merged list by date
  events.sort((a, b) => a.dateStr.localeCompare(b.dateStr));

  const now = stamp();
  const icsEvents = events.map(ev => {
    const dateVal = icsDate(ev.dateStr);
    const nextDay = nextDayStr(ev.dateStr);
    const summaryWithTime = ev.preferredTime ? `${ev.summary} @ ${ev.preferredTime}` : ev.summary;
    const description = buildDescription(ev);

    return [
      "BEGIN:VEVENT",
      `UID:${ev.uid}`,
      `DTSTAMP:${now}`,
      `DTSTART;VALUE=DATE:${dateVal}`,
      `DTEND;VALUE=DATE:${nextDay}`,
      icsFold(`SUMMARY:${icsEscape(summaryWithTime)}`),
      ev.location ? icsFold(`LOCATION:${icsEscape(ev.location)}`) : null,
      description ? icsFold(`DESCRIPTION:${description}`) : null,
      "END:VEVENT",
    ].filter(Boolean).join("\r\n");
  });

  const ics = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Solox Snaps//Sessions//EN",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    "X-WR-CALNAME:Solox Snaps Sessions",
    "X-WR-TIMEZONE:America/Los_Angeles",
    // 15 minutes — the minimum Apple Calendar will poll
    "REFRESH-INTERVAL;VALUE=DURATION:PT15M",
    "X-PUBLISHED-TTL:PT15M",
    ...icsEvents,
    "END:VCALENDAR",
  ].join("\r\n");

  return new NextResponse(ics, {
    status: 200,
    headers: {
      "Content-Type": "text/calendar; charset=utf-8",
      // No caching so every fetch gets the latest data
      "Cache-Control": "no-store, no-cache, must-revalidate",
    },
  });
}
