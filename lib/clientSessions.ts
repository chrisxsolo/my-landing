import { portalSchedule } from "@/lib/portalSchedule";
import type { PortalDocuments } from "@/lib/portalDocuments/types";

export const CLIENT_SESSION_TABLE = "client_sessions";
export const ADMIN_USERS_TABLE = "admin_users";
export const CLIENT_SESSION_TIME_ZONE = "America/Los_Angeles";

export const CLIENT_SESSION_STATUS_VALUES = [
  "inquiry_received",
  "booking_in_progress",
  "booked",
  "session_completed",
  "photos_backed_up",
  "culling",
  "editing",
  "final_review",
  "delivered",
] as const;

export type ClientSessionStatus = (typeof CLIENT_SESSION_STATUS_VALUES)[number];

export const CLIENT_SESSION_STATUS_LABELS: Record<ClientSessionStatus, string> = {
  inquiry_received: "Inquiry Received",
  booking_in_progress: "Booking In Progress",
  booked: "Booked",
  session_completed: "Session Completed",
  photos_backed_up: "Photos Backed Up",
  culling: "Culling",
  editing: "Editing",
  final_review: "Final Review",
  delivered: "Delivered",
};

export const CLIENT_SESSION_STATUS_SHORT_LABELS: Record<ClientSessionStatus, string> = {
  inquiry_received: "Inquiry",
  booking_in_progress: "Booking",
  booked: "Booked",
  session_completed: "Completed",
  photos_backed_up: "Backed Up",
  culling: "Culling",
  editing: "Editing",
  final_review: "Review",
  delivered: "Delivered",
};

export type ClientSessionProgressState = "completed" | "current" | "upcoming";

export type ClientSessionProgressStep = {
  value: ClientSessionStatus;
  label: string;
  state: ClientSessionProgressState;
};

export type ClientSessionRow = {
  id: string;
  client_user_id: string | null;
  client_email: string;
  client_name: string | null;
  session_type: string | null;
  session_date: string | null;
  session_day?: string | null;
  location: string | null;
  meeting_point: string | null;
  current_status: string;
  estimated_delivery_date: string | null;
  gallery_url: string | null;
  invoice_status: string | null;
  contract_status: string | null;
  backup_status: string | null;
  internal_notes: string | null;
  client_notes: string | null;
  created_at: string;
  updated_at: string;
  google_linked_at: string | null;
  /**
   * True on sessions created since the portal began filling itself in.
   * Optional: a database without the column reads as "not auto-filled".
   */
  portal_autofill?: boolean | null;
};

export type ClientSessionDTO = {
  id: string;
  clientEmail: string;
  clientName: string | null;
  sessionType: string | null;
  sessionDate: string | null;
  location: string | null;
  meetingPoint: string | null;
  currentStatus: ClientSessionStatus;
  estimatedDeliveryDate: string | null;
  galleryUrl: string | null;
  invoiceStatus: string | null;
  contractStatus: string | null;
  backupStatus: string | null;
  clientNotes: string | null;
  /** Live invoice, contract and gallery for an auto-filled session; absent otherwise. */
  documents?: PortalDocuments | null;
};

export type AdminClientSessionDTO = ClientSessionDTO & {
  clientUserId: string | null;
  internalNotes: string | null;
  createdAt: string;
  updatedAt: string;
  googleLinkedAt: string | null;
};

export type ClientSessionMatchInput = {
  clientEmail: string | null | undefined;
  sessionType?: string | null;
  sessionDate?: string | null;
};

const STATUS_SET = new Set<string>(CLIENT_SESSION_STATUS_VALUES);

export function isClientSessionStatus(value: unknown): value is ClientSessionStatus {
  return typeof value === "string" && STATUS_SET.has(value);
}

export function getClientSessionProgress(status: ClientSessionStatus): ClientSessionProgressStep[] {
  const currentIndex = CLIENT_SESSION_STATUS_VALUES.indexOf(status);

  return CLIENT_SESSION_STATUS_VALUES.map((value, index) => ({
    value,
    label: CLIENT_SESSION_STATUS_LABELS[value],
    state: index < currentIndex ? "completed" : index === currentIndex ? "current" : "upcoming",
  }));
}

export function normalizeClientSessionStatus(value: string): ClientSessionStatus {
  return isClientSessionStatus(value) ? value : "inquiry_received";
}

/**
 * Reconciles a stored portal status with the inquiry's payment state: a paid
 * client is at least "booked", and an unpaid client shown as "booked" drops
 * back to "booking_in_progress".
 */
export function resolveEffectiveSessionStatus(
  stored: ClientSessionStatus,
  paid: boolean,
): ClientSessionStatus {
  const statusIndex = CLIENT_SESSION_STATUS_VALUES.indexOf(stored);
  const bookedIndex = CLIENT_SESSION_STATUS_VALUES.indexOf("booked");
  if (paid && statusIndex < bookedIndex) return "booked";
  if (!paid && statusIndex === bookedIndex) return "booking_in_progress";
  return stored;
}

/**
 * Payment evidence for resolveEffectiveSessionStatus and the booking UI. A
 * timeline-stamped deposit counts as paid: payment_status only flips once the
 * staged payment is approved in the Payments tab, and a session booked over
 * email must not sit at "booking in progress" waiting on ledger review.
 */
export function inquiryCountsAsPaid(inquiry: {
  payment_status?: string | null;
  deposit_paid_at?: string | null;
}): boolean {
  return inquiry.payment_status === "paid" || !!inquiry.deposit_paid_at;
}

/**
 * The stage to show for an inquiry. A portal session's stored stage rules when
 * one exists. Without one, real booking activity on the inquiry — a reply, an
 * invoice or a contract sent — reads as "booking in progress" instead of
 * "inquiry received". Display only: no session is created, and nothing short
 * of payment evidence reads as booked.
 */
export function resolveInquiryPortalStatus(
  storedStatus: ClientSessionStatus | null | undefined,
  inquiry: {
    payment_status?: string | null;
    deposit_paid_at?: string | null;
    reply_sent_at?: string | null;
    invoice_sent_at?: string | null;
    contract_sent_at?: string | null;
  },
): ClientSessionStatus {
  const inProgress = !!(inquiry.reply_sent_at || inquiry.invoice_sent_at || inquiry.contract_sent_at);
  const base = storedStatus ?? (inProgress ? "booking_in_progress" : "inquiry_received");
  return resolveEffectiveSessionStatus(base, inquiryCountsAsPaid(inquiry));
}

export function normalizeClientSessionEmail(value: string | null | undefined) {
  if (typeof value !== "string") return null;
  const trimmed = value.trim().toLowerCase();
  return trimmed.length ? trimmed : null;
}

/**
 * Whether an admin edit should drop a session's portal login. Only a new
 * client email or an explicit unlink does: every other edit keeps it, or the
 * session would read as "not logged in" again after any change.
 */
export function shouldClearPortalLogin(input: {
  currentEmail: string;
  nextEmail: string | null | undefined;
  unlinkRequested: boolean;
}) {
  if (input.unlinkRequested) return true;
  const nextEmail = normalizeClientSessionEmail(input.nextEmail);
  return nextEmail !== null && nextEmail !== normalizeClientSessionEmail(input.currentEmail);
}

// ILIKE treats % and _ as wildcards, so an email like jo_n@yahoo.com would
// match join@yahoo.com and cross-link another client's session. Escape the
// pattern chars so email lookups match literally (case-insensitively).
export function escapeIlikePattern(value: string): string {
  return value.replace(/[\\%_]/g, (ch) => `\\${ch}`);
}

// Today's calendar date in the studio's timezone as YYYY-MM-DD. Server code
// must use this instead of new Date() getters — Vercel runs in UTC, where the
// local date rolls over at 5pm PT. (en-CA formats as YYYY-MM-DD.)
export function todayInClientSessionTimeZone(): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: CLIENT_SESSION_TIME_ZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
}

function normalizeClientSessionText(value: string | null | undefined) {
  if (typeof value !== "string") return null;
  const trimmed = value.trim().toLowerCase();
  return trimmed.length ? trimmed : null;
}

export function normalizeClientSessionDate(value: string | null | undefined) {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  if (!trimmed) return null;

  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) return trimmed;

  const date = new Date(trimmed);
  if (Number.isNaN(date.getTime())) return null;
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: CLIENT_SESSION_TIME_ZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(date);
  const values = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  return `${values.year}-${values.month}-${values.day}`;
}

export function formatClientSessionDateTime(value: string | null) {
  if (!value) return "—";
  const dateOnly = /^\d{4}-\d{2}-\d{2}$/.test(value);
  const date = new Date(dateOnly ? `${value}T12:00:00Z` : value);
  if (Number.isNaN(date.getTime())) return "—";

  return new Intl.DateTimeFormat("en-US", {
    timeZone: CLIENT_SESSION_TIME_ZONE,
    month: "short",
    day: "numeric",
    year: "numeric",
    ...(dateOnly ? {} : { hour: "numeric", minute: "2-digit" }),
  }).format(date);
}

export function formatSessionTime12h(time: string | null | undefined): string | null {
  if (!time) return null;
  const [h, m] = time.split(":").map(Number);
  if (!Number.isInteger(h) || !Number.isInteger(m)) return null;
  const ampm = h >= 12 ? "PM" : "AM";
  const h12 = h % 12 || 12;
  return `${h12}:${String(m).padStart(2, "0")} ${ampm}`;
}

/** Note text for a booked day on the availability calendar, e.g. "Booked — Claudia Lee · 4:00 PM". */
export function buildBookedAvailabilityNote(
  name: string | null | undefined,
  time?: string | null,
): string {
  const base = `Booked — ${name?.trim() || "client"}`;
  const formatted = formatSessionTime12h(time ?? null);
  return formatted ? `${base} · ${formatted}` : base;
}

export function buildClientSessionMatchKey(input: ClientSessionMatchInput) {
  return {
    email: normalizeClientSessionEmail(input.clientEmail),
    sessionType: normalizeClientSessionText(input.sessionType),
    sessionDate: normalizeClientSessionDate(input.sessionDate),
  };
}

type MatchableClientSession = {
  id: string;
  client_email?: string | null;
  clientEmail?: string | null;
  session_type?: string | null;
  sessionType?: string | null;
  session_date?: string | null;
  session_day?: string | null;
  sessionDate?: string | null;
};

function getMatchableEmail(row: MatchableClientSession) {
  return row.client_email ?? row.clientEmail ?? null;
}

function getMatchableSessionType(row: MatchableClientSession) {
  return row.session_type ?? row.sessionType ?? null;
}

function getMatchableSessionDate(row: MatchableClientSession) {
  return portalSchedule(row) ?? row.sessionDate ?? null;
}

export function getClientSessionEmailMatches<T extends MatchableClientSession>(
  rows: T[],
  clientEmail: string | null | undefined,
) {
  const normalizedEmail = normalizeClientSessionEmail(clientEmail);
  if (!normalizedEmail) return [];
  return rows.filter((row) => normalizeClientSessionEmail(getMatchableEmail(row)) === normalizedEmail);
}

export function matchingClientSessions<T extends MatchableClientSession>(
  rows: T[],
  input: ClientSessionMatchInput,
) {
  const target = buildClientSessionMatchKey(input);
  if (!target.email) return [];

  const emailMatches = getClientSessionEmailMatches(rows, target.email);
  if (emailMatches.length <= 1) return emailMatches;

  return emailMatches.filter((row) => {
    const candidate = buildClientSessionMatchKey({
      clientEmail: getMatchableEmail(row),
      sessionType: getMatchableSessionType(row),
      sessionDate: getMatchableSessionDate(row),
    });

    return (
      candidate.sessionDate !== null &&
      candidate.sessionDate === target.sessionDate &&
      candidate.sessionType !== null &&
      candidate.sessionType === target.sessionType
    );
  });
}

export function findMatchingClientSession<T extends MatchableClientSession>(
  rows: T[],
  input: ClientSessionMatchInput,
) {
  const matches = matchingClientSessions(rows, input);
  return matches.length === 1 ? matches[0] : null;
}

export function toClientSessionDTO(row: ClientSessionRow, documents?: PortalDocuments | null): ClientSessionDTO {
  return {
    ...(documents ? { documents } : {}),
    id: row.id,
    clientEmail: row.client_email,
    clientName: row.client_name,
    sessionType: row.session_type,
    sessionDate: portalSchedule(row),
    location: row.location,
    meetingPoint: row.meeting_point,
    currentStatus: normalizeClientSessionStatus(row.current_status),
    estimatedDeliveryDate: row.estimated_delivery_date,
    galleryUrl: row.gallery_url,
    invoiceStatus: row.invoice_status,
    contractStatus: row.contract_status,
    backupStatus: row.backup_status,
    clientNotes: row.client_notes,
  };
}

export function toAdminClientSessionDTO(row: ClientSessionRow, documents?: PortalDocuments | null): AdminClientSessionDTO {
  return {
    ...toClientSessionDTO(row, documents),
    clientUserId: row.client_user_id,
    internalNotes: row.internal_notes,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    googleLinkedAt: row.google_linked_at,
  };
}
