import { z } from "zod";
import { flags, type Assessment, type Approval } from "@/lib/bookingApprovals/model";
import { localToInstant } from "@/lib/invoiceDraft/localTime";
import { BUSINESS_TIME_ZONE } from "@/lib/extension/sessionDates";

export { roles } from "./registry";
export const modes = ["off", "shadow", "review", "prepare"] as const;
export type Mode = typeof modes[number];

export function handoffMode(): Mode {
  const policy = flags();
  if (process.env.CRM_ORCHESTRATION_ENABLED !== "true" || process.env.INBOX_LIVE_APPROVED !== "true" || !policy.enabled) return "off";
  if (policy.shadow) return "shadow";
  return policy.auto && policy.gallery ? "prepare" : "review";
}

export function permittedMode(queued: Mode) {
  return modes[Math.min(modes.indexOf(queued), modes.indexOf(handoffMode()))];
}

const status = z.enum(["explicit", "derived", "missing", "conflicting"]);
const message = z.string().regex(/^[a-f0-9]{1,40}$/i).optional();
const comparable = ["date", "time", "location", "packageKey", "extras", "price"] as const;
const decision = z.strictObject({
  version: z.literal(1), method: z.enum(["deterministic","model_assisted"]),
  agreement: z.enum(["agreed", "proposed", "review", "changed", "cancelled", "manual"]),
  offer: message, acceptance: message,
  differences: z.array(z.enum(comparable)).max(comparable.length).optional(),
  fields: z.strictObject({ date: status, time: status, packageKey: status, location: status, duration: status,
    extras: status, people: status, price: status }),
});
export type Decision = z.infer<typeof decision>;

// The native parser consumes one complete offer. Keep field provenance, not a second copy of facts.
export function bookingDecision(source: Assessment, saved?: Approval | null): Decision {
  const c = source.candidate;
  const offer = source.evidence[0];
  const reply = source.evidence[1];
  const [hours, minutes] = (c?.time ?? "").split(":").map(Number);
  const ambiguous = c?.date && c.time && localToInstant(c.date, hours * 60 + minutes, BUSINESS_TIME_ZONE).status !== "ok";
  const agreement = ambiguous && source.status === "agreed" ? "review" : source.status;
  const facts = saved?.facts;
  const differences = c && facts ? comparable.filter(key => {
    if (key === "price") return source.quoted != null && saved?.total != null && source.quoted !== saved.total;
    return c[key] != null && facts[key] != null && JSON.stringify(c[key]) !== JSON.stringify(facts[key]);
  }) : undefined;
  return decision.parse({
    version: 1, method: "deterministic", agreement, differences, offer: c ? offer?.id : undefined,
    acceptance: agreement === "agreed" ? reply?.id : undefined,
    fields: {
      date: !c?.date ? "missing" : /\b(?:today|tomorrow)\b/i.test(offer.excerpt) ? "derived" : "explicit",
      time: ambiguous ? "conflicting" : c?.time ? "explicit" : "missing",
      packageKey: c?.packageKey ? "explicit" : "missing", location: c?.location ? "explicit" : "missing",
      duration: !c?.packageKey ? "missing" : c.packageKey === "couples:proposal" ? "derived" : "explicit",
      people: c ? "derived" : "missing", extras: !c ? "missing" : Object.keys(c.extras ?? {}).length ? "explicit" : "derived",
      price: source.quoted == null ? "missing" : "explicit",
    },
  });
}

// Existing inbox validation still runs first. Never use an asynchronous decision as proof in a reply.
export function safeReply(body: string, question = "") {
  if (/\b(?:sent|emailed|issued|shared|paid|secured|settled|published|signed|received|booked|confirmed|delivered|scheduled|reserved|live|ready|attached|cleared|all set|went through|came through|on (?:its|the) way|locked in|good to go|see you|count you in|in the books)\b/i.test(body)) return false;
  const text = body.replace(/^Hi [\p{L}’' -]{1,40},\s+/iu, "").trim();
  if (!/\b(?:book\w*|session|invoice|payment|deposit|paid|retainer|contract|agreement|gallery|photos|sign\w*|reserv\w*|confirm\w*|date|calendar|schedul\w*|zelle|venmo)\b/i.test(question + " " + text)) return true;
  return /^(?:could|can|would) you (?:please )?(?:confirm|share|clarify) (?:your |the )?(?:preferred )?(?:date|time|location|package|group size|session length|meeting point|details)\?$/i.test(text)
    || /^I(?:['’]ll| will) (?:confirm|double[ -]check|check) (?:the )?(?:parking(?: details| directions)?|details|schedule|availability|calendar|booking|invoice|payment|contract|gallery)(?: and get back to you)?[!.]?$/i.test(text);
}
