// ─────────────────────────────────────────────────────────────────────────────
// The 48-hour follow-up: one Claude call, then deterministic checks.
//
// Not a reply to anything. The client has gone quiet for two days after
// Chris's first email, so the whole job is one warm line and, at most, the one
// question his first email left open. No quote, no dates, no recap.
//
// The session playbooks are deliberately NOT sent: every one of them says to
// quote a price or confirm availability, which is right for a first reply and
// exactly wrong here. Examples are the short later-turn ones, voice only.
//
// A draft that fails checkFollowUpCopy() is never written to Gmail. It is
// held for review with the reasons.
// ─────────────────────────────────────────────────────────────────────────────

import { buildStableSystem, INJECTION_GUARD } from "./emailPrompt";
import { cleanDraft, stripSignoff, stripParagraphPeriods } from "./emailOperations";
import { selectExamples, type ApprovedExample, type ExampleScenario } from "./approvedExamples";
import { selectPromptRules, type WritingRule } from "./writingRules";
import { BANNED_PHRASES } from "./soloxsnapsWritingProfile";
import type { EmailModelCaller } from "./emailModel";
import type { UsageRecord } from "./aiUsage";

export const FOLLOW_UP_MAX_WORDS = 60;
const PROPOSAL_PLAYBOOK = "proposal";
/** Short later-turn emails: the shape a follow-up should have. */
const FOLLOW_UP_SCENARIOS: ExampleScenario[] = ["general_follow_up", "information_gathering", "scheduling"];
const FOLLOW_UP_EXAMPLE_TAGS = ["short", "questions"];

export type FollowUpCopyInput = {
  firstName: string;
  /** Resolved playbook key, used only for the proposal rule. */
  playbookKey: string | null;
  inquiryMessage: string;
  /** The text of Chris's own first reply. */
  firstReplyText: string;
  rules: WritingRule[];
  examplePool: ApprovedExample[];
};

export type FollowUpCopyResult = {
  draft: string;
  /** Empty when the draft may be written to Gmail. */
  issues: string[];
  usage: UsageRecord;
};

function renderExamples(input: FollowUpCopyInput): string {
  const examples = selectExamples(
    { sessionType: null, scenarios: FOLLOW_UP_SCENARIOS, tags: FOLLOW_UP_EXAMPLE_TAGS }, input.examplePool, 3,
  );
  if (!examples.length) return "";
  return [
    "# Approved examples — voice only",
    "Real short emails Chris sent later in a conversation. Copy the voice and the brevity. Every date, price, time and place in them is a historical detail from a past job, NOT a current fact: never reuse one, and never take a price from them.",
    ...examples.map((example, i) => `<example ${i + 1}>\n${example.body}\n</example ${i + 1}>`),
  ].join("\n\n");
}

const PROPOSAL_RULE = `This is a surprise proposal. Never offer a couples mini session or a session by the hour, and never ask them to choose a session length. If his first email left a question open, it is about the timing or the location of the proposal: carry that one forward.`;

export function buildFollowUpUserPrompt(input: FollowUpCopyInput): string {
  const proposal = input.playbookKey === PROPOSAL_PLAYBOOK ? `\n\n${PROPOSAL_RULE}` : "";
  return `Chris replied to this inquiry two days ago and has not heard back. Write his follow-up.

${INJECTION_GUARD}

<client_email>
${input.inquiryMessage.trim() || "(no message)"}
</client_email>

<chris_first_reply>
${input.firstReplyText.trim()}
</chris_first_reply>

Write exactly this shape:

Hi ${input.firstName},

One warm line that checks in, the way he says it: "Just wanted to follow up and see if you're still interested!"

Then, only if his first reply asked the client something they still have not answered, carry forward that ONE question in a single sentence, in the same paragraph or the next. If he asked several things, keep the one decision that moves the booking forward. If his first reply asked nothing, stop after the check-in line and ask nothing new.

Leave all of this out: any price or total, the quote, dates or times he offered, any claim about what is available, a summary of what they asked for, anything urgent or scarce ("spots are filling up"), an apology, and a closing line or sign-off. Under ${FOLLOW_UP_MAX_WORDS} words.${proposal}

Output the email body only.`;
}

const URGENCY = /\b(?:spots? (?:are )?filling|filling up|book(?:ing|s|ed)? (?:up )?(?:fast|soon|quickly)|limited (?:availability|spots|dates)|only (?:a few|\w+) (?:spots?|dates?|openings?) (?:left|remaining)|before (?:it'?s|they'?re) gone|last chance|hurry|asap|running out)\b/i;
const AVAILABILITY_PROMISE = /\b(?:i'?m (?:still |also )?(?:available|free|open)|i (?:still )?have (?:availability|openings?|(?:a |some )?(?:spots?|dates?))|(?:is|are) still (?:open|available)|holding (?:the|your|that|a) (?:date|spot|time)|i can (?:still )?do)\b/i;
const PRICE = /\$\s?\d|\b\d+\s?(?:dollars|usd)\b/i;
const SIGN_OFF = /(?:^|\n)\s*(?:(?:best|thanks|thank you|cheers|regards|warm regards|sincerely|talk soon)[,.!]?\s*\n+\s*)?[-–—]?\s*chris(?: solorzano)?\s*$/i;
const PROPOSAL_PACKAGE = /\b(?:mini|30[- ]?min(?:ute)?s?|half[- ]hour|(?:full|1|one|an)[- ]hour|60[- ]?min(?:ute)?s?|hourly)\b/i;

const wordCount = (text: string): number => text.split(/\s+/).filter(Boolean).length;

/**
 * Deterministic checks. Each failure is a sentence Chris can read in the
 * review queue; any failure keeps the draft out of Gmail.
 */
export function checkFollowUpCopy(
  draft: string, input: Pick<FollowUpCopyInput, "firstName" | "playbookKey">,
): string[] {
  const issues: string[] = [];
  const text = draft.trim();
  if (!text.toLowerCase().startsWith(`hi ${input.firstName.toLowerCase()},`)) issues.push(`Does not open with "Hi ${input.firstName},"`);
  if (wordCount(text) > FOLLOW_UP_MAX_WORDS) issues.push(`Longer than ${FOLLOW_UP_MAX_WORDS} words`);
  if (wordCount(text) < 6) issues.push("Too short to be a follow-up");
  if (PRICE.test(text)) issues.push("Repeats a price");
  if (URGENCY.test(text)) issues.push("Invents urgency");
  if (AVAILABILITY_PROMISE.test(text)) issues.push("Promises availability");
  if (SIGN_OFF.test(text)) issues.push("Ends with a sign-off (the Gmail footer is added once, separately)");
  if ((text.match(/\?/g) ?? []).length > 2) issues.push("Asks more than one question");
  if (/[—]/.test(text)) issues.push("Uses an em dash");
  const lower = text.toLowerCase();
  const banned = BANNED_PHRASES.find((phrase) => lower.includes(phrase));
  if (banned) issues.push(`Uses a banned phrase: "${banned}"`);
  if (input.playbookKey === PROPOSAL_PLAYBOOK && PROPOSAL_PACKAGE.test(text)) {
    issues.push("Offers a session length on a surprise proposal");
  }
  return issues;
}

/** Writes the follow-up body. One model call; the caller records the usage. */
export async function draftFollowUp(
  input: FollowUpCopyInput, call: EmailModelCaller,
): Promise<FollowUpCopyResult> {
  const result = await call({
    system: {
      stable: buildStableSystem(null, selectPromptRules(input.rules)),
      volatile: renderExamples(input),
    },
    userPrompt: buildFollowUpUserPrompt(input),
  });
  const draft = stripParagraphPeriods(stripSignoff(cleanDraft(result.text)));
  const issues = checkFollowUpCopy(draft, input);
  if (result.stopReason === "max_tokens") issues.push("The model's answer was cut off");
  return {
    draft,
    issues,
    usage: {
      operation: "follow_up",
      model: result.model,
      input_tokens: result.usage.input_tokens,
      output_tokens: result.usage.output_tokens,
      cache_creation_input_tokens: result.usage.cache_creation_input_tokens,
      cache_read_input_tokens: result.usage.cache_read_input_tokens,
      duration_ms: result.durationMs,
      success: true,
    },
  };
}
