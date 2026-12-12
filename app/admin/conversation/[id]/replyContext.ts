import type { GmailMessage } from "@/app/api/gmail/thread/route";
import { assessReply, newMailText, replyThread } from "@/lib/ai/replyBrief";
import { fmtDate } from "./helpers";

export function getReplyContext(
  messages: GmailMessage[], bodies: Record<string, string>, known: boolean, client: string,
) {
  const history = messages.map(m => ({
    threadId: m.threadId, timestamp: m.timestamp, fromMe: m.isMe,
    body: bodies[m.id] || m.snippet,
  }));
  const active = replyThread(history);
  const last = active.at(-1);
  const complete = known && messages.every(m => Boolean(bodies[m.id]?.trim()));
  const text = active.map(m => {
    const author = m.fromMe ? "You (Chris)" : client;
    return "[" + fmtDate(Number(m.timestamp)) + "] " + author + ":\n" + newMailText(m.body).slice(0, 800);
  }).join("\n\n---\n\n");
  return {
    brief: { ...assessReply(active), complete, count: active.length },
    payload: {
      thread_context: text || null,
      thread_loaded: complete,
      // Keep cross-thread evidence for pricing and paperwork checks.
      thread_messages: history.map(m => ({ ...m, body: newMailText(m.body) })),
      latest_message_body: last ? newMailText(last.body) : null,
      latest_message_from: last ? (last.fromMe ? "me" : "client") : null,
    },
  };
}

export type ConversationBrief = ReturnType<typeof getReplyContext>["brief"];

export const replyLabels = {
  reply: "Needs reply",
  waiting: "Waiting on client",
  follow_up: "Follow-up due",
  acknowledged: "Acknowledged",
  sent: "You replied",
  review: "Review thread",
};
