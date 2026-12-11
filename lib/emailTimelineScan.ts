// ─────────────────────────────────────────────────────────────────────────────
// AI email-thread milestone scanning for the client timeline sync.
//
// For a given client, fetches their Gmail conversation (both directions),
// extracts message bodies, and asks Claude to identify which email — if any —
// shows each booking milestone happening. Timestamps come from the actual
// email, not the model.
// ─────────────────────────────────────────────────────────────────────────────

import Anthropic from "@anthropic-ai/sdk";
import { hasExcludedLabel, msgDate } from "@/lib/gmailSyncHelpers";
import {
  CLIENT_SESSION_STATUS_VALUES,
  normalizeClientSessionStatus,
  type ClientSessionStatus,
} from "@/lib/clientSessions";
import { cleanMeetingPoint, extractGalleryLinks } from "@/lib/emailThreadDetails";
import { excludePaymentReportNotices } from "@/lib/paymentReportNotice";

const GMAIL_API = "https://gmail.googleapis.com/gmail/v1/users/me";
const MAX_EMAILS_PER_CLIENT = 12;
const BODY_CHAR_LIMIT = 1200;
const MODEL_TIMEOUT_MS = 15_000;

export type EmailMilestones = {
  replySentAt: string | null;
  invoiceSentAt: string | null;
  contractSentAt: string | null;
  depositPaidAt: string | null;
  contractSignedAt: string | null;
  galleryDeliveredAt: string | null;
  /** Shoot date both sides agreed on in the thread, as YYYY-MM-DD. */
  sessionDate: string | null;
  /** Shoot start time both sides agreed on, as 24h HH:MM. */
  sessionTime: string | null;
  /** The exact spot to meet at, as worded in the thread. */
  meetingPoint: string | null;
  /** The gallery address the photographer sent, taken from the email itself. */
  galleryUrl: string | null;
};

export type MilestoneScanClient = { email: string; name: string | null };

type MimePart = { mimeType?: string; body?: { data?: string }; parts?: MimePart[] };
export type GmailFullMessage = {
  internalDate?: string;
  labelIds?: string[];
  snippet?: string;
  payload?: MimePart & { headers?: { name: string; value: string }[] };
};

function decodeBody(data: string): string {
  try {
    const base64 = data.replace(/-/g, "+").replace(/_/g, "/");
    const padded = base64.padEnd(base64.length + (4 - (base64.length % 4)) % 4, "=");
    return decodeURIComponent(
      Array.from(atob(padded))
        .map(c => "%" + c.charCodeAt(0).toString(16).padStart(2, "0"))
        .join("")
    );
  } catch { return ""; }
}

function stripHtml(html: string): string {
  return html
    .replace(/<style[^>]*>[\s\S]*?<\/style>/gi, "")
    .replace(/<script[^>]*>[\s\S]*?<\/script>/gi, "")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ").replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"')
    .replace(/[ \t]+/g, " ").replace(/\n{3,}/g, "\n\n").trim();
}

/** `best` is what the model reads; `raw` keeps the HTML so link addresses survive. */
function extractText(part: MimePart): { best: string; raw: string } {
  let plain = ""; let html = "";
  function walk(p: MimePart) {
    if (p.mimeType === "text/plain" && p.body?.data && !plain) plain = decodeBody(p.body.data);
    else if (p.mimeType === "text/html" && p.body?.data && !html) html = decodeBody(p.body.data);
    (p.parts ?? []).forEach(walk);
  }
  walk(part);
  return { best: plain || stripHtml(html), raw: `${plain}\n${html}` };
}

function extractJson(raw: string): string {
  return raw.replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/i, "").trim();
}

const FROM_PHOTOGRAPHER = "ME → CLIENT";
const FROM_CLIENT = "CLIENT → ME";

export type ThreadEntry = {
  index: number;
  iso: string;
  direction: string;
  subject: string;
  body: string;
  /** Client-gallery addresses in the whole message, not just the part the model reads. */
  galleryLinks: string[];
};

/**
 * The client's recent conversation, oldest first. Throws when Gmail could not
 * be searched or none of the found messages could be read — an unreadable
 * thread must surface as a failed scan, not as "no milestones".
 */
async function fetchClientThread(auth: string, clientEmail: string): Promise<ThreadEntry[]> {
  const searchRes = await fetch(
    `${GMAIL_API}/messages?q=${encodeURIComponent(excludePaymentReportNotices(`from:${clientEmail} OR to:${clientEmail}`))}&maxResults=20`,
    { headers: { Authorization: auth } },
  );
  if (!searchRes.ok) throw new Error(`Gmail thread search failed (${searchRes.status})`);
  const data = await searchRes.json() as { messages?: { id: string }[] };
  const ids = (data.messages ?? []).map(m => m.id).slice(0, MAX_EMAILS_PER_CLIENT);
  if (!ids.length) return [];

  const messages = await Promise.all(ids.map(async id => {
    try {
      const r = await fetch(`${GMAIL_API}/messages/${id}?format=full`, { headers: { Authorization: auth } });
      if (!r.ok) return null;
      return await r.json() as GmailFullMessage;
    } catch { return null; }
  }));
  if (messages.every(m => m === null)) throw new Error("Gmail thread messages could not be read");

  return toThreadEntries(messages.filter((m): m is GmailFullMessage => m !== null), clientEmail);
}

/**
 * Pure: Gmail messages → numbered thread entries. Unsent drafts and trashed or
 * spam mail are not part of the conversation, and a message without a real
 * timestamp is dropped rather than dated "now".
 */
export function toThreadEntries(messages: GmailFullMessage[], clientEmail: string): ThreadEntry[] {
  const entries: ThreadEntry[] = [];
  for (const msg of messages) {
    if (hasExcludedLabel(msg)) continue;
    const iso = msgDate(msg.internalDate);
    if (!iso) continue;
    const headers = msg.payload?.headers ?? [];
    const header = (name: string) =>
      headers.find(h => h.name.toLowerCase() === name.toLowerCase())?.value ?? "";
    const from = header("From").toLowerCase();
    const text = extractText(msg.payload ?? {});
    const body = (text.best || msg.snippet || "").slice(0, BODY_CHAR_LIMIT);
    if (!body) continue;
    entries.push({
      index: 0, // assigned after sorting
      iso,
      direction: from.includes(clientEmail.toLowerCase()) ? FROM_CLIENT : FROM_PHOTOGRAPHER,
      subject: header("Subject"),
      body,
      galleryLinks: extractGalleryLinks(text.raw),
    });
  }
  entries.sort((a, b) => a.iso.localeCompare(b.iso));
  return entries.map((e, i) => ({ ...e, index: i + 1 }));
}

type MilestoneIndices = {
  reply_sent: number | null;
  invoice_sent: number | null;
  contract_sent: number | null;
  deposit_paid: number | null;
  contract_signed: number | null;
  gallery_delivered: number | null;
  session_date: string | null;
  session_time: string | null;
  meeting_point: string | null;
};

const SCAN_SYSTEM_PROMPT = `You analyze the email thread between a photographer (SoloxSnaps) and one specific client to detect booking milestones. Emails are numbered chronologically and labeled with direction: "ME → CLIENT" is the photographer writing to the client, "CLIENT → ME" is the client writing back.

Identify the FIRST email (lowest number) that clearly shows each milestone:
- reply_sent: photographer's first reply to the client (any ME → CLIENT email responding to their inquiry)
- invoice_sent: photographer sent an invoice (invoice attached, linked, or explicitly mentioned as sent)
- contract_sent: photographer sent a contract / agreement for signing
- deposit_paid: clear evidence the client paid the deposit/retainer — client says they sent payment, a payment confirmation appears, or the photographer acknowledges receiving it
- contract_signed: clear evidence the client signed the contract — signed copy returned, client confirms signing, or e-sign completion notice
- gallery_delivered: photographer delivered the final photo gallery (gallery link such as Pixieset, "your photos are ready", download link)

Also extract:
- session_date: the shoot date once both sides clearly agree on it (e.g. client says "let's lock in 8/1" and the photographer confirms). Output as YYYY-MM-DD, inferring the year from the email dates around it. If the date was later rescheduled, use the FINAL agreed date. null when no date is clearly agreed — a list of candidate dates the client is still deciding between does NOT count.
- session_time: the shoot start time once both sides clearly agree on it (e.g. photographer proposes "Would 4:00pm work?" and the client confirms). Output as 24-hour HH:MM. If the time was later changed, use the FINAL agreed time. null when no time is clearly agreed.
- meeting_point: the exact spot where the photographer and client will meet at the start of the shoot (e.g. "front steps of Tower Hall", "the fountain by the main entrance"), in the words used in the thread and under 120 characters. Only when the photographer states it or both sides clearly agree on it. If it later changed, use the FINAL one. A campus, park or city on its own is the location, NOT a meeting point. null when no specific spot is given.

Be conservative: only report a milestone when the evidence is clear for THIS client. Mentioning a future invoice ("I'll send an invoice") does NOT count as invoice_sent. Discussing price is not deposit_paid.

Respond ONLY with valid JSON — no markdown, no code fences, no explanation:
{"reply_sent":<email number or null>,"invoice_sent":<email number or null>,"contract_sent":<email number or null>,"deposit_paid":<email number or null>,"contract_signed":<email number or null>,"gallery_delivered":<email number or null>,"session_date":<"YYYY-MM-DD" or null>,"session_time":<"HH:MM" or null>,"meeting_point":<text or null>}`;

const INDEX_FIELDS = [
  "reply_sent", "invoice_sent", "contract_sent", "deposit_paid", "contract_signed", "gallery_delivered",
] as const;

/**
 * Validates the model's JSON. The reply is untrusted: it must be an object,
 * and every milestone must be null or a whole email number that exists in the
 * thread — anything else is discarded, never coerced. Throws on non-JSON.
 */
export function parseMilestoneIndices(raw: string, emailCount: number): MilestoneIndices {
  let parsed: unknown;
  try {
    parsed = JSON.parse(extractJson(raw));
  } catch {
    // The parser's own message quotes the model output — keep that out of logs.
    throw new Error("Milestone response was not valid JSON");
  }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    throw new Error("Milestone response was not a JSON object");
  }
  const record = parsed as Record<string, unknown>;
  const index = (value: unknown) =>
    typeof value === "number" && Number.isInteger(value) && value >= 1 && value <= emailCount ? value : null;
  const text = (value: unknown, pattern: RegExp) =>
    typeof value === "string" && pattern.test(value) ? value : null;

  const indices = Object.fromEntries(INDEX_FIELDS.map(field => [field, index(record[field])])) as
    Pick<MilestoneIndices, (typeof INDEX_FIELDS)[number]>;
  return {
    ...indices,
    session_date: text(record.session_date, /^\d{4}-\d{2}-\d{2}$/),
    session_time: text(record.session_time, /^([01]\d|2[0-3]):[0-5]\d$/),
    meeting_point: cleanMeetingPoint(record.meeting_point),
  };
}

/**
 * The gallery address in the delivery email, or in a later one from the
 * photographer. Read from the message itself, never from the model, and never
 * from the client's own mail: a link they forward is not the studio's gallery.
 */
export function galleryLinkFrom(entries: ThreadEntry[], deliveredIndex: number | null): string | null {
  if (deliveredIndex === null) return null;
  const sent = entries.find(e => e.index >= deliveredIndex && e.direction === FROM_PHOTOGRAPHER && e.galleryLinks.length);
  return sent?.galleryLinks[0] ?? null;
}

/**
 * Milestones found in one client's thread, or null when the client has no
 * readable conversation. Throws when Gmail or the model fails, so the caller
 * can report the client as not scanned.
 */
export async function scanClientEmailMilestones(
  auth: string,
  client: MilestoneScanClient,
): Promise<EmailMilestones | null> {
  const entries = await fetchClientThread(auth, client.email);
  if (!entries.length) return null;

  const thread = entries
    .map(e => `--- Email ${e.index} | ${e.direction} | ${e.iso.slice(0, 10)} | Subject: ${e.subject} ---\n${e.body}`)
    .join("\n\n");

  // No retries and a hard timeout: one slow call must not eat the route budget.
  const anthropic = new Anthropic({ timeout: MODEL_TIMEOUT_MS, maxRetries: 0 });
  const res = await anthropic.messages.create({
    model: "claude-haiku-4-5",
    max_tokens: 320,
    system: SCAN_SYSTEM_PROMPT,
    messages: [{
      role: "user",
      content: `Client: ${client.name ?? "unknown"} <${client.email}>\n\nEmail thread:\n${thread}`,
    }],
  });

  const first = res.content[0];
  const indices = parseMilestoneIndices(first?.type === "text" ? first.text : "", entries.length);
  const dateOf = (n: number | null) =>
    n === null ? null : entries.find(e => e.index === n)?.iso ?? null;

  return {
    replySentAt: dateOf(indices.reply_sent),
    invoiceSentAt: dateOf(indices.invoice_sent),
    contractSentAt: dateOf(indices.contract_sent),
    depositPaidAt: dateOf(indices.deposit_paid),
    contractSignedAt: dateOf(indices.contract_signed),
    galleryDeliveredAt: dateOf(indices.gallery_delivered),
    sessionDate: indices.session_date,
    sessionTime: indices.session_time,
    meetingPoint: indices.meeting_point,
    galleryUrl: galleryLinkFrom(entries, indices.gallery_delivered),
  };
}

export type MilestoneScanOutcome = {
  results: Map<string, EmailMilestones>;
  /** Clients whose thread could not be read or analyzed this run. */
  failed: string[];
  /** Clients left unscanned because the time budget ran out. */
  notScanned: string[];
};

// Scan several clients with bounded concurrency so a full sync stays inside
// the serverless time limit. Once `deadlineAt` passes, no new batch starts:
// the rest are returned as notScanned instead of being silently dropped.
export async function scanMilestonesForClients(
  auth: string,
  clients: MilestoneScanClient[],
  options: { concurrency?: number; deadlineAt?: number } = {},
): Promise<MilestoneScanOutcome> {
  const concurrency = options.concurrency ?? 4;
  const outcome: MilestoneScanOutcome = { results: new Map(), failed: [], notScanned: [] };
  for (let i = 0; i < clients.length; i += concurrency) {
    if (options.deadlineAt !== undefined && Date.now() >= options.deadlineAt) {
      outcome.notScanned.push(...clients.slice(i).map(c => c.email.toLowerCase()));
      break;
    }
    const batch = clients.slice(i, i + concurrency);
    const scanned = await Promise.all(batch.map(async c => {
      const email = c.email.toLowerCase();
      try { return { email, ok: true as const, milestones: await scanClientEmailMilestones(auth, c) }; }
      catch (error) {
        // Reason only — never the address or any thread content.
        console.error("[emailTimelineScan] scan failed:", error instanceof Error ? error.message : "unknown error");
        return { email, ok: false as const, milestones: null };
      }
    }));
    for (const s of scanned) {
      if (!s.ok) outcome.failed.push(s.email);
      else if (s.milestones) outcome.results.set(s.email, s.milestones);
    }
  }
  return outcome;
}

// ─── Portal-stage advancement ────────────────────────────────────────────────
// Maps detected milestones onto the 9-stage client portal progress. Only ever
// moves a session FORWARD — a manually set later stage is never regressed.

export type StatusSignals = {
  replySent: boolean;
  invoiceSent: boolean;
  contractSent: boolean;
  depositPaid: boolean;
  contractSigned: boolean;
  sessionDatePast: boolean;
  galleryDelivered: boolean;
};

const statusIdx = (s: ClientSessionStatus) => CLIENT_SESSION_STATUS_VALUES.indexOf(s);

export function computeAdvancedStatus(
  currentStatus: string,
  signals: StatusSignals,
): ClientSessionStatus | null {
  const currentIdx = statusIdx(normalizeClientSessionStatus(currentStatus));

  let target: ClientSessionStatus = "inquiry_received";
  if (signals.replySent || signals.invoiceSent || signals.contractSent || signals.contractSigned) {
    target = "booking_in_progress";
  }
  if (signals.depositPaid) target = "booked";
  // Only auto-complete a past session when there's booking evidence — a dead
  // lead with a stale tentative date shouldn't jump to "completed".
  if (signals.sessionDatePast && (signals.depositPaid || currentIdx >= statusIdx("booked"))) {
    target = "session_completed";
  }
  if (signals.galleryDelivered) target = "delivered";

  return statusIdx(target) > currentIdx ? target : null;
}
