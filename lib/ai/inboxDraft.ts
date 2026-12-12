import { PT } from "@/lib/pacific";
import { getValidTokens } from "@/lib/gmailTokens";
import { extractEmailText, type GmailMimePart } from "@/lib/gmailBodyText";
import { hasExcludedLabel, parseSenderAddress } from "@/lib/gmailSyncHelpers";
import { newMailText } from "./replyBrief";

type Selector = { threadId: string; messageId: string };
type Mail = {
  id: string; internalDate: string; labelIds?: string[];
  payload?: GmailMimePart & { headers?: { name: string; value: string }[] };
};
const GMAIL_ID = /^[a-z0-9_-]{1,128}$/i;
const HISTORY_LIMIT = 12;
const BODY_LIMIT = 4000;

function isSelector(value: unknown): value is Selector {
  if (!value || typeof value !== "object") return false;
  const { threadId, messageId } = value as Partial<Selector>;
  return typeof threadId === "string" && GMAIL_ID.test(threadId)
    && typeof messageId === "string" && GMAIL_ID.test(messageId);
}

function sender(m: Mail) {
  return parseSenderAddress(m.payload?.headers?.find(h => h.name.toLowerCase() === "from")?.value ?? "");
}

function toContext(inbox: Selector, messages: Mail[], client: string, owner: string) {
  const ordered = messages.filter(m => !hasExcludedLabel(m))
    .sort((a, b) => Number(a.internalDate) - Number(b.internalDate));
  const last = ordered.at(-1);
  const mine = (m: Mail) => m.labelIds?.includes("SENT") || sender(m) === owner;
  if (!last || last.id !== inbox.messageId || mine(last) || sender(last) !== client) {
    return { status: 409, error: "The conversation changed. Refresh the inbox before drafting." } as const;
  }

  const subject = last.payload?.headers?.find(h => h.name.toLowerCase() === "subject")?.value.slice(0, 300);
  const relevant = ordered.filter(m => mine(m) || sender(m) === client);
  const history = relevant.slice(-HISTORY_LIMIT).map(m => ({
    threadId: inbox.threadId, timestamp: Number(m.internalDate), fromMe: mine(m),
    body: newMailText(extractEmailText(m.payload, BODY_LIMIT)),
  }));
  const latest = history.at(-1)?.body;
  if (!latest) return { status: 422, error: "No readable new text. Review the email in Gmail." } as const;

  return {
    thread_messages: history,
    thread_loaded: relevant.length === history.length && history.every(m => m.body && m.body.length < BODY_LIMIT),
    message: [subject, latest].filter(Boolean).join("\n"),
    thread_context: (subject ? "Subject: " + subject + "\n" : "") + history.map(m => "[" + new Date(m.timestamp).toLocaleString("en-US", { timeZone: PT, timeZoneName: "short" }) + "] "
      + (m.fromMe ? "Chris" : "Client") + ":\n" + m.body.slice(0, 1000)).join("\n\n"),
    latest_message_body: latest,
    latest_message_from: "client",
  };
}

/** Use only the thread selected on the dashboard, even for repeat clients. */
export async function inboxDraftContext(inbox: unknown, email: string) {
  if (!isSelector(inbox)) return { status: 400, error: "Invalid inbox selection." } as const;
  const unavailable = { status: 502, error: "Could not load this Gmail conversation. Refresh and retry." } as const;
  try {
    const tokens = await getValidTokens();
    if (!tokens) return { status: 409, error: "Reconnect Gmail before drafting." } as const;
    const response = await fetch(
      "https://gmail.googleapis.com/gmail/v1/users/me/threads/" + inbox.threadId + "?format=full",
      { headers: { Authorization: "Bearer " + tokens.access_token }, cache: "no-store" },
    );
    if (!response.ok) return unavailable;
    const { messages } = await response.json() as { messages?: Mail[] };
    return toContext(inbox, messages ?? [], email.trim().toLowerCase(), tokens.email.toLowerCase());
  } catch (error) {
    console.error("Gmail draft context unavailable", error instanceof Error ? error.name : "unknown");
    return unavailable;
  }
}
