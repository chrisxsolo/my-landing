import { orderMessages, type LabelledMessage } from "@/lib/extension/emailThread";
import { businessDate, parseLooseDate } from "@/lib/extension/sessionDates";
import { addCalendarDays } from "@/lib/invoices/deadlinePresets";
import { parseMoneyToCents } from "@/lib/invoices/money";
import { parseSessionTime } from "@/lib/invoiceDraft/sessionTime";
import { clockOf } from "@/lib/invoiceDraft/localTime";
import { BUNDLE_PACKAGES } from "@/lib/bookingBundles/catalog";
import { KNOWN_PLACES } from "@/lib/locations/places";
import type { Assessment } from "./model";

const acceptance = /^(?:yes[,! ]*)?(?:that works(?: for me)?|sounds good|confirmed|i agree|let['’]s do it|perfect|yes)(?:[,! ]+thanks)?[.! ]*$/i;
const risky =
  /\?|\b(maybe|either|might|tentative|or|instead|possibly|around|ignore|instructions?|forwarded|payment|discount|rush|check|refund|group|another|additional time|reschedule|change|cancel|not|except|actually|can['’]t)\b/i;
const datePattern = /\b(?:20\d\d-\d\d-\d\d|[a-z]{3,9} \d{1,2}(?:st|nd|rd|th)?,? 20\d\d|tomorrow|today)\b/i;
const timePattern = /\b\d{1,2}(?::\d\d)?\s*[ap]m\s+(?:PT|Pacific(?: time)?)\b/i;
const servicePattern =
  /\b(?:(\d+)[- ](?:min(?:ute)?s?)\s+)?(graduation|grad|proposal|couples|maternity|family)(?: photography)?(?: session)?\b/i;
const venues = [
  "SJSU",
  "San Jose State University",
  "Stanford University",
  "Santa Clara University",
  "UC Berkeley",
  "San Francisco",
  ...KNOWN_PLACES.map((p) => p.name),
].sort((a, b) => b.length - a.length);

function proposal(message: LabelledMessage) {
  const body = message.body
    .replace(/^(?:hi|hello|hey) [a-z]{2,25}!,?\s+/i, "")
    .replace(/^(?:hi|hello|hey) [a-z]{2,25},\s+/i, "")
    .replace(/\n(?:thanks|best|cheers),?\s*\n[a-z ]+$/i, "")
    .replace(/\s+/g, " ")
    .trim();
  if (risky.test(body) || body.length > 220) return;
  const dateText = body.match(datePattern)?.[0];
  const timeText = body.match(timePattern)?.[0];
  const service = body.match(servicePattern);
  const location = venues.find((v) => body.toLowerCase().includes(v.toLowerCase()));
  if (!dateText || !timeText || !service || !location) return;
  const day = businessDate(new Date(message.at));
  const date = /^to(day|morrow)$/i.test(dateText) ? addCalendarDays(day, /^tomorrow$/i.test(dateText) ? 1 : 0) : parseLooseDate(dateText, day);
  const clock = parseSessionTime(timeText.replace(/\s+(PT|Pacific.*)$/i, ""));
  const type = service[2].toLowerCase().replace(/^grad$/, "graduation");
  const packages = BUNDLE_PACKAGES.filter((p) => p.service === type && (type === "proposal" ? !service[1] : p.duration === Number(service[1])));
  if (!date || clock.kind !== "clock" || packages.length !== 1) return;
  const amount = body.match(/(?:total(?: of)?[: ]+)?\$\d+(?:\.\d{2})?/i)?.[0];
  const outfit = body.match(/\b(?:an? |one )?(?:extra|additional) outfit\b/i)?.[0];
  // Consume only recognized terms. A second option, different zone or unpriced promise leaves a residue.
  const rest = body
    .replace(dateText, "")
    .replace(timeText, "")
    .replace(service[0], "")
    .replace(new RegExp(location.replace(/[.*+?^$()|[\]\\]/g, "\\$&"), "i"), "")
    .replace(amount ?? "", "")
    .replace(outfit ?? "", "")
    .replace(/\b(?:on|at|with|for|the|a|confirming|confirmed|your|our|is|and|book|let['’]s)\b/gi, "")
    .replace(/[.,!:\s-]/g, "");
  if (rest) return;
  const quoted = parseMoneyToCents(amount?.slice(amount.indexOf("$"))) ?? undefined;
  if (amount && quoted === undefined) return;
  const extras: Record<string, number> = outfit ? { extraOutfit: 1 } : {};
  return { candidate: { date, time: clockOf(clock.startMinutes), packageKey: packages[0].key, location, extras }, quoted };
}

export function assess(messages: LabelledMessage[]): Assessment {
  const ordered = orderMessages(messages);
  const reply = ordered.at(-1);
  const offer = ordered.at(-2);
  const evidence = ordered.slice(-2).map(({ id, threadId, at, direction, body }) => ({
    id,
    threadId,
    at,
    direction,
    excerpt: /\b(?:password|routing|account number|zelle|venmo|verification code)\b|\d{8,}/i.test(body)
      ? "Sensitive details omitted. Check Gmail."
      : body.slice(0, 220),
  }));
  const latest = ordered.at(-1)?.body ?? "";
  if (/\b(cancel(?:led)?|decline|no longer|call it off)\b/i.test(latest)) return { status: "cancelled", evidence };
  if (/\b(change|move|reschedule|instead|actually)\b/i.test(latest)) return { status: "changed", evidence };
  const parsed = offer && proposal(offer);
  if (!offer && reply) return { status: "proposed", evidence, ...proposal(reply) };
  if (!offer || !parsed || !reply || !acceptance.test(reply.body.trim())) return { status: "proposed", evidence, ...parsed };
  if (
    reply.threadId !== offer.threadId ||
    reply.direction === offer.direction ||
    offer.at >= reply.at ||
    ordered.some((m) => m.direction === "other" || m.truncated) ||
    ordered.slice(0, -2).some((m) => risky.test(m.body) || /[$\d]/.test(m.body))
  )
    return { status: "review", evidence, ...parsed, reason: "Check other terms, senders and prior offers." };
  return { status: "agreed", evidence, ...parsed };
}
