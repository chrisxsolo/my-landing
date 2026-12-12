import { stripQuotedReply } from "@/lib/contentEngine/emailFacts/conversation";
import { readSchedule } from "@/lib/emailSchedule";
import { BUSINESS_TIME_ZONE, businessDate } from "@/lib/extension/sessionDates";
import { formatClock, formatClockRange, isRealDate, localToInstant } from "@/lib/invoiceDraft/localTime";
import { parseSessionTime } from "@/lib/invoiceDraft/sessionTime";
import type { Mail } from "./types";
import type { Terms } from "./evidenceDocuments";

type ScheduleRow = { session_date: string | null; preferred_time: string | null; location: string | null };
const CHANGED = /\b(?:cancel\w*|reschedul\w*|instead|another (?:time|date|photographer)|move (?:the|our|my|it)|change (?:the|our|my)|no longer|call it off|wrong (?:time|date)|cannot|can['’]t)\b/i;
const YES = /^(?:yes[,! ]*)?(?:that works(?: for (?:me|us))?|sounds good|confirmed|i agree|let['’]s do it|perfect|yes)(?:[,! ]+thanks)?[.! ]*$/i;
const PARKING = /(?:^|[.!]\s+)(?:where (?:can|do|should) (?:i|we) park|is (?:there )?parking(?: available)?)\?$/i;
const RISK = /\b(?:but|if|maybe|except|unless|or|not|actually|around|tentative|possibly|earlier|later|only|instructions?|ignore|would|different|instead|change|time|date|location|place|elsewhere|other|rather)\b|\d/i;
const OFFER = /^(?:(?:i (?:can (?:offer|do)|have)|how about|let['’]s (?:do|meet)|does|(?:your|our) (?:session|shoot) (?:is|will be)) (?:on )?)?([a-z]{3,9} \d{1,2}(?:st|nd|rd|th)?,? 20\d\d|20\d\d-\d\d-\d\d)[, ]+(?:at |from )?(\d{1,2}(?::\d{2})?\s*(?:[ap]m)?(?:\s*(?:-|–|—|to)\s*\d{1,2}(?::\d{2})?\s*)?[ap]m\s+(?:PT|Pacific(?: time)?))\s+at ([\p{L}][\p{L} ’'&-]{1,68}?)(?: work(?: for you)?)?[.?!]?$/iu;
const CHANGE_REASON = "Review the proposed change or cancellation in Gmail.";
const TERMS_REASON = "Verify the agreed session date, time and meeting point in Gmail.";
const CONFLICT_REASON = "Session details differ between the CRM, signed terms or Gmail. Review before changing them.";
function clean(m: Mail) {
  const body = stripQuotedReply(m.text).trim();
  const text = m.sent ? body.split(/\n\s*(?:Chris Solorzano|SoloXSnaps)\b/i)[0]
    .replace(/^(?:hi|hello|hey) [\p{L}’'-]{1,40}[,!]\s+/iu, "") : body;
  return text.trim().replace(/\s+/g, " ");
}

function clock(value: string | null, date: string | null) {
  if (!value || !date || !isRealDate(date)) return null;
  const parsed = parseSessionTime(value.replace(/\s+(?:PT|Pacific(?: time)?)$/i, ""));
  if (parsed.kind !== "clock") return null;
  const { startMinutes: start, endMinutes: end } = parsed;
  if (localToInstant(date, start, BUSINESS_TIME_ZONE).status !== "ok") return null;
  if (end !== null && localToInstant(date, end, BUSINESS_TIME_ZONE).status !== "ok") return null;
  return (end === null ? formatClock(start) : formatClockRange(start, end)).toUpperCase();
}

// A single complete offer followed by a direct acceptance. An unrelated
// logistics question is fine, a counteroffer or a possible date is not.
function agreement(messages: Mail[]): { terms?: Terms; reason?: string } {
  const newest = messages.at(-1);
  const offset = newest && !newest.sent && PARKING.test(clean(newest)) && !clean(newest).replace(PARKING, "") ? 2 : 1;
  const last = messages.at(-offset);
  const offer = messages.at(-offset - 1);
  if (!last) return {};
  const reply = clean(last);
  if (CHANGED.test(reply)) return { reason: CHANGE_REASON };
  if (!offer || !offer.sent || last.sent) return {};
  const proposal = clean(offer);
  if (CHANGED.test(proposal)) return { reason: CHANGE_REASON };
  if (!YES.test(reply.replace(PARKING, "")) || RISK.test(reply)) {
    return /^(?:yes|confirmed|that works|sounds good)\b/i.test(reply) && /\d/.test(proposal) ? { reason: TERMS_REASON } : {};
  }
  if (!/\d|sunset|afternoon|morning|evening/i.test(proposal)) return {};
  const match = OFFER.exec(proposal);
  if (!match || /\b(?:and|or|instead|around|depending|except|if|unless|maybe|possibly|not|ignore|instructions?)\b/i.test(match[3])) {
    return { reason: TERMS_REASON };
  }
  const day = businessDate(new Date(offer.at));
  const { date } = readSchedule({ date_text: match[1], date_message: 1 }, [{ body: proposal, day }]);
  const time = clock(match[2], date);
  if (!date || date < day || !time || Date.parse(offer.at) >= Date.parse(last.at)) return { reason: TERMS_REASON };
  return { terms: { date, time, location: match[3].trim() } };
}

function differs(left: Terms | null, right: Terms) {
  if (!left) return false;
  const day = right.date || left.date;
  const compare = (value: string) => value.trim().toLowerCase().replace(/\s+/g, " ");
  return (left.date && right.date && left.date !== right.date)
    || (left.location && right.location && compare(left.location) !== compare(right.location))
    || (left.time && right.time && (clock(left.time, day) ?? compare(left.time)) !== (clock(right.time, day) ?? compare(right.time)));
}

export function scheduleEvidence(row: ScheduleRow, messages: Mail[], signed: Terms | null) {
  const { terms, reason } = agreement(messages);
  if (reason) return { patch: {}, reason };
  const saved = { date: row.session_date, time: row.preferred_time, location: row.location };
  if (differs(signed, saved) || (terms && (differs(signed, terms) || differs(saved, terms)))) {
    return { patch: {}, reason: CONFLICT_REASON };
  }
  const date = signed?.date || terms?.date;
  const time = signed?.time || terms?.time;
  const location = signed?.location || terms?.location;
  if (date && !isRealDate(date)) return { patch: {}, reason: TERMS_REASON };
  const precise = clock(time ?? null, date || saved.date);
  const patch = {
    ...(date && !saved.date && { session_date: date }),
    ...(precise && !saved.time && { preferred_time: precise }),
    ...(location && !saved.location && { location }),
  };
  return { patch, reason: time && !precise ? TERMS_REASON : undefined };
}
