import { stripQuotedReply } from "@/lib/contentEngine/emailFacts/conversation";
import type { ThreadMessage } from "./threadDigest";

export type ReplyStatus = "reply" | "waiting" | "follow_up" | "acknowledged" | "sent" | "review";
export type ReplyBrief = { status: ReplyStatus; questions: string[] };

const THANKS = /^(?:thanks(?: so much| a lot| again)?|thank you(?: so much| very much)?|got it|much appreciated|you too)[.! ,👍🙏]*$/iu;
const PROMISE = /\b(?:i|we)(?:['’]ll| will)\s+(?:send|share|check|confirm|follow up|look into|get back|let you know|email|update)\b/i;
const REQUEST = /\b(?:let me know|please (?:send|confirm|choose|share)|get back to me)\b/i;
const WITHDRAW_PREVIOUS = /^(?:please\s+)?(?:ignore|disregard)\s+(?:my|the)\s+(?:last|previous)\s+(?:email|message)(?:[.!,\s]|$)/i;
const RESOLVED = /^(?:never ?mind[,.! ]+)?(?:i|we)\s+(?:figured it out|found the answer|got it sorted)[.! ,]*(?:thanks|thank you)?[.! ]*$/i;
const MAX_QUESTIONS = 5;

/** Replies are sent to the latest Gmail thread. Legacy callers have a single unkeyed thread. */
export function replyThread(messages: readonly ThreadMessage[]) {
  const sorted = [...messages].sort((a, b) => +new Date(a.timestamp) - +new Date(b.timestamp));
  const id = sorted.at(-1)?.threadId;
  return sorted.filter(m => m.threadId === id);
}

export function newMailText(body: string) {
  // The general extractor falls back to raw mail when the entire body was quoted.
  const text = stripQuotedReply(body);
  return /^(?:>|on .{0,200} wrote:|--+ ?(?:forwarded|original) message|from: .+\nsent:)/i.test(text) ? "" : text;
}

const INDIRECT_REQUEST = /\b(?:please|(?:i|we)(?:['’]d like| (?:(?:also )?would like|(?:just )?want|need)) to|if (?:you|we) (?:can|could)) (?:also )?(?:confirm|update|change|correct|fix|resend|send|share|add|remove|check|move|reschedule|let me know|book)\b/i;

function courtesy(text: string) {
  const body = text.replace(/^(?:hi|hey|hello) chris[!,.\s]+/i, "").replace(/\s+/g, " ").trim();
  const parts = body.split(/(?<=[.!])\s+/);
  return parts.every(s => THANKS.test(s) ||
    /^(?:sounds great|thanks for the reminder|thanks for confirming (?:that )?you received (?:the|my|our) (?:1st payment|first payment|deposit|retainer)|(?:i['’]m |we['’]re )?looking forward to it(?: as well| too)?|see you tomorrow|thank you, [\p{L}'’-]+)[.! ]*$/iu.test(s));
}

function questionsIn(text: string) {
  return text.split(/(?<=[.!?])\s+|\n/)
    .map(s => s.trim())
    .filter(s => (s.endsWith("?") || INDIRECT_REQUEST.test(s)) && s.length > 1)
    .map(s => s.slice(0, 400));
}

function outgoingStatus(body: string): ReplyStatus {
  if (PROMISE.test(body) && !/\b(?:once|if|after|when)\b/i.test(body)) return "follow_up";
  return body.includes("?") || REQUEST.test(body) ? "waiting" : "sent";
}

/** An explicit send closes the previous turn. A second inbound email does not. */
export function assessReply(messages: readonly ThreadMessage[]): ReplyBrief {
  const thread = replyThread(messages);
  const latest = thread.at(-1);
  if (!latest) return { status: "review", questions: [] };
  const text = newMailText(latest.body);
  if (!text) return { status: "review", questions: [] };
  if (latest.fromMe) return { status: outgoingStatus(text), questions: [] };

  const lastSend = thread.map(m => m.fromMe).lastIndexOf(true);
  const incoming = thread.slice(lastSend + 1).map(m => newMailText(m.body));
  // A retraction of the last email only supersedes that email.
  const turn = incoming.filter((_, i) => {
    const next = incoming[i + 1] ?? "";
    return !WITHDRAW_PREVIOUS.test(next) && !RESOLVED.test(next);
  });
  const questions = [...new Set(turn.flatMap(questionsIn))].slice(-MAX_QUESTIONS);
  if (questions.length) return { status: "reply", questions };
  if (turn.every(t => courtesy(t) || RESOLVED.test(t) || !t.replace(WITHDRAW_PREVIOUS, "").trim())) {
    const previous = thread[lastSend];
    if (previous && outgoingStatus(newMailText(previous.body)) === "follow_up") {
      return { status: "follow_up", questions };
    }
    return { status: "acknowledged", questions };
  }
  if (PROMISE.test(text) && !REQUEST.test(text) && turn.slice(0, -1).every(t => courtesy(t))) {
    return { status: "waiting", questions };
  }
  return { status: "reply", questions };
}
