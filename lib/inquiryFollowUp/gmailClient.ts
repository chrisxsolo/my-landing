// ─────────────────────────────────────────────────────────────────────────────
// The only Gmail access the follow-up worker has.
//
// Every request goes through gmailRequest(), which allows GET anywhere and
// POST to exactly one path: users/me/drafts (create a draft). Anything else —
// messages/send, drafts/send, modify, trash, delete — throws before a network
// call is made. The worker cannot send mail or mark mail read even by mistake.
//
// Reads are metadata only, except the body of Chris's OWN first reply, which
// the copy generator needs to find the open question.
// ─────────────────────────────────────────────────────────────────────────────

import { extractEmailText, type GmailMimePart } from "@/lib/gmailBodyText";
import { normalizeEmail } from "@/lib/inquiryReconcile";
import type { GmailMeta } from "./evidence";

const GMAIL_API = "https://gmail.googleapis.com/gmail/v1/users/me";
const DRAFTS_PATH = "/drafts";
const META_HEADERS = ["From", "To", "Cc", "Subject", "Message-ID", "Auto-Submitted", "X-Autoreply", "X-Autorespond", "Precedence", "X-Failed-Recipients"];
const META_QUERY = `format=metadata&${META_HEADERS.map((h) => `metadataHeaders=${h}`).join("&")}`;
const MAX_MESSAGES = 50;
const META_CONCURRENCY = 10;
const FIRST_REPLY_MAX_CHARS = 4000;
/** The scopes that allow users.drafts.create. gmail.send alone does not. */
const DRAFT_SCOPES = ["https://www.googleapis.com/auth/gmail.compose", "https://www.googleapis.com/auth/gmail.modify", "https://mail.google.com/"];

export class GmailRequestRefused extends Error {}
export class GmailDraftScopeMissing extends Error {}

/** True only for the requests this worker is allowed to make. */
export function isAllowedGmailRequest(method: string, path: string): boolean {
  const bare = path.split("?")[0];
  if (/send/i.test(bare)) return false;
  if (method === "GET") return true;
  return method === "POST" && bare === DRAFTS_PATH;
}

async function gmailRequest(auth: string, method: "GET" | "POST", path: string, body?: unknown): Promise<Response> {
  if (!isAllowedGmailRequest(method, path)) {
    throw new GmailRequestRefused(`Follow-up worker refused ${method} ${path.split("?")[0]}`);
  }
  return fetch(`${GMAIL_API}${path}`, {
    method,
    redirect: "error",
    signal: AbortSignal.timeout(10000),
    headers: { Authorization: auth, ...(body ? { "Content-Type": "application/json" } : {}) },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
}

export type GmailFollowUpClient = {
  /** Metadata for every message exchanged with the address, drafts included. */
  listClientMessages(email: string): Promise<GmailMeta[]>;
  threadMessages(threadId: string): Promise<GmailMeta[]>;
  /** Plain text of one message. Used on Chris's own first reply only. */
  messageText(messageId: string): Promise<string>;
  /** Creates a DRAFT in the thread. Never sends. */
  createDraft(raw: string, threadId: string): Promise<{ draftId: string; messageId: string }>;
  draftExists(draftId: string): Promise<boolean>;
};

async function fetchMetas(auth: string, ids: string[]): Promise<GmailMeta[]> {
  const metas: GmailMeta[] = [];
  for (let i = 0; i < ids.length; i += META_CONCURRENCY) {
    const batch = await Promise.all(ids.slice(i, i + META_CONCURRENCY).map(async (id) => {
      const res = await gmailRequest(auth, "GET", `/messages/${id}?${META_QUERY}`);
      // A dropped lookup must fail the inquiry: deciding on a partial thread
      // could miss the client's reply.
      if (!res.ok) throw new Error(`Gmail message lookup failed (${res.status})`);
      return await res.json() as GmailMeta;
    }));
    metas.push(...batch);
  }
  return metas;
}

export function createGmailFollowUpClient(accessToken: string): GmailFollowUpClient {
  const auth = `Bearer ${accessToken}`;
  return {
    async listClientMessages(email) {
      const address = normalizeEmail(email);
      const query = `from:(${address}) OR to:(${address}) OR cc:(${address}) OR bcc:(${address})`;
      const res = await gmailRequest(auth, "GET", `/messages?q=${encodeURIComponent(query)}&maxResults=${MAX_MESSAGES}`);
      if (!res.ok) throw new Error(`Gmail message search failed (${res.status})`);
      const json = await res.json() as { messages?: { id: string }[] };
      return fetchMetas(auth, (json.messages ?? []).map((m) => m.id));
    },
    async threadMessages(threadId) {
      const res = await gmailRequest(auth, "GET", `/threads/${threadId}?${META_QUERY}`);
      if (!res.ok) throw new Error(`Gmail thread lookup failed (${res.status})`);
      const json = await res.json() as { messages?: GmailMeta[] };
      return json.messages ?? [];
    },
    async messageText(messageId) {
      const res = await gmailRequest(auth, "GET", `/messages/${messageId}?format=full`);
      if (!res.ok) throw new Error(`Gmail message read failed (${res.status})`);
      const json = await res.json() as { payload?: GmailMimePart };
      return extractEmailText(json.payload, FIRST_REPLY_MAX_CHARS);
    },
    async createDraft(raw, threadId) {
      const res = await gmailRequest(auth, "POST", DRAFTS_PATH, { message: { raw, threadId } });
      if (res.status === 403) throw new GmailDraftScopeMissing("Gmail is connected without permission to create drafts.");
      if (!res.ok) throw new Error(`Gmail draft create failed (${res.status})`);
      const json = await res.json() as { id?: string; message?: { id?: string } };
      if (!json.id || !json.message?.id) throw new Error("Gmail draft create returned no id");
      return { draftId: json.id, messageId: json.message.id };
    },
    async draftExists(draftId) {
      const res = await gmailRequest(auth, "GET", `${DRAFTS_PATH}/${draftId}?format=minimal`);
      if (res.status === 404) return false;
      if (!res.ok) throw new Error(`Gmail draft lookup failed (${res.status})`);
      return true;
    },
  };
}

/**
 * Whether the connected token may create drafts. Asked of Google's own
 * tokeninfo endpoint; the token travels in the POST body, never in a URL.
 */
export async function canCreateDrafts(accessToken: string): Promise<boolean> {
  try {
    const res = await fetch("https://oauth2.googleapis.com/tokeninfo", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ access_token: accessToken }),
    });
    if (!res.ok) return false;
    const json = await res.json() as { scope?: string };
    const granted = (json.scope ?? "").split(/\s+/);
    return DRAFT_SCOPES.some((scope) => granted.includes(scope));
  } catch (error) {
    console.error("[follow-up] scope check failed:", error);
    return false;
  }
}

/** Opens the conversation in Gmail, where the draft sits at the bottom. */
export function gmailThreadUrl(accountEmail: string, threadId: string): string {
  return `https://mail.google.com/mail/?authuser=${encodeURIComponent(accountEmail)}#all/${encodeURIComponent(threadId)}`;
}
