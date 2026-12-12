import { createHash } from "node:crypto";
import { z } from "zod";
import { bookingQuery, orderMessages, toLabelledMessage } from "@/lib/extension/emailThread";
import { normalizeEmail } from "@/lib/inquiryReconcile";
import { getValidTokens, type GmailTokens } from "@/lib/gmailTokens";
import { assess } from "./evidence";
import type { Inquiry, Source } from "./model";
import { block } from "./pricing";

const root = "https://gmail.googleapis.com/gmail/v1/users/me/";
export type Raw = Parameters<typeof toLabelledMessage>[0];
type Part = NonNullable<Raw["payload"]> & { filename?: string; parts?: Part[] };
function clean(part: Part): Part {
  if (part.filename || part.mimeType?.startsWith("message/")) return {};
  return { ...part, parts: part.parts?.map(clean) };
}
export function label(raw: Raw, email: string, owner: string) {
  const headers = raw.payload?.headers ?? [];
  const header = (key: string) => headers.find((h) => h.name.toLowerCase() === key)?.value ?? "";
  if (raw.labelIds?.some((v) => ["TRASH", "SPAM", "DRAFT"].includes(v))) return [];
  const m = toLabelledMessage({ ...raw, snippet: "", payload: clean(raw.payload ?? {}) }, email, [owner]);
  const direct = m && (m.direction === "client" ? owner : email);
  const trustworthy =
    m &&
    m.direction !== "other" &&
    normalizeEmail(header("to")) === direct &&
    (m.direction === "photographer") === Boolean(raw.labelIds?.includes("SENT")) &&
    !header("cc") &&
    !header("bcc") &&
    !header("auto-submitted") &&
    !header("list-id") &&
    !/^(?:fw|fwd):/i.test(header("subject")) &&
    !/[,;]/.test(header("to")) &&
    !/forwarded message/i.test(m.body);
  if (!trustworthy)
    return [
      {
        id: raw.id,
        threadId: raw.threadId ?? raw.id,
        at: new Date(Number(raw.internalDate)).toISOString(),
        direction: "other" as const,
        body: "Unverified message. Check Gmail.",
        truncated: true,
      },
    ];
  return [m];
}

async function read<T>(tokens: GmailTokens, path: string, allowExpired = false): Promise<T | null> {
  const response = await fetch(root + path, {
    headers: { Authorization: "Bearer " + tokens.access_token },
    cache: "no-store",
    signal: AbortSignal.timeout(9000),
  });
  if (allowExpired && response.status === 404) return null;
  if (!response.ok) block("Gmail could not be checked. Sync again before approval.");
  return response.json();
}

export async function scan(person: Inquiry, previous?: Source | null, sent?: string | null): Promise<Source> {
  const tokens = await getValidTokens();
  if (!tokens) block("Connect Gmail in Inquiries or prepare manually.");
  const email = z.email().parse(person.email.trim().toLowerCase());
  const account = tokens.email.toLowerCase();
  if (!account || email === account) block("Use the isolated practice workflow for the studio inbox.");
  if (previous?.cursor && previous.account === account && previous.email === email) {
    const delta = await read<{ historyId: string; history?: unknown[]; nextPageToken?: string }>(
      tokens,
      "history?maxResults=1&startHistoryId=" + encodeURIComponent(previous.cursor),
      true,
    );
    if (delta?.historyId && !delta.history?.length && !delta.nextPageToken) return { ...previous, cursor: delta.historyId };
  }
  return scanMailbox(person, account, async <T>(path: string) => {
    const value = await read<T>(tokens, path.slice(1));
    if (!value) block("Gmail response missing.");
    return value;
  }, sent, previous);
}

// An inbox scan always revalidates full headers. Only manual sync may reuse a prior hash.
export async function scanMailbox(person: Inquiry, account: string, reader: <T>(path: string) => Promise<T>,
  sent?: string | null, previous?: Source | null, verify?: (messages: Raw[]) => void): Promise<Source> {
  const email = z.email().parse(person.email.trim().toLowerCase());
  if (email === account) block("Use the isolated practice workflow for the studio inbox.");
  // Capture before search so mail arriving during a rescan cannot fall through the cursor.
  const profile = await reader<{ historyId: string; emailAddress: string }>("/profile");
  if (!profile?.historyId || profile.emailAddress.toLowerCase() !== account) block("Verify the connected Gmail account.");
  const q = bookingQuery(email, { after: person.created_at, before: null });
  const list = await reader<{ messages?: { id: string }[]; nextPageToken?: string }>("/messages?maxResults=25&q=" + encodeURIComponent(q));
  const ids = [...new Set(list?.messages?.map((m) => m.id) ?? [])].filter((id) => id !== sent).sort();
  const hash = createHash("sha256")
    .update(JSON.stringify([email, account, ids, Boolean(list?.nextPageToken)]))
    .digest("hex");
  if (previous?.hash === hash) return { ...previous, cursor: profile.historyId };
  const raw = await Promise.all(ids.map((id) => reader<Raw>("/messages/" + encodeURIComponent(id) + "?format=full")));
  verify?.(raw);
  const messages = orderMessages(raw.flatMap((m, i) => (m && m.id === ids[i] ? label(m, email, account) : block("Gmail message mismatch."))));
  const result = assess(messages);
  const coverage = list?.nextPageToken ? { status: "review" as const, reason: "Long conversation. Verify all terms in Gmail." } : {};
  return { ...result, ...coverage, hash, cursor: profile.historyId, email, account };
}

export const messageId = (intent: string) => "booking-" + intent + "@soloxsnaps.com";
export async function sentMatch(intent: string, recipient: string) {
  const tokens = await getValidTokens();
  if (!tokens) block("Connect Gmail before checking Sent.");
  const id = messageId(intent);
  const result = await read<{ messages?: { id: string }[] }>(
    tokens,
    "messages?maxResults=2&q=" + encodeURIComponent("in:sent rfc822msgid:<" + id + ">"),
  );
  if (result?.messages?.length !== 1) block("No unique match. Check Gmail Sent manually. Delivery stays on hold.");
  const message = await read<Raw>(
    tokens,
    "messages/" + result.messages[0].id + "?format=metadata&metadataHeaders=Message-ID&metadataHeaders=To",
  );
  const headers = message?.payload?.headers ?? [];
  if (
    !message?.labelIds?.includes("SENT") ||
    !headers.some((h) => h.name.toLowerCase() === "message-id" && h.value === "<" + id + ">") ||
    !headers.some((h) => h.name.toLowerCase() === "to" && normalizeEmail(h.value) === recipient)
  )
    block("Gmail did not confirm this delivery.");
  return message.id;
}
