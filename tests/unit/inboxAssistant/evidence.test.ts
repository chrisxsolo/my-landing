import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Context, Mail } from "@/lib/inboxAssistant/types";
import { candidates, reconcile } from "@/lib/inboxAssistant/evidence";
import { loadEvidenceDocuments } from "@/lib/inboxAssistant/evidenceDocuments";
import { createSupabaseAdminClient } from "@/lib/supabaseAdmin";

type Row = Record<string, unknown>;
const rows: Record<string, Row[]> = {};
const applied: Row[] = [];
const db = {
  from(table: string) {
    let matches = rows[table] ?? [];
    const query = {
      select: () => query, or: () => query, returns: () => query,
      is: (key: string, value: unknown) => query.eq(key, value),
      ilike: (key: string, value: string) => query.eq(key, value),
      eq(key: string, value: unknown) { matches = matches.filter(row => (row[key] ?? null) === value); return query; },
      in(key: string, values: unknown[]) { matches = matches.filter(row => values.includes(row[key])); return query; },
      order: () => query, limit: () => query,
      then: (resolve: (result: object) => void) => resolve({ data: matches, error: null }),
    };
    return query;
  },
  rpc: async (_: string, args: Row) => { applied.push(args); return { data: true, error: null }; },
};
vi.mock("@/lib/supabaseAdmin", () => ({ createSupabaseAdminClient: () => db }));

const email = "client@example.org";
const mailbox = "studio@example.org";
const inquiry = {
  id: 22, email, name: "Synthetic", created_at: "2027-06-01T22:00:00Z", status: "responded",
  gmail_thread_ids: ["abc"], payment_status: "paid", deposit_paid_at: "2027-06-03T21:15:00Z",
  date_in_mind: "any afternoon", session_date: null, preferred_time: null, location: null,
  invoice_sent_at: null, contract_sent_at: null, needs_reply: false,
};
const offer: Mail = {
  id: "aaa", threadId: "abc", from: mailbox, to: email, at: "2027-06-02T20:00:00Z",
  sent: true, draft: false, subject: "Portrait session", rfcId: "<one>", references: "",
  text: "I can offer June 12, 2027, 4:00–4:30 PM Pacific at Garden Gate.",
};
const reply: Mail = { ...offer, id: "def", sent: false, from: email, to: mailbox,
  at: "2027-06-04T20:00:00Z", text: "Yes, that works. Where should we park?" };
const ctx: Context = { jobId: "job", lease: "lease", mailbox, threadId: "abc", messageId: reply.id,
  mode: "live", messages: [offer, reply], linkedId: null, guard: async () => {}, signature: async () => null };
const issued = "2027-06-02T17:00:00Z";
const sent = "2027-06-02T21:00:00Z";
const doc = { id: "doc", status: "sent", sent_at: issued, inquiry_id: 22, client_email: email, is_practice: false };
const delivery = { id: "delivery", invoice_id: "doc", kind: "invoice", status: "sent", sent_at: sent, to_email: email, gmail_message_id: "mail" };

beforeEach(() => {
  for (const key of Object.keys(rows)) delete rows[key];
  rows.inquiries = [inquiry];
  applied.length = 0;
});

describe("mailbox evidence", () => {
  it("fills only explicitly accepted terms, separates timestamps, cites sources and keeps deposit and booking untouched", async () => {
    rows.invoices = [{ ...doc, total_cents: 32000, service_label: "Portrait" }];
    rows.invoice_emails = [delivery];
    expect(await reconcile(ctx)).toMatchObject({ inquiryId: 22, canDraft: true });
    expect(applied).toHaveLength(1);
    const patch = applied[0].p_patch as Row;
    expect(patch).toMatchObject({ needs_reply: true, invoice_sent_at: sent, session_date: "2027-06-12",
      preferred_time: "4:00–4:30 PM", location: "Garden Gate" });
    for (const key of ["contract_sent_at", "deposit_paid_at", "date_in_mind", "payment_status", "booking_confirmed"]) {
      expect(patch).not.toHaveProperty(key);
    }
    expect(JSON.stringify(applied[0].p_refs)).toContain("delivery");
    expect(JSON.stringify(applied[0].p_refs)).not.toContain("Garden");
  });

  it.each(["Would June 12 be possible?", "Can we reschedule?", "I need to cancel.", "Yes, but at a different time."])(
    "never confirms a tentative or changed session from %s", async text => {
      await reconcile({ ...ctx, messages: [offer, { ...reply, text }] });
      expect(applied[0].p_patch).not.toHaveProperty("session_date");
      expect(applied[0].p_patch).toMatchObject({ needs_reply: true });
    });

  it("holds ambiguous time and conflicting manual session detail changes", async () => {
    rows.inquiries = [{ ...inquiry, location: "South Entrance" }];
    expect(await reconcile(ctx)).toMatchObject({ canDraft: false, reason: expect.any(String) });
    expect(applied[0].p_patch).not.toHaveProperty("location");
    expect(applied[0].p_patch).not.toHaveProperty("session_date");
    rows.inquiries = [inquiry];
    await reconcile({ ...ctx, messages: [{ ...offer, text: "June 12, 2027 around sunset at Garden Gate" }, reply] });
    expect(applied[1].p_patch).not.toHaveProperty("preferred_time");
  });

  it("reads the single studio offer above a Gmail signature", async () => {
    const text = "Hi Alex,\n" + offer.text + "\n\nChris Solorzano\nSoloXSnaps";
    await reconcile({ ...ctx, messages: [{ ...offer, text }, reply] });
    expect(applied[0].p_patch).toMatchObject({ session_date: "2027-06-12", location: "Garden Gate" });
  });

  it("keeps an acceptance followed by a separate parking question, but holds a counteroffer", async () => {
    const yes = { ...reply, id: "ccc", at: "2027-06-04T19:59:00Z", text: "Yes, that works!" };
    await reconcile({ ...ctx, messages: [offer, yes, { ...reply, text: "Where should we park?" }] });
    expect(applied[0].p_patch).toMatchObject({ session_date: "2027-06-12", location: "Garden Gate" });
    const change = { ...reply, text: "Yes, that works. Can we meet at the South Gate?" };
    expect((await reconcile({ ...ctx, messages: [offer, change] })).canDraft).toBe(false);
    expect(applied[1].p_patch).not.toHaveProperty("location");
  });

  it("never backfills a stale offer or regresses activity after newer mail", async () => {
    rows.inquiries = [{ ...inquiry, last_message_at: "2027-06-05T20:00:00Z", last_message_direction: "outbound" }];
    expect((await reconcile(ctx)).canDraft).toBe(false);
    for (const key of ["last_message_at", "last_message_direction", "session_date", "needs_reply"]) {
      expect(applied[0].p_patch).not.toHaveProperty(key);
    }
  });

  it("payment alone cannot prove an outbound reply or document delivery", async () => {
    rows.inquiries = [{ ...inquiry, status: "new" }];
    await reconcile({ ...ctx, messages: [reply] });
    expect(applied[0].p_patch).toMatchObject({ needs_reply: true });
    for (const key of ["reply_sent_at", "status", "invoice_sent_at", "contract_sent_at"]) {
      expect(applied[0].p_patch).not.toHaveProperty(key);
    }
  });

  it("respects dismissal, manual statuses and a newer reply, ignores drafts", async () => {
    rows.inquiries = [{ ...inquiry, status: "new", status_source: "manual", needs_reply_dismissed_at: "2027-06-05T07:00:00Z" }];
    expect((await reconcile(ctx)).canDraft).toBe(false);
    expect(applied[0].p_patch).not.toHaveProperty("status");
    rows.inquiries = [inquiry];
    const later = { ...offer, id: "fff", at: "2027-06-05T10:00:00Z" };
    expect((await reconcile({ ...ctx, messages: [offer, reply, later] })).canDraft).toBe(false);
    await reconcile({ ...ctx, messages: [offer, reply, { ...later, draft: true }] });
    expect(applied[2].p_patch).toMatchObject({ needs_reply: true });
  });

  it("requires a verified thread and recipient or explicit binding, never links by email alone", async () => {
    rows.inquiries = [{ ...inquiry, gmail_thread_ids: [] }];
    expect((await reconcile(ctx)).inquiryId).toBeNull();
    rows.inquiries = [inquiry, { ...inquiry, id: 23 }, { ...inquiry, id: 24, status: "archived" }];
    expect((await reconcile(ctx)).inquiryId).toBeNull();
    expect((await candidates(email, "abc")).map(row => row.id).sort()).toEqual([22, 23]);
    expect((await reconcile({ ...ctx, linkedId: 24 })).canDraft).toBe(false);
    expect((await reconcile({ ...ctx, linkedId: 22, messages: [offer, { ...reply, from: "wrong@example.org" }] })).canDraft).toBe(false);
    expect(applied).toHaveLength(0);
    expect((await reconcile({ ...ctx, linkedId: 23 })).inquiryId).toBe(23);
  });

  it("never writes in preview or if disabled during a run", async () => {
    await reconcile({ ...ctx, mode: "preview" });
    await expect(reconcile({ ...ctx, guard: async () => { throw new Error("paused"); } })).rejects.toThrow("paused");
    expect(applied).toHaveLength(0);
  });

  it("matches a new outbound invoice thread only by confirmed delivery ID", async () => {
    rows.invoices = [doc];
    rows.invoice_emails = [delivery];
    const outbound = { ...offer, id: "mail", threadId: "new", at: sent };
    expect(await reconcile({ ...ctx, messageId: "mail", threadId: "new", messages: [outbound] }))
      .toMatchObject({ canDraft: false, inquiryId: 22 });
    expect(applied[0].p_patch).toMatchObject({ invoice_sent_at: sent });
  });
});

describe("document delivery and signed terms", () => {
  const read = () => loadEvidenceDocuments(createSupabaseAdminClient(), 22, email);
  it.each(["failed", "sending", "unknown"])("holds %s invoice delivery despite issuance", async status => {
    rows.invoices = [doc];
    rows.invoice_emails = [{ ...delivery, status }];
    expect(await read()).toMatchObject({ invoiceSent: null, quote: null, reason: expect.any(String) });
  });

  it("a failed issue operation is not a reply to a genuine client question", async () => {
    const later = "2027-06-05T20:00:00Z";
    rows.inquiries = [{ ...inquiry, invoice_sent_at: later, last_outbound_at: later, last_message_at: later,
      last_message_direction: "outbound" }];
    rows.invoices = [{ ...doc, sent_at: later }];
    rows.invoice_emails = [{ ...delivery, status: "failed" }];
    expect(await reconcile(ctx)).toMatchObject({ canDraft: false, reason: expect.any(String) });
    expect(applied[0].p_patch).toMatchObject({ needs_reply: true, last_outbound_at: "2027-06-02T20:00:00.000Z" });
  });

  it("uses a completed linked contract even without an invoice, never assumes payment or transmission", async () => {
    rows.contracts = [{ ...doc, completed_at: sent, client_signed_at: sent, session_date: "2027-06-12",
      time: "4:00–4:30 PM", location: "Garden Gate" }];
    const signed = { date: "2027-06-12", location: "Garden Gate", time: "4:00–4:30 PM" };
    expect(await read()).toMatchObject({ invoiceSent: null, contractSent: null, signed });
    rows.contract_emails = [{ ...delivery, kind: "contract", contract_id: "doc" }];
    expect(await read()).toMatchObject({ invoiceSent: null, contractSent: sent, signed });
    await reconcile({ ...ctx, messages: [reply] });
    expect(applied[0].p_patch).toMatchObject({ session_date: signed.date, location: signed.location, preferred_time: signed.time });
    rows.contracts = [{ ...rows.contracts[0], superseded_by_id: "later" }];
    expect((await read()).signed).toBeNull();
  });
});
it("holds legacy partial address matches when another booking exists",async()=>{
  rows.inquiries=[inquiry,{...inquiry,id:35,gmail_thread_ids:[]}]
  expect((await reconcile(ctx)).inquiryId).toBeNull()
})

it("requests the atomic handoff only for a verified latest live event", async () => {
  const spy = vi.spyOn(db, "rpc");
  try {
    vi.stubEnv("CRM_ORCHESTRATION_ENABLED","true");
    vi.stubEnv("INBOX_LIVE_APPROVED","true");
    vi.stubEnv("BOOKING_APPROVALS","true");
    vi.stubEnv("BOOKING_SHADOW","true");
    await reconcile({ ...ctx, mode: "preview" });
    expect(spy).not.toHaveBeenCalled();
    await reconcile({ ...ctx, messageId: offer.id });
    expect(spy.mock.calls[0][0]).toBe("inbox_apply_evidence");
    await reconcile(ctx);
    expect(spy.mock.calls[1][0]).toBe("crm_handoff");
    expect(applied[1]).toMatchObject({ p_mode: "shadow", p_inquiry: 22 });
    expect(JSON.stringify(applied[1])).not.toContain(reply.text);
  } finally {
    spy.mockRestore();
    vi.unstubAllEnvs();
  }
});
