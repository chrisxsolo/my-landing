// Synthetic world for the follow-up worker tests: a fake Gmail served at the
// fetch level (so the real Gmail client, its allowlist and the real signature
// lookup all run), an in-memory store that enforces the same uniqueness the
// database does, and a clock the test moves by hand.
//
// Every request the worker makes is recorded in `gmail.requests`, which is how
// the suite proves that no send endpoint is ever called.
import { vi } from "vitest";
import { clearSignatureCache, fetchGmailSignature } from "@/lib/gmailSignature";
import { base64UrlEncode } from "@/lib/gmailMime";
import { draftFollowUp } from "@/lib/ai/followUpDraft";
import { resolvePlaybookKey } from "@/lib/ai/sessionClassifier";
import { SEED_EXAMPLES } from "@/lib/ai/approvedExamples";
import { createGmailFollowUpClient } from "@/lib/inquiryFollowUp/gmailClient";
import type { FollowUpStore } from "@/lib/inquiryFollowUp/store";
import type { RunDeps } from "@/lib/inquiryFollowUp/run";
import type { FollowUpInquiry, FollowUpRow, FollowUpSettings } from "@/lib/inquiryFollowUp/types";
import { fakeCaller } from "../ai/fixtures";

export const HOUR = 60 * 60 * 1000;
export const ME = "soloxsnaps@gmail.com";
export const CLIENT = "sarah@example.com";
/** The inquiry arrives here; every scenario is timed from it. */
export const T0 = Date.parse("2026-12-01T18:00:00Z");
export const SIGNATURE_TEXT = "Chris Solorzano | SoloXSnaps Photography";
export const GOOD_COPY = "Hi Sarah,\n\nJust wanted to follow up and see if you're still interested! Would you prefer 30 minutes or a full hour?";

type Mail = {
  id: string; threadId: string; at: number; from: string; to: string;
  subject: string; labels: string[]; body?: string; headers?: Record<string, string>;
};

export type GmailRequest = { method: string; url: string; body: string | null };

export function createFakeGmail() {
  const mail: Mail[] = [];
  const drafts = new Map<string, { messageId: string; raw: string; threadId: string }>();
  const requests: GmailRequest[] = [];
  let counter = 0;
  let draftCounter = 0;
  let scopeGranted = true;
  let beforeDraftCreate: (() => void) | null = null;

  const meta = (m: Mail) => ({
    id: m.id, threadId: m.threadId, internalDate: String(m.at), labelIds: m.labels,
    payload: {
      headers: [
        { name: "From", value: m.from }, { name: "To", value: m.to }, { name: "Subject", value: m.subject },
        { name: "Message-ID", value: `<${m.id}@mail.example>` },
        ...Object.entries(m.headers ?? {}).map(([name, value]) => ({ name, value })),
      ],
    },
  });
  const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
  const visible = (m: Mail) => !m.labels.includes("TRASH") && !m.labels.includes("SPAM");

  function route(method: string, url: URL, body: string | null): Response {
    const path = url.pathname.replace("/gmail/v1/users/me", "");
    if (method === "GET" && path === "/settings/sendAs") {
      return json({ sendAs: [{ isDefault: true, sendAsEmail: ME, signature: `<div>${SIGNATURE_TEXT}</div>` }] });
    }
    if (method === "GET" && path === "/messages") {
      const address = /from:\(([^)]+)\)/.exec(url.searchParams.get("q") ?? "")?.[1] ?? "";
      const hits = mail.filter((m) => visible(m) && `${m.from} ${m.to}`.toLowerCase().includes(address));
      return json({ messages: hits.map((m) => ({ id: m.id })) });
    }
    const message = /^\/messages\/([^/]+)$/.exec(path);
    if (method === "GET" && message) {
      const found = mail.find((m) => m.id === message[1]);
      if (!found) return json({}, 404);
      if (url.searchParams.get("format") !== "full") return json(meta(found));
      return json({ payload: { mimeType: "text/plain", body: { data: base64UrlEncode(found.body ?? "") } } });
    }
    const thread = /^\/threads\/([^/]+)$/.exec(path);
    if (method === "GET" && thread) return json({ messages: mail.filter((m) => m.threadId === thread[1]).map(meta) });
    if (method === "POST" && path === "/drafts") {
      if (!scopeGranted) return json({ error: { message: "insufficient scope" } }, 403);
      beforeDraftCreate?.();
      const parsed = JSON.parse(body ?? "{}") as { message: { raw: string; threadId: string } };
      const id = `draft-${++draftCounter}`;
      const messageId = `draftmsg-${draftCounter}`;
      drafts.set(id, { messageId, raw: parsed.message.raw, threadId: parsed.message.threadId });
      mail.push({ id: messageId, threadId: parsed.message.threadId, at: Date.now(), from: ME, to: CLIENT, subject: "", labels: ["DRAFT"] });
      return json({ id, message: { id: messageId } });
    }
    const draft = /^\/drafts\/([^/]+)$/.exec(path);
    if (method === "GET" && draft) return drafts.has(draft[1]) ? json({ id: draft[1] }) : json({}, 404);
    return json({ error: "unexpected request" }, 400);
  }

  const fetchImpl = async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const method = init?.method ?? "GET";
    const body = typeof init?.body === "string" ? init.body : null;
    requests.push({ method, url: String(input), body });
    return route(method, new URL(String(input)), body);
  };

  return {
    requests, drafts, mail, fetchImpl,
    add(m: Partial<Mail> & { at: number }): Mail {
      const full: Mail = {
        id: `m${++counter}`, threadId: "thread-reply", from: ME, to: CLIENT,
        subject: "Graduation photos at SFSU", labels: ["SENT"], body: "", ...m,
      };
      mail.push(full);
      return full;
    },
    /** Chris sent the draft from Gmail: it becomes a sent message. */
    sendDraftByHand(draftId: string, at: number) {
      const draft = drafts.get(draftId);
      if (!draft) return;
      drafts.delete(draftId);
      const message = mail.find((m) => m.id === draft.messageId);
      if (message) { message.labels = ["SENT"]; message.at = at; }
    },
    deleteDraftByHand(draftId: string) {
      const draft = drafts.get(draftId);
      drafts.delete(draftId);
      const index = mail.findIndex((m) => m.id === draft?.messageId);
      if (index >= 0) mail.splice(index, 1);
    },
    revokeDraftScope() { scopeGranted = false; },
    onBeforeDraftCreate(hook: () => void) { beforeDraftCreate = hook; },
    writes: () => requests.filter((r) => r.method !== "GET"),
  };
}

export function inquiry(overrides: Partial<FollowUpInquiry> = {}): FollowUpInquiry {
  return {
    id: 101, name: "Sarah Chen", email: CLIENT, phone: null, session_type: "Graduation",
    message: "Hi! I'd love graduation photos at SFSU in May.", date_in_mind: null, preferred_time: null,
    location: null, school: "SFSU", people: null, instagram: null, status: "new",
    created_at: new Date(T0).toISOString(), session_date: null, booking_confirmed: null,
    payment_status: null, deposit_paid_at: null, invoice_sent_at: null, contract_sent_at: null,
    confirmation_sent_at: null, gallery_delivered_at: null, ...overrides,
  };
}

export function createMemoryStore(inquiries: FollowUpInquiry[], settings: Partial<FollowUpSettings> = {}) {
  const rows: FollowUpRow[] = [];
  const state: FollowUpSettings = { enabled: true, enabled_at: new Date(T0 - HOUR).toISOString(), last_run_at: null, last_run_summary: null, ...settings };
  const store: FollowUpStore = {
    getSettings: async () => ({ ...state }),
    saveSettings: async (patch) => { Object.assign(state, patch); },
    listInquiries: async (sinceIso) => inquiries.filter((i) => i.created_at >= sinceIso).map((i) => ({ ...i })),
    getInquiry: async (id) => { const found = inquiries.find((i) => i.id === id); return found ? { ...found } : null; },
    listRows: async () => rows.map((row) => ({ ...row })),
    insertRow: async (row) => {
      // The database's two unique constraints.
      if (rows.some((r) => r.inquiry_id === row.inquiry_id || r.idempotency_key === row.idempotency_key)) return null;
      const full: FollowUpRow = {
        id: `row-${rows.length + 1}`, gmail_draft_id: null, gmail_draft_message_id: null, draft_body: null,
        drafted_at: null, stale_at: null, snoozed_until: null, attempts: 0, claim_token: null, claimed_at: null,
        last_checked_at: null, created_at: "", updated_at: "", ...row,
      };
      rows.push(full);
      return { ...full };
    },
    updateRow: async (id, patch) => { const row = rows.find((r) => r.id === id); if (row) Object.assign(row, patch); },
    claimRow: async (id, token, nowIso, leaseCutoffIso) => {
      const row = rows.find((r) => r.id === id);
      const claimable = row && (row.status === "waiting" || row.status === "needs_review") && !row.gmail_draft_id
        && (!row.claimed_at || row.claimed_at < leaseCutoffIso);
      if (!row || !claimable) return false;
      Object.assign(row, { claim_token: token, claimed_at: nowIso });
      return true;
    },
  };
  return { store, rows, settings: state, inquiries };
}

export type World = ReturnType<typeof createWorld>;

/** One inquiry, Gmail connected, switch on since before the inquiry. */
export function createWorld(options: {
  inquiries?: FollowUpInquiry[]; settings?: Partial<FollowUpSettings>; copy?: string;
} = {}) {
  const gmail = createFakeGmail();
  vi.stubGlobal("fetch", gmail.fetchImpl);
  clearSignatureCache();
  const memory = createMemoryStore(options.inquiries ?? [inquiry()], options.settings);
  const model = fakeCaller(options.copy ?? GOOD_COPY);
  const clock = { now: T0 };
  let tokens = 0;
  const deps: RunDeps = {
    store: memory.store,
    gmail: createGmailFollowUpClient("test-token"),
    account: { email: ME, addresses: [ME] },
    signature: () => fetchGmailSignature("test-token", clock.now),
    writeCopy: async (lead, firstReplyText) => {
      const result = await draftFollowUp({
        firstName: lead.name.split(" ")[0], playbookKey: resolvePlaybookKey(lead.session_type, lead.message),
        inquiryMessage: lead.message ?? "", firstReplyText, rules: [], examplePool: SEED_EXAMPLES,
      }, model);
      return { draft: result.draft, issues: result.issues };
    },
    now: () => clock.now,
    newToken: () => `token-${++tokens}`,
  };
  return { gmail, ...memory, model, clock, deps };
}

/** Decodes a base64url raw message as Gmail would receive it. */
export function decodeRaw(raw: string): string {
  const base64 = raw.replace(/-/g, "+").replace(/_/g, "/");
  return Buffer.from(base64, "base64").toString("utf-8");
}
