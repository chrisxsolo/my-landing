// Live evaluation of the Pixieset autofill's reading of an engagement-mini
// thread: a couple already engaged ask on the form for "your mini session" at
// Pier 7 around sunset, the photographer plans the mini and lists open dates,
// and the client locks one in "around sunset". No price is written anywhere.
// It makes real, paid calls to the extraction model (Haiku; a full run is a
// few cents) and puts each answer through the normalizer and the draft.
//
//   AI_LIVE_EVAL=1 npx tsx --env-file=.env.local tests/live/evalEngagementMiniThread.ts [runs]
//
// Every name, address and id is invented. Nothing is read from Gmail or the
// database, and nothing is written anywhere.

import { contextFromMessages, type LabelledMessage, type MessageParty } from "@/lib/extension/emailThread";
import { factsFromThread, type FactsInquiry } from "@/lib/extension/sessionFacts";
import { buildInvoiceDraft } from "@/lib/invoiceDraft/build";
import { calculatedSunset } from "@/lib/invoiceDraft/sunset";
import type { InvoiceInquiry } from "@/lib/invoiceDraft/types";

if (process.env.AI_LIVE_EVAL !== "1") {
  console.log("Set AI_LIVE_EVAL=1 to run this paid evaluation.");
  process.exit(0);
}

const RUNS = Math.max(1, Number(process.argv[2] ?? 3) || 3);

const MESSAGE = [
  "— Session request —", "Session type: Couples Session", "",
  "Hey! My fiancée and I recently got engaged! I had originally planned to propose at Pier 7, but it was closed that day. We'd love to go back and capture a few special photos together.",
  "We're interested in your mini session and were hoping to do it around sunset or shortly after, when the holiday lights along the Embarcadero are lit up.",
].join("\n");

const inquiry: InvoiceInquiry & FactsInquiry = {
  id: 9157, name: "Jordan Example", email: "jordan@example.test", school: null, location: "Pier 7", people: "2",
  session_type: "Couples Session", message: MESSAGE, date_in_mind: "Any day this month after 430pm", created_at: "2026-12-06T18:09:41Z",
};

type Line = [party: MessageParty, date: string, body: string, thread?: string];

const SIGNATURE = "\n\nSam Studio\nPortrait | Graduation\nstudio@example.test";
const NOTICE: Line = ["other", "2026-12-06T18:09:45Z", `New inquiry from Jordan Example - Couples Session. People 2. Location Pier 7.\n${MESSAGE}`, "notification"];
const PLAN: Line = ["photographer", "2026-12-06T19:55:00Z", `Hi Jordan,\n\nCongratulations on your engagement! I'd love to capture some photos of you two at Pier 7!\n\nGolden hour into the early evening would be perfect for your mini session, especially with the holiday lights along the Embarcadero.\n\nI'm currently available December 10th, 11th, 13th, 14th, 16th–19th, or 21st–23rd. Let me know which date works best, and we can coordinate a start time around sunset.\n\nOnce we confirm the date and time, I'll send over the invoice and contract.${SIGNATURE}`];
const QUESTIONS: Line = ["client", "2026-12-08T01:54:00Z", "Hey Sam,\n\nWe are still finalizing our schedule and will get back to you with the exact date.\n\n1) if the weather is bad on the day we pick, can we reschedule?\n2) your turnaround for the pics is 2 weeks max right?\n\n-Jordan"];
const ANSWERS: Line = ["photographer", "2026-12-08T23:16:00Z", `Hi Jordan,\n\nOf course, we have some flexibility to reschedule. Cloudy weather actually works really well at this location; it can be just as ideal as golden hour.\n\nMy turnaround time is a maximum of two weeks. If you'd like them sooner, I offer two optional add-ons:\n- $75 for 5 professionally edited preview images within 48 hours\n- $150 for your full edited gallery within 72 hours\n\nLet me know which date works best!${SIGNATURE}`];
const LOCK_IN: Line = ["client", "2026-12-09T01:56:00Z", "Hey Sam,\n\nThanks! Let's lock in Thursday December 17 around sunset. Feel free to send the invoice / contract. The standard 2 weeks turnaround is fine with me.\n\n-Jordan"];

interface Expectation { item: string; minutes: number | null; total: number | null; deposit: number | null; travel: string; location: string | null; date: string | null; dateStatus: string | null; time: string | null; timeStatus: string; status: string }
interface Scenario { name: string; lines: Line[]; expect: Partial<Expectation> }

const mini: Partial<Expectation> = { item: "Engagement Mini Session", minutes: 30, total: 35000, deposit: 17500, travel: "included", location: "Pier 7, San Francisco" };

const SCENARIOS: Scenario[] = [
  {
    name: "the full thread: December 17 around sunset is locked in",
    lines: [NOTICE, PLAN, QUESTIONS, ANSWERS, LOCK_IN],
    expect: { ...mini, date: "2026-12-17", dateStatus: "confirmed", time: "4:00–4:30 pm", timeStatus: "calculated", status: "ready" },
  },
  {
    name: "before a date is picked: the mini is still priced, and no date is invented",
    lines: [NOTICE, PLAN, QUESTIONS, ANSWERS],
    expect: { ...mini, date: null },
  },
  {
    name: "an agreed clock time replaces the sunset suggestion",
    lines: [NOTICE, PLAN, QUESTIONS, ANSWERS, LOCK_IN, ["photographer", "2026-12-09T03:00:00Z", `Perfect, you're booked for Thursday December 17! Let's start at 4:15 PM at Pier 7.${SIGNATURE}`], ["client", "2026-12-09T04:00:00Z", "4:15 works great, see you then!"]],
    expect: { ...mini, date: "2026-12-17", time: "4:15–4:45 pm", timeStatus: "confirmed", status: "ready" },
  },
  {
    name: "a later upgrade to the full engagement session replaces the mini",
    lines: [NOTICE, PLAN, QUESTIONS, ANSWERS, LOCK_IN, ["client", "2026-12-09T05:00:00Z", "One change: could we do the full 90-minute engagement session instead of the mini? Same day."], ["photographer", "2026-12-09T06:00:00Z", `Absolutely, I've switched you to the 90-minute Engagement Session for December 17.${SIGNATURE}`]],
    expect: { item: "Engagement Session", minutes: 90, total: 65000, travel: "included", date: "2026-12-17" },
  },
];

function threadOf(lines: Line[]) {
  const labelled: LabelledMessage[] = lines.map(([direction, at, body, thread], i) => ({
    id: `syn-${String(i + 1).padStart(2, "0")}`, threadId: thread ?? "booking", at: new Date(at).toISOString(), direction, body, truncated: false,
  }));
  return contextFromMessages(labelled);
}

const same = (actual: unknown, wanted: unknown) => (actual ?? null) === (wanted ?? null);

async function runOnce(scenario: Scenario) {
  const facts = await factsFromThread(inquiry, threadOf(scenario.lines));
  // The repository's own sunset calculation stands in for the live lookup, so only the model is on the network.
  const draft = buildInvoiceDraft(inquiry, facts, { sunset: facts.date ? calculatedSunset(facts.date) : null });
  const got: Expectation = {
    item: draft.session.itemName, minutes: draft.session.durationMinutes, total: draft.pricing.totalCents, deposit: draft.pricing.depositCents,
    travel: draft.pricing.travel.kind, location: draft.session.location, date: draft.session.date, dateStatus: draft.session.date ? draft.session.dateStatus : null,
    time: draft.session.time, timeStatus: draft.session.timeDetail.status, status: draft.status,
  };
  const misses = (Object.keys(scenario.expect) as (keyof Expectation)[]).filter((key) => !same(got[key], scenario.expect[key]));
  return { got, misses, reasons: draft.reviewReasons };
}

async function main() {
  let failures = 0;
  for (const scenario of SCENARIOS) {
    const runs = [];
    for (let i = 0; i < RUNS; i++) runs.push(await runOnce(scenario));
    const clean = runs.filter((run) => !run.misses.length).length;
    failures += RUNS - clean;
    console.log(`\n${clean === RUNS ? "PASS" : "FAIL"}  ${scenario.name}: ${clean}/${RUNS} correct`);
    for (const run of runs.filter((r) => r.misses.length)) {
      console.log(`      missed ${run.misses.map((key) => `${key}=${JSON.stringify(run.got[key])} (want ${JSON.stringify(scenario.expect[key])})`).join(", ")}`);
      if (run.reasons.length) console.log(`      review reasons: ${run.reasons.join(" | ")}`);
    }
  }
  console.log(`\nModel: claude-haiku-4-5, temperature 0. ${SCENARIOS.length} scenarios x ${RUNS} runs, ${failures} incorrect.`);
  process.exit(failures ? 1 : 0);
}

main().catch((err) => { console.error(err instanceof Error ? err.message : err); process.exit(2); });
