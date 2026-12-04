// ─────────────────────────────────────────────────────────────────────────────
// Draft-only 48-hour follow-ups: shared names and shapes.
//
// The whole feature writes Gmail DRAFTS. Nothing in lib/inquiryFollowUp sends
// mail, and gmailClient.ts refuses any request that is not on its allowlist.
// ─────────────────────────────────────────────────────────────────────────────

export const FOLLOW_UPS_TABLE = "inquiry_follow_ups";
export const FOLLOW_UP_SETTINGS_TABLE = "inquiry_follow_up_settings";
export const INQUIRIES_TABLE = "inquiries";

/** The clock: 48 hours from the first verified reply. */
export const FOLLOW_UP_DELAY_MS = 48 * 60 * 60 * 1000;
/** Outbound up to this long before the inquiry row counts as after it. */
export const CREATION_SKEW_MS = 60_000;
/** Inquiries older than this are never looked at for a first reply. */
export const CANDIDATE_WINDOW_MS = 30 * 24 * 60 * 60 * 1000;
/** A waiting or review row stops being re-checked this long after the reply. */
export const TRACKING_WINDOW_MS = 21 * 24 * 60 * 60 * 1000;
/** A claim older than this belongs to a run that died. */
export const CLAIM_LEASE_MS = 10 * 60 * 1000;
export const MAX_DRAFTS_PER_RUN = 3;
export const MAX_ATTEMPTS = 3;

export const FOLLOW_UP_STATUS = {
  WAITING: "waiting",
  DRAFTED: "drafted",
  NEEDS_REVIEW: "needs_review",
  SKIPPED: "skipped",
  STALE: "stale",
  SENT: "sent",
  DISCARDED: "discarded",
  DISMISSED: "dismissed",
  FAILED: "failed",
} as const;
export type FollowUpStatus = (typeof FOLLOW_UP_STATUS)[keyof typeof FOLLOW_UP_STATUS];

/** Why a lead was skipped, held for review, or flagged. Stored in `reason`. */
export const FOLLOW_UP_REASON = {
  CLIENT_REPLIED: "client_replied",
  ALREADY_FOLLOWED_UP: "already_followed_up",
  BOOKED: "booked",
  BOOKING_IN_PROGRESS: "booking_in_progress",
  CLOSED: "closed",
  NOT_WEBSITE_INQUIRY: "not_website_inquiry",
  DATE_PASSED: "date_passed",
  BOUNCED: "bounced",
  NEWER_INQUIRY: "newer_inquiry",
  EXPIRED: "expired",
  AMBIGUOUS_MATCH: "ambiguous_match",
  AUTO_REPLY: "auto_reply",
  EXISTING_DRAFT: "existing_draft",
  BEFORE_ACTIVATION: "before_activation",
  COPY_FAILED_CHECKS: "copy_failed_checks",
  OPTED_OUT: "opted_out",
  SNOOZED: "snoozed",
} as const;
export type FollowUpReason = (typeof FOLLOW_UP_REASON)[keyof typeof FOLLOW_UP_REASON];

export const REASON_LABELS: Record<FollowUpReason, string> = {
  client_replied: "The client replied",
  already_followed_up: "You already followed up",
  booked: "Booked or paid",
  booking_in_progress: "Invoice or contract already sent",
  closed: "Inquiry archived or declined",
  not_website_inquiry: "Not a website inquiry",
  date_passed: "The requested date has passed",
  bounced: "Your reply bounced",
  newer_inquiry: "The client sent a newer inquiry",
  expired: "Too old to follow up",
  ambiguous_match: "Could not be sure which email was your first reply",
  auto_reply: "Only an auto-reply came back",
  existing_draft: "A draft already exists in this thread",
  before_activation: "First reply predates the switch being turned on",
  copy_failed_checks: "The drafted text failed its checks",
  opted_out: "Marked do not follow up",
  snoozed: "Snoozed",
};

/** The inquiry columns the evaluation reads. */
export const FOLLOW_UP_INQUIRY_SELECT = [
  "id", "name", "email", "phone", "session_type", "message", "date_in_mind", "preferred_time",
  "location", "school", "people", "instagram", "status", "created_at", "session_date",
  "booking_confirmed", "payment_status", "deposit_paid_at", "invoice_sent_at",
  "contract_sent_at", "confirmation_sent_at", "gallery_delivered_at",
].join(",");

export type FollowUpInquiry = {
  id: number;
  name: string;
  email: string;
  phone: string | null;
  session_type: string | null;
  message: string | null;
  date_in_mind: string | null;
  preferred_time: string | null;
  location: string | null;
  school: string | null;
  people: string | number | null;
  instagram: string | null;
  status: string;
  created_at: string;
  session_date: string | null;
  booking_confirmed: boolean | null;
  payment_status: string | null;
  deposit_paid_at: string | null;
  invoice_sent_at: string | null;
  contract_sent_at: string | null;
  confirmation_sent_at: string | null;
  gallery_delivered_at: string | null;
};

export type FollowUpRow = {
  id: string;
  inquiry_id: number;
  idempotency_key: string;
  first_reply_message_id: string;
  first_reply_thread_id: string;
  first_reply_at: string;
  recipient: string;
  due_at: string;
  status: FollowUpStatus;
  reason: string | null;
  detail: string | null;
  gmail_draft_id: string | null;
  gmail_draft_message_id: string | null;
  draft_body: string | null;
  drafted_at: string | null;
  stale_at: string | null;
  snoozed_until: string | null;
  approved_at: string | null;
  attempts: number;
  claim_token: string | null;
  claimed_at: string | null;
  last_checked_at: string | null;
  created_at: string;
  updated_at: string;
};

export type FollowUpSettings = {
  enabled: boolean;
  enabled_at: string | null;
  last_run_at: string | null;
  last_run_summary: unknown;
};

/** One Gmail message, reduced to what the evaluation needs. No body. */
export type FollowUpMessage = {
  id: string;
  threadId: string;
  atMs: number;
  /** Normalized sender address. */
  from: string;
  /** Sent from one of the connected account's own addresses. */
  fromMe: boolean;
  /** Normalized To + Cc addresses. */
  recipients: string[];
  subject: string;
  /** The RFC Message-ID header, for a correctly threaded reply. */
  rfcMessageId: string | null;
  kind: "sent" | "draft" | "inbound" | "auto_reply" | "bounce" | "other";
};

export function idempotencyKey(inquiryId: number, firstReplyMessageId: string): string {
  return `${inquiryId}:${firstReplyMessageId}`;
}
