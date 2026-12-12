import { portalScheduleFields } from "@/lib/portalSchedule";
import { localToInstant } from "./invoiceDraft/localTime";
import { parseSessionTime } from "./invoiceDraft/sessionTime";
import { CLIENT_SESSION_TIME_ZONE, normalizeClientSessionDate } from "@/lib/clientSessions";

export const INQUIRIES_TABLE = "inquiries";

export type InquirySeedRow = {
  id: number;
  name: string | null;
  email: string | null;
  session_type: string | null;
  session_date: string | null;
  date_in_mind: string | null;
  location: string | null;
  school: string | null;
  preferred_time?: string | null;
  booking_confirmed?: boolean | null;
  created_at: string | null;
};

export type ClientSessionInsertSeed = {
  client_user_id: string;
  client_email: string;
  client_name: string | null;
  session_type: string | null;
  session_date: string | null;
  location: string | null;
  current_status: "inquiry_received" | "booked";
  google_linked_at: string;
};

function cleanText(value: string | null | undefined) {
  const text = value?.trim();
  return text ? text : null;
}

export function normalizeClientEmail(value: string | null | undefined) {
  const text = cleanText(value)?.toLowerCase();
  return text && text.includes("@") ? text : null;
}

function timestamp(value: string | null) {
  if (!value) return 0;
  const time = new Date(value).getTime();
  return Number.isNaN(time) ? 0 : time;
}

export function pickNewestInquiry(rows: InquirySeedRow[]) {
  if (rows.length === 0) return null;

  return [...rows].sort((a, b) => timestamp(b.created_at) - timestamp(a.created_at))[0] ?? null;
}

export function buildClientSessionDateTime(
  sessionDate: string | null | undefined,
  dateInMind: string | null | undefined,
  preferredTime: string | null | undefined,
) {
  const date = normalizeClientSessionDate(sessionDate) ?? normalizeClientSessionDate(dateInMind);
  if (!date) return null;

  const text = preferredTime?.trim() ?? "";
  const stored = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(text);
  const time = parseSessionTime(text);
  const minutes = stored ? Number(stored[1]) * 60 + Number(stored[2]) : time.kind === "clock" ? time.startMinutes : null;
  if (minutes === null) return date;
  const start = localToInstant(date, minutes, CLIENT_SESSION_TIME_ZONE);
  return start.status === "ok" ? start.instant.toISOString() : date;
}

export function buildClientSessionSyncFields(inquiry: InquirySeedRow) {
  return {
    client_name: cleanText(inquiry.name),
    session_type: cleanText(inquiry.session_type),
    ...portalScheduleFields(buildClientSessionDateTime(
      inquiry.session_date,
      inquiry.date_in_mind,
      inquiry.preferred_time,
    )),
    location: cleanText(inquiry.location) ?? cleanText(inquiry.school),
  };
}

export function buildClientSessionInsertSeed(userId: string, inquiry: InquirySeedRow): ClientSessionInsertSeed | null {
  const email = normalizeClientEmail(inquiry.email);
  if (!email) return null;
  const details = buildClientSessionSyncFields(inquiry);

  return {
    client_user_id: userId,
    client_email: email,
    ...details,
    current_status: inquiry.booking_confirmed ? "booked" : "inquiry_received",
    google_linked_at: new Date().toISOString(),
  };
}
