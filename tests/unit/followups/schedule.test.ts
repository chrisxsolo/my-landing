import { expect, it } from "vitest";
import { policyInput, scheduleNext, type FollowupPolicy, type FollowupRun } from "@/lib/followups/types";
const policy: FollowupPolicy = { kind: "unsigned_contract", enabled: true, enabled_at: "2026-12-01T00:00:00Z", updated_at: "2026-12-01T00:00:00Z", delay_days: 3, interval_days: 7, max_sends: 2 };
function run(status: FollowupRun["status"]): FollowupRun {
  return { id: "run", kind: policy.kind, entity_id: "entity", sequence: 1, status, claimed_at: "2026-12-05T10:00:00Z", finished_at: "2026-12-05T10:00:00Z", outcome: null };
}
it("schedules first unsigned reminder after the configured delay", () => {
  expect(scheduleNext(policy, "2026-12-01T10:00:00Z", [])).toBe("2026-12-04T10:00:00.000Z");
});
it("spaces reminders after manual sends and the previous scheduled attempt", () => {
  expect(scheduleNext(policy, "2026-12-01T10:00:00Z", [run("sent")])).toBe("2026-12-12T10:00:00.000Z");
  expect(scheduleNext(policy, "2026-12-01T10:00:00Z", [], "2026-12-06T10:00:00Z")).toBe("2026-12-13T10:00:00.000Z");
});
it.each(["claimed", "uncertain"] as const)("never expires or retries a %s delivery", status => {
  expect(scheduleNext(policy, "2026-12-01T10:00:00Z", [run(status)])).toBeNull();
});
it("stops at the configured lifetime reminder limit", () => {
  expect(scheduleNext(policy, "2026-12-01T10:00:00Z", [run("sent"), run("sent")])).toBeNull();
});
it("schedules gallery expiration ahead of its exact timestamp", () => {
  expect(scheduleNext({ ...policy, kind: "gallery_expiring" }, "2026-12-15T15:00:00Z", [])).toBe("2026-12-12T15:00:00.000Z");
});
it.each([["2026-12-15", "2026-12-12T08:00:00.000Z"], ["2026-03-10", "2026-03-07T08:00:00.000Z"], ["2026-06-15", "2026-06-12T07:00:00.000Z"]])("uses studio calendar days for invoice due date %s", (due, expected) => {
  expect(scheduleNext({ ...policy, kind: "invoice_due" }, due, [])).toBe(expected);
});
it("validates input and rejects extra fields", () => {
  const valid = { kind: "invoice_due", enabled: false, delay_days: 3, interval_days: 7, max_sends: 2 };
  expect(policyInput.safeParse(valid).success).toBe(true);
  for (const bad of [{ interval_days: 0 }, { max_sends: 6 }, { enabled: "true" }, { enabled_at: "2000-01-01" }, { delay_days: -1 }])
    expect(policyInput.safeParse({ ...valid, ...bad }).success).toBe(false);
});
