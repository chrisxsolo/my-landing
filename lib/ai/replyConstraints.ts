import type { ThreadDigest } from "./threadDigest";

const NEW_DATES = /\b(?:available|availability|openings?|open dates?|other dates?|new (?:requested )?date|different (?:day|date)|reschedul\w*|move (?:our|the) session|change the date|what dates?|are you free)\b/i;
const EXISTING_SESSION = /\b(?:rush preview|add[- ]?on|add (?:the|a)|our session|reminder|parking|contract|invoice|deposit|meeting point|see you|outfits?|turnaround|gallery|looking forward)\b/i;
const PAYMENT = /\b(?:pay|payment|deposit|retainer|balance)\b/i;
const DELAY = /\b(?:later|delay\w*|paycheck|extension|waive\w*|wait until|next week|tomorrow|instead|(?:on|by|until|after) (?:the )?(?:\d|mon|tue|wed|thu|fri|sat|sun))|\b(?:hold|reserve) .{0,30}without/i;

export function replyConstraints(digest: ThreadDigest, sessionDate: string | null, latest: string) {
  const turn = [latest, ...digest.openQuestions].join("\n");
  const discussed = digest.datesDiscussed.length > 0 && digest.messageCount > 1;
  const keepSchedule = !NEW_DATES.test(turn) && (!!sessionDate || (discussed && EXISTING_SESSION.test(turn)));
  const keepQuote = digest.quotedPrices.length > 0 && /\$\s*\d/.test(turn) &&
    !/\b(?:new quote|updated price|how much|current rates?)\b/i.test(turn);
  const paymentReview = PAYMENT.test(turn) && DELAY.test(turn);
  return { keepSchedule, keepQuote, paymentReview };
}

export function grantsPaymentException(draft: string) {
  const statements = draft.replace(/\byes or no\b/gi, "");
  return /\b(?:yes|sure|absolutely|of course|no (?:problem|worries|rush)|take your time|fine|works|okay|ok|totally fine|go ahead|that['’]s (?:great|perfect)|feel free|you (?:can|may)|happy to (?:wait|hold)|(?:i|we)['’]ll (?:hold|reserve)|whenever|waived)\b/i.test(statements);
}
