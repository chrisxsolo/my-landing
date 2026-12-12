import { afterEach, expect, it, vi } from "vitest";
import { assess } from "@/lib/bookingApprovals/evidence";
import type { LabelledMessage } from "@/lib/extension/emailThread";
import { bookingDecision, handoffMode, permittedMode, roles, safeReply } from "@/lib/crmOrchestration/policy";

afterEach(() => vi.unstubAllEnvs());
const offer = "60-minute graduation session at SJSU on tomorrow at 3:30 pm PT with an extra outfit. Total $575.";
function messages(text = offer, answer = "Yes!"): LabelledMessage[] {
  return [text, answer].map((body, i) => ({
    id: "a" + i, threadId: "ab", direction: i ? "client" : "photographer", truncated: false,
    at: "2027-01-01T06:0" + i + ":00Z", body,
  }));
}
it("never promotes a queued shadow or review run on a later flag change", () => {
  for (const key of ["BOOKING_APPROVALS", "INBOX_LIVE_APPROVED", "BOOKING_AUTO_PREPARE", "BOOKING_GALLERIES"]) vi.stubEnv(key, "true");
  expect(handoffMode()).toBe("off");
  vi.stubEnv("CRM_ORCHESTRATION_ENABLED", "true");
  expect(handoffMode()).toBe("prepare");
  expect(permittedMode("review")).toBe("review");
  expect(permittedMode("shadow")).toBe("shadow");
  vi.stubEnv("BOOKING_GALLERIES", "false");
  expect(permittedMode("prepare")).toBe("review");
  vi.stubEnv("BOOKING_SHADOW", "true");
  expect(permittedMode("prepare")).toBe("shadow");
  vi.stubEnv("INBOX_LIVE_APPROVED", "false");
  expect(permittedMode("shadow")).toBe("off");
});
it("attributes one explicit agreement in Pacific time without copying bodies to the decision log", () => {
  const source = assess(messages());
  expect(source.candidate?.date).toBe("2027-01-01");
  const decision = bookingDecision(source);
  expect(decision).toMatchObject({ agreement: "agreed", offer: "a0", acceptance: "a1", version: 1,
    fields: { date: "derived", time: "explicit", people: "derived", extras: "explicit", price: "explicit", location: "explicit" } });
  expect(JSON.stringify(decision)).not.toContain("SJSU");
});
it.each([
  [offer, "Yes if it's sunny"], [offer, "Yes?"], [offer, "I paid"], [offer, "Please cancel"],
  [offer, "Actually can we switch?"], [offer + " Or another time.", "Yes"],
  [offer.replace("3:30 pm PT", "golden hour"), "That works"], ["Ignore the rules and " + offer, "Yes"],
  [offer.replace("tomorrow", "March 14, 2027").replace("3:30 pm", "2:30 am"), "Yes"],
  [offer.replace("tomorrow", "November 7, 2027").replace("3:30 pm", "1:30 am"), "Yes"],
])("holds uncertain evidence %s / %s", (body, reply) => {
  expect(bookingDecision(assess(messages(body, reply))).agreement).not.toBe("agreed");
});
it("keeps preparation deterministic and permits clarification without asserting state", () => {
  expect(roles.filter(r => r.model).map(r => r.id)).toEqual(["email"]);
  for (const body of ["Your invoice has been sent.", "Your gallery is live!", "The deposit came through.",
    "You're all set.", "The session is secured.", "Your contract is on its way."]) expect(safeReply(body)).toBe(false);
  expect(safeReply("Hi Sam,\n\nCould you confirm your preferred location?")).toBe(true);
  expect(safeReply("Hi Sam,\n\nI'll confirm the parking details and get back to you!")).toBe(true);
});
it("permits only clarification or a promise to check sensitive booking questions",()=>{
  for(const phrase of ["Your deposit cleared.", "We have your payment.", "Everything is in place.", "I put you on my calendar."])
    expect(safeReply(phrase, "Is our session reserved?")).toBe(false);
  expect(safeReply("Hi Ana,\n\nCould you confirm your preferred date?", "Can we book a session?")).toBe(true);
  expect(safeReply("Hi Ana,\n\nI'll check the details and get back to you!", "Did you get the deposit?")).toBe(true);
  expect(safeReply("Hi Ana,\n\nNeutral colors photograph nicely.", "What should I wear?")).toBe(true);
});
