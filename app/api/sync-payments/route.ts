// ─────────────────────────────────────────────────────────────────────────────
// POST /api/sync-payments
//
// Two-pass payment detection with full Gmail access. Detected payments are
// written to `payments_staging` first, then every staged payment that can be
// tied to exactly one booking is confirmed automatically
// (lib/paymentAutoConfirm): ledger row, inquiry, calendar and portal session.
// Unlinked, weakly matched or possibly-duplicate detections stay pending for
// the review queue. Dedup is fingerprint-based (see lib/paymentFingerprint.ts).
//
// Pass 1 — Known payment senders: Searches Pixieset, Venmo, Zelle, PayPal,
//           Cash App notification emails and extracts client info via Claude.
//           Fingerprint = Gmail message id (true source transaction identity).
//
// Pass 2 — Per-client sweep: For every unpaid inquiry, searches ALL of Gmail
//           for emails to/from that client and asks Claude if any contains
//           payment evidence. Fingerprint = payer|amount|date|method.
//
// Returns: { staged: [...], total, confirmed, pendingReview: { count, cents }, warnings }
//   total counts rows staged by THIS run; confirmed counts payments recorded
//   and applied to their booking; pendingReview counts every staged row still
//   waiting for a person (none of that is in revenue yet).
// 502 { code: "GMAIL_SEARCH_FAILED" } when every notification search failed —
//   a Gmail outage must never read as "no payments found".
// ─────────────────────────────────────────────────────────────────────────────

import { NextRequest, NextResponse } from "next/server";
import type Anthropic from "@anthropic-ai/sdk";
import { budgetedAnthropic } from "@/lib/ai/budgetedAnthropic";
import { getValidTokens } from "@/lib/gmailTokens";
import { createSupabaseServerClient } from "@/lib/supabaseServer";
import { requireAdmin } from "@/lib/requireAdmin";
import {
  CLOSED_INQUIRY_STATUSES, PAYMENT_SOURCE, parsePaymentSyncMonth, summarizePendingReview, withGmailMonthFilter,
} from "@/lib/paymentSyncShared";
import { PIXIESET_NOTICE_FROM_QUERY } from "@/lib/providerDocumentEvents";
import { paymentFingerprint } from "@/lib/paymentFingerprint";
import { excludePaymentReportNotices, isPaymentReportNotice } from "@/lib/paymentReportNotice";
import { autoConfirmStaged, mergeAutoConfirm, type AutoConfirmOutcome } from "@/lib/paymentAutoConfirm";

export const dynamic = "force-dynamic";

const STAGING_TABLE = "payments_staging";
const PAYMENTS_TABLE = "payments";
const EVIDENCE_MAX_CHARS = 500;

type MimePart = {
  mimeType?: string;
  body?: { data?: string };
  parts?: MimePart[];
  headers?: { name: string; value: string }[];
};

type GmailMessage = {
  payload?: MimePart;
  snippet?: string;
  internalDate?: string; // epoch ms string
};

function decodeBody(data: string): string {
  try {
    const base64 = data.replace(/-/g, "+").replace(/_/g, "/");
    const padded  = base64.padEnd(base64.length + (4 - (base64.length % 4)) % 4, "=");
    return decodeURIComponent(
      Array.from(atob(padded))
        .map(c => "%" + c.charCodeAt(0).toString(16).padStart(2, "0"))
        .join("")
    );
  } catch { return ""; }
}

function extractContent(part: MimePart): { text: string; html: string } {
  let text = "";
  let html  = "";
  function walk(p: MimePart) {
    if (p.mimeType === "text/plain" && p.body?.data && !text) text = decodeBody(p.body.data);
    else if (p.mimeType === "text/html" && p.body?.data && !html) html = decodeBody(p.body.data);
    (p.parts ?? []).forEach(walk);
  }
  walk(part);
  return { text, html };
}

function stripHtml(html: string): string {
  return html
    .replace(/<style[^>]*>[\s\S]*?<\/style>/gi, "")
    .replace(/<script[^>]*>[\s\S]*?<\/script>/gi, "")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/[ \t]+/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

// Parse "$200", "200.00", "$1,200" → cents integer
function parseCents(amount: string): number {
  if (!amount) return 0;
  const digits = amount.replace(/[^0-9.]/g, "");
  const n = parseFloat(digits);
  if (isNaN(n)) return 0;
  return Math.round(n * 100);
}

type PaymentInfo = {
  clientEmail:  string;
  clientName:   string;
  amount:       string;
  method:       string;
  invoice:      string;
  paymentType:  string; // "deposit_1" | "deposit_2" | "full" | "other"
};

// null = the search request failed (rate limit, auth, network); [] = no matches.
async function searchMessageIds(query: string, auth: string, maxResults: number): Promise<string[] | null> {
  try {
    const res = await fetch(
      `https://gmail.googleapis.com/gmail/v1/users/me/messages` +
      `?q=${encodeURIComponent(query)}&maxResults=${maxResults}`,
      { headers: { Authorization: auth } }
    );
    if (!res.ok) {
      console.error(`[sync-payments] Gmail search failed (${res.status}) for query:`, query);
      return null;
    }
    const data = await res.json() as { messages?: { id: string }[] };
    return (data.messages ?? []).map(m => m.id);
  } catch (err) {
    console.error("[sync-payments] Gmail search request error:", err);
    return null;
  }
}

// Returns body text AND the actual email send date from the Date header / internalDate
async function fetchMessage(id: string, auth: string): Promise<{ id: string; content: string; sentAt: string }> {
  try {
    const res = await fetch(
      `https://gmail.googleapis.com/gmail/v1/users/me/messages/${id}?format=full`,
      { headers: { Authorization: auth } }
    );
    if (!res.ok) return { id, content: "", sentAt: "" };
    const msg = await res.json() as GmailMessage;

    // Extract body
    const { text, html } = extractContent(msg.payload ?? {});
    const content = text || stripHtml(html) || msg.snippet || "";

    const headers = msg.payload?.headers ?? [];
    // The studio's own "client says they paid" notice is a claim, never evidence: it is read as an empty message.
    const subject = headers.find(h => h.name.toLowerCase() === "subject")?.value ?? "";
    if (isPaymentReportNotice({ subject, text: content })) return { id, content: "", sentAt: "" };

    // Real send date: prefer the Date header, fall back to internalDate (epoch ms)
    const dateHeader = headers.find(h => h.name.toLowerCase() === "date")?.value ?? "";
    let sentAt = "";
    if (dateHeader) {
      const parsed = new Date(dateHeader);
      if (!isNaN(parsed.getTime())) sentAt = parsed.toISOString();
    }
    if (!sentAt && msg.internalDate) {
      sentAt = new Date(parseInt(msg.internalDate, 10)).toISOString();
    }

    return { id, content, sentAt };
  } catch { return { id, content: "", sentAt: "" }; }
}

// Pass 1: extract structured payment info from a known payment notification email
async function extractPaymentFromNotification(
  content: string, anthropic: Anthropic
): Promise<PaymentInfo | null> {
  try {
    const res = await anthropic.messages.create({
      model:      "claude-haiku-4-5",
      max_tokens: 300,
      system: `Extract payment info from this payment notification email (Pixieset, Venmo, Zelle, PayPal, or Cash App).
Respond ONLY with valid JSON, no markdown:
{"clientEmail":"","clientName":"","amount":"","method":"","invoice":"","paymentType":"deposit_1"}
- clientEmail: payer's email if present, else empty string
- clientName: the person who paid (the payer, NOT the recipient). Include first and last name if available.
- amount: dollar amount e.g. "$200"
- method: "Venmo", "Zelle", "PayPal", "Cash App", or "Pixieset"
- invoice: invoice number if present, else empty string
- paymentType: "deposit_1" if it looks like a first/only deposit, "deposit_2" if it looks like a second/final payment, "full" if described as full payment, "other" if unclear
Use empty string for any missing field. Never return null for clientName — use whatever name is available.`,
      messages: [{ role: "user", content: content.slice(0, 3000) }],
    });
    const raw = res.content[0].type === "text" ? res.content[0].text.trim() : "";
    const jsonStr = raw.replace(/^```[a-z]*\n?/i, "").replace(/\n?```$/, "");
    const parsed = JSON.parse(jsonStr) as PaymentInfo;
    if (!parsed.clientName?.trim()) return null;
    if (!["deposit_1","deposit_2","full","other"].includes(parsed.paymentType)) parsed.paymentType = "deposit_1";
    return parsed;
  } catch { return null; }
}

// Pass 2: ask Claude if any email thread for a specific client shows payment evidence
async function detectPaymentForClient(
  clientName: string, clientEmail: string, emailContext: string, anthropic: Anthropic
): Promise<{ paid: boolean; amount: string; method: string; note: string; paymentType: string } | null> {
  try {
    const res = await anthropic.messages.create({
      model:      "claude-haiku-4-5",
      max_tokens: 300,
      system: `You are a payment detection assistant for a photographer named Chris.
Analyze these emails and determine if client "${clientName}" has paid a deposit or session fee.

Payment evidence: Venmo/Zelle/PayPal/Cash App transfer confirmations, client saying "I sent it" / "I paid" / "just sent" / "deposit sent", bank receipts, amount mentions in payment context.

paymentType: "deposit_1" for a first/only deposit, "deposit_2" for a second/final payment, "full" for a stated full payment, "other" if unclear.

Respond ONLY with valid JSON, no markdown:
{"paid":false,"amount":"","method":"","note":"","paymentType":"deposit_1"}`,
      messages: [{
        role: "user",
        content: `Client: ${clientName} (${clientEmail})\n\nEmails:\n\n${emailContext.slice(0, 3000)}`,
      }],
    });
    const raw = res.content[0].type === "text" ? res.content[0].text.trim() : "";
    const jsonStr = raw.replace(/^```[a-z]*\n?/i, "").replace(/\n?```$/, "");
    const result = JSON.parse(jsonStr) as { paid: boolean; amount: string; method: string; note: string; paymentType: string };
    if (!["deposit_1","deposit_2","full","other"].includes(result.paymentType)) result.paymentType = "deposit_1";
    return result;
  } catch { return null; }
}

type StagedSummary = {
  name: string; email: string; amount: string; method: string;
  invoice: string; paymentType: string; paidAt: string;
  pass: number; orphan: boolean;
};

async function syncPayments(req: NextRequest) {
  const deny = requireAdmin(req);
  if (deny) return deny;

  const body = await req.json().catch(() => null);
  const syncMonth = parsePaymentSyncMonth(body);
  const tokens = await getValidTokens();
  if (!tokens) return NextResponse.json({ error: "Gmail not connected" }, { status: 401 });

  const auth = `Bearer ${tokens.access_token}`;
  const anthropic = budgetedAnthropic();

  // ── Load all inquiries upfront ────────────────────────────────────────────
  const supabase = createSupabaseServerClient();
  const { data: allInquiries } = await supabase
    .from("inquiries")
    .select("id, name, email, status, payment_status, session_date, deposit_paid_at")
    .order("created_at", { ascending: false })
    .limit(300);

  const inquiries = allInquiries ?? [];

  // Never touch inquiries that are closed/rejected — these statuses mean the
  // client didn't book, so any matching payment notification is a false positive.
  const activeInquiries = inquiries.filter(inq => !CLOSED_INQUIRY_STATUSES.has(inq.status));
  const unpaid = activeInquiries.filter(inq => inq.payment_status !== "paid");

  // Fingerprint dedup set: everything already in the ledger or ever staged.
  // Reviewed rows count too — a rejected detection must not come back as a
  // fresh pending row on the next sync.
  const [{ data: ledgerFps, error: ledgerFpError }, { data: stagedFps, error: stagedFpError }] = await Promise.all([
    supabase.from(PAYMENTS_TABLE).select("fingerprint"),
    supabase.from(STAGING_TABLE).select("fingerprint"),
  ]);
  if (ledgerFpError || stagedFpError) {
    // Without the dedup set every known payment would be re-staged.
    console.error("[sync-payments] fingerprint load failed:", ledgerFpError ?? stagedFpError);
    return NextResponse.json({ error: "Couldn't load existing payments, so nothing was synced." }, { status: 500 });
  }
  const knownFingerprints = new Set<string>(
    [...(ledgerFps ?? []), ...(stagedFps ?? [])]
      .map(row => row.fingerprint as string)
      .filter(Boolean)
  );

  // Inquiries already handled by a staged pass-1 row this run (skip in pass 2).
  const handledInquiries = new Set<number>();
  const staged: StagedSummary[] = [];

  // Returns false when the fingerprint was already known (nothing staged).
  async function stageRow(row: {
    fingerprint: string; inquiry_id: number | null;
    client_name: string; client_email: string;
    amount: string; amount_cents: number; method: string;
    payment_type: string; invoice: string; note: string;
    source: string; source_txn_id: string;
    paid_at: string; session_date: string | null; evidence: string;
  }): Promise<boolean> {
    if (knownFingerprints.has(row.fingerprint)) return false;
    const { error } = await supabase.from(STAGING_TABLE).insert({ ...row, status: "pending" });
    if (error) {
      console.error("[sync-payments] staging insert failed:", error);
      return false;
    }
    knownFingerprints.add(row.fingerprint);
    return true;
  }

  // Records every staged payment that can be tied to one booking. A failure
  // leaves the rows staged, so it is reported rather than failing the sync.
  const warnings: string[] = [];
  const confirming: { outcome: AutoConfirmOutcome; failed: boolean } = {
    outcome: { confirmed: [], incomplete: [], failed: [], portalAmbiguous: [] }, failed: false,
  };
  async function confirmDetected() {
    try {
      confirming.outcome = mergeAutoConfirm(confirming.outcome, await autoConfirmStaged(supabase));
    } catch (error) {
      console.error("[sync-payments] automatic confirmation failed:", error);
      if (!confirming.failed) warnings.push("Detected payments could not be confirmed automatically; they are waiting in the review queue.");
      confirming.failed = true;
    }
  }

  // ═══════════════════════════════════════════════════════════════════════════
  // PASS 1 — Known payment sender notification emails
  // ═══════════════════════════════════════════════════════════════════════════

  const pass1Results = await Promise.all([
    searchMessageIds(withGmailMonthFilter(`${PIXIESET_NOTICE_FROM_QUERY} subject:"Payment on the way" "invoice"`, syncMonth), auth, 50),
    searchMessageIds(withGmailMonthFilter(`from:venmo@venmo.com "paid you"`, syncMonth), auth, 50),
    searchMessageIds(withGmailMonthFilter(`from:no-reply@zelle.com "sent you"`, syncMonth), auth, 50),
    searchMessageIds(withGmailMonthFilter(`from:service@paypal.com "sent you"`, syncMonth), auth, 50),
    searchMessageIds(withGmailMonthFilter(`(from:cash@square.com OR from:no-reply@cash.app) "sent you"`, syncMonth), auth, 50),
  ]);

  if (pass1Results.every(ids => ids === null)) {
    return NextResponse.json(
      { error: "Gmail search failed, so no payments were checked. Try Sync again in a minute.", code: "GMAIL_SEARCH_FAILED" },
      { status: 502 },
    );
  }
  const failedPass1 = pass1Results.filter(ids => ids === null).length;
  if (failedPass1) {
    warnings.push(`${failedPass1} of ${pass1Results.length} payment-notification searches failed; results may be incomplete.`);
  }

  const pass1Ids = [...new Set(pass1Results.flatMap(ids => ids ?? []))];
  const pass1Messages = await Promise.all(pass1Ids.map(id => fetchMessage(id, auth)));

  // Extract payment info in batches of 5
  type Pass1Entry = { payment: PaymentInfo; messageId: string; sentAt: string; evidence: string };
  const pass1Entries: Pass1Entry[] = [];
  for (let i = 0; i < pass1Messages.length; i += 5) {
    const batch = pass1Messages.slice(i, i + 5);
    const results = await Promise.all(
      batch.map(m => m.content ? extractPaymentFromNotification(m.content, anthropic) : null)
    );
    results.forEach((r, j) => {
      if (r) pass1Entries.push({
        payment: r,
        messageId: batch[j].id,
        sentAt: batch[j].sentAt,
        evidence: batch[j].content.slice(0, EVIDENCE_MAX_CHARS),
      });
    });
  }

  for (const { payment, messageId, sentAt, evidence } of pass1Entries) {
    const clientEmail = payment.clientEmail?.toLowerCase();
    const clientName  = payment.clientName?.toLowerCase().trim();
    if (!payment.clientName?.trim()) continue;

    let matching = clientEmail?.includes("@")
      ? activeInquiries.filter(inq => inq.email?.toLowerCase() === clientEmail)
      : [];

    if (!matching.length && clientName) {
      const nameParts = clientName.split(" ");
      const firstName = nameParts[0];
      const lastName  = nameParts[nameParts.length - 1];
      const hasLastName = nameParts.length >= 2;
      matching = activeInquiries.filter(inq => {
        const n = inq.name?.toLowerCase().trim() ?? "";
        if (n === clientName) return true;
        if (hasLastName) {
          const nParts = n.split(" ");
          return nParts[0] === firstName && nParts[nParts.length - 1] === lastName;
        }
        return n === firstName;
      });
    }

    const amountCents = parseCents(payment.amount);
    const paidAt = sentAt || new Date().toISOString();
    // Gmail message id is the true transaction identity…
    const txnFingerprint = paymentFingerprint({ sourceTxnId: `gmail:${messageId}`, amountCents, paidAt });
    // …but legacy ledger rows were backfilled with field hashes, so check both.
    const fieldFingerprint = paymentFingerprint({
      clientEmail: payment.clientEmail,
      clientName: payment.clientName,
      amountCents,
      paidAt,
      method: payment.method,
    });
    if (knownFingerprints.has(fieldFingerprint)) continue;

    const inq = matching[0] ?? null;
    const note = [
      payment.amount && `${payment.method || "Payment"}: ${payment.amount}`,
      payment.invoice && `Invoice ${payment.invoice}`,
    ].filter(Boolean).join(" · ");

    const didStage = await stageRow({
      fingerprint: txnFingerprint,
      inquiry_id: inq?.id ?? null,
      client_name: payment.clientName,
      client_email: payment.clientEmail,
      amount: payment.amount,
      amount_cents: amountCents,
      method: payment.method,
      payment_type: payment.paymentType,
      invoice: payment.invoice,
      note,
      source: PAYMENT_SOURCE.notification,
      source_txn_id: `gmail:${messageId}`,
      paid_at: paidAt,
      session_date: inq?.session_date ?? null,
      evidence,
    });

    matching.forEach(m => handledInquiries.add(m.id));

    if (didStage) {
      staged.push({
        name: payment.clientName, email: payment.clientEmail,
        amount: payment.amount, method: payment.method,
        invoice: payment.invoice, paymentType: payment.paymentType,
        paidAt, pass: 1, orphan: !inq,
      });
    }
  }

  // Confirm what pass 1 found before the slow per-client sweep, so a run cut
  // short by the platform's time limit has still recorded those payments.
  await confirmDetected();

  // ═══════════════════════════════════════════════════════════════════════════
  // PASS 2 — Per-client full Gmail sweep for remaining unpaid inquiries
  // ═══════════════════════════════════════════════════════════════════════════

  const clientSweepInquiries = syncMonth ? activeInquiries : unpaid;
  const stillUnpaid = clientSweepInquiries.filter(inq => !handledInquiries.has(inq.id));

  let failedClientSearches = 0;
  for (const inq of stillUnpaid) {
    const [threadIds, paymentMentionIds] = await Promise.all([
      searchMessageIds(excludePaymentReportNotices(withGmailMonthFilter(`from:${inq.email} OR to:${inq.email}`, syncMonth)), auth, 10),
      searchMessageIds(
        excludePaymentReportNotices(withGmailMonthFilter(`"${inq.name}" (paid OR payment OR deposit OR venmo OR zelle OR "cash app" OR sent)`, syncMonth)),
        auth, 5
      ),
    ]);

    if (threadIds === null || paymentMentionIds === null) failedClientSearches++;
    const ids = [...new Set([...(threadIds ?? []), ...(paymentMentionIds ?? [])])].slice(0, 12);
    if (!ids.length) continue;

    const messages = await Promise.all(ids.map(id => fetchMessage(id, auth)));
    const context = messages
      .filter(m => m.content)
      .map((m, idx) => `--- Email ${idx + 1} ---\n${m.content}`)
      .join("\n\n");
    if (!context) continue;

    const result = await detectPaymentForClient(inq.name ?? "", inq.email ?? "", context, anthropic);
    if (!result?.paid) continue;

    const amountCents = parseCents(result.amount);
    if (amountCents <= 0) continue;

    // Use earliest message date that has content as the paid_at approximation
    const paidAt = messages.find(m => m.content && m.sentAt)?.sentAt || new Date().toISOString();
    const note = [
      result.note,
      result.amount && `${result.amount}`,
      result.method && `via ${result.method}`,
    ].filter(Boolean).join(" · ");

    const fingerprint = paymentFingerprint({
      clientEmail: inq.email ?? "",
      clientName: inq.name ?? "",
      amountCents,
      paidAt,
      method: result.method,
    });

    const didStage = await stageRow({
      fingerprint,
      inquiry_id: inq.id,
      client_name: inq.name ?? "",
      client_email: inq.email ?? "",
      amount: result.amount,
      amount_cents: amountCents,
      method: result.method,
      payment_type: result.paymentType,
      invoice: "",
      note,
      source: PAYMENT_SOURCE.clientSweep,
      source_txn_id: "",
      paid_at: paidAt,
      session_date: inq.session_date ?? null,
      evidence: context.slice(0, EVIDENCE_MAX_CHARS),
    });

    if (didStage) {
      handledInquiries.add(inq.id);
      staged.push({
        name: inq.name ?? "", email: inq.email ?? "",
        amount: result.amount, method: result.method,
        invoice: "", paymentType: result.paymentType,
        paidAt, pass: 2, orphan: false,
      });
    }
  }

  if (failedClientSearches) {
    warnings.push(`Gmail search failed for ${failedClientSearches} client${failedClientSearches === 1 ? "" : "s"}; they were not checked.`);
  }

  await confirmDetected();
  const confirmation = confirming.outcome;
  if (confirmation.incomplete.length) {
    const count = confirmation.incomplete.length;
    warnings.push(`${count} payment${count === 1 ? " was" : "s were"} recorded but the booking update did not finish; finish in Payments → review.`);
  }
  if (confirmation.failed.length) {
    const count = confirmation.failed.length;
    warnings.push(`${count} payment${count === 1 ? "" : "s"} could not be saved and ${count === 1 ? "is" : "are"} waiting in the review queue.`);
  }

  const { data: pendingRows, error: pendingError } = await supabase
    .from(STAGING_TABLE)
    .select("amount_cents")
    .eq("status", "pending");
  if (pendingError) console.error("[sync-payments] pending review count failed:", pendingError);

  return NextResponse.json({
    staged,
    total: staged.length,
    confirmed: confirmation.confirmed.length,
    pendingReview: pendingError ? null : summarizePendingReview(pendingRows ?? []),
    warnings,
  });
}

export async function POST(req: NextRequest) {
  try {
    return await syncPayments(req);
  } catch (error) {
    console.error("[sync-payments]", error);
    const message = error instanceof Error ? error.message : "Claude payment audit failed.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
