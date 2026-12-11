import { beforeEach, expect, it, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import { previewFollowups, runFollowups } from "@/lib/followups/service";
import type { FollowupPolicy } from "@/lib/followups/types";
const mocks = vi.hoisted(() => ({ policies: vi.fn(), ids: vi.fn(), evaluate: vi.fn(), claim: vi.fn(), finish: vi.fn(), runs: vi.fn(), reminder: vi.fn(), send: vi.fn(), gallery: vi.fn() }));
vi.mock("@/lib/followups/store", () => ({ loadPolicies: mocks.policies, claimFollowup: mocks.claim, finishFollowup: mocks.finish, recentRuns: mocks.runs }));
vi.mock("@/lib/followups/candidates", () => ({ candidateIds: mocks.ids, evaluateCandidate: mocks.evaluate }));
vi.mock("@/lib/admin/reminderService", () => ({ loadReminder: mocks.reminder }));
vi.mock("@/lib/followups/gallery", () => ({ sendGalleryFollowup: mocks.gallery }));
const context = { db: {} as SupabaseClient, today: "2026-12-10", origin: "https://example.com" };
const policy: FollowupPolicy = { kind: "invoice_due", enabled: true, enabled_at: "2026-12-01T00:00:00Z", updated_at: "2026-12-01T00:00:00Z", delay_days: 3, interval_days: 7, max_sends: 2 };
const candidate = { id: "entity", kind: "invoice_due", label: "Invoice #1", createdAt: "2026-12-02T00:00:00Z", nextAt: "2026-12-03T00:00:00Z", problems: [] };
const email = { to: "synthetic@example.com", html: "<p>Reminder</p>", text: "Reminder" };
beforeEach(() => {
  vi.resetAllMocks();
  mocks.policies.mockResolvedValue([policy]);
  mocks.ids.mockImplementation(async function* () { yield "entity"; });
  mocks.evaluate.mockResolvedValue(candidate);
  mocks.claim.mockResolvedValue("run");
  mocks.finish.mockResolvedValue(undefined);
  mocks.runs.mockResolvedValue([]);
  mocks.reminder.mockResolvedValue({ preview: { ...email, problems: [] }, send: mocks.send });
  mocks.send.mockImplementation(async (_key, before: (email: unknown) => Promise<void>) => { await before(email); return { outcome: "sent" }; });
});
it("disabled schedules never scan or claim a send", async () => {
  mocks.policies.mockResolvedValue([{ ...policy, enabled: false }]);
  expect((await runFollowups(context)).sent).toBe(0);
  expect(mocks.ids).not.toHaveBeenCalled(); expect(mocks.claim).not.toHaveBeenCalled();
});
it("previews never claim or deliver", async () => {
  expect((await previewFollowups(context)).candidates).toHaveLength(1);
  expect(mocks.claim).not.toHaveBeenCalled(); expect(mocks.send).not.toHaveBeenCalled();
});
it.each(["Practice documents are excluded.", "Review pending payment report.", "Client already signed.", "Selections have been submitted.", "The client has already requested a download."])("suppresses blocked state: %s", async problem => {
  mocks.evaluate.mockResolvedValue({ ...candidate, problems: [problem] });
  expect((await runFollowups(context)).sent).toBe(0); expect(mocks.claim).not.toHaveBeenCalled();
});
it("rechecks completion after claim, before delivery", async () => {
  mocks.evaluate.mockResolvedValueOnce(candidate).mockResolvedValue({ ...candidate, problems: ["Payment was reported."] });
  expect((await runFollowups(context)).held).toBe(1); expect(mocks.send).not.toHaveBeenCalled();
});
it("rechecks a pause after claim, before delivery", async () => {
  mocks.policies.mockResolvedValueOnce([policy]).mockResolvedValue([{ ...policy, enabled: false }]);
  expect((await runFollowups(context)).held).toBe(1); expect(mocks.send).not.toHaveBeenCalled();
});
it("rechecks payment changes immediately before transport", async () => {
  mocks.evaluate.mockResolvedValueOnce(candidate).mockResolvedValueOnce(candidate).mockResolvedValue({ ...candidate, problems: ["Payment is pending review."] });
  const delivered = vi.fn();
  mocks.send.mockImplementation(async (_key, before) => { await before(email); delivered(); });
  expect((await runFollowups(context)).held).toBe(1); expect(delivered).not.toHaveBeenCalled();
});
it("only the atomic claim winner can deliver during concurrent workers", async () => {
  let claimed = false;
  mocks.claim.mockImplementation(async () => { if (claimed) return null; claimed = true; return "run"; });
  const summaries = await Promise.all([runFollowups(context), runFollowups(context)]);
  expect(summaries.reduce((sum, row) => sum + row.sent, 0)).toBe(1);
  expect(mocks.send).toHaveBeenCalledTimes(1);
});
it("holds an uncertain send and cannot automatically resend on a retry", async () => {
  mocks.claim.mockResolvedValueOnce("run").mockResolvedValue(null);
  mocks.send.mockRejectedValue(new Error("Network timeout"));
  expect((await runFollowups(context)).held).toBe(1);
  expect(mocks.finish).toHaveBeenCalledWith(context.db, "run", "uncertain", expect.stringContaining("Review Gmail Sent"));
  await runFollowups(context);
  expect(mocks.send).toHaveBeenCalledTimes(1);
});
it("uses one durable run key and records successful outcomes", async () => {
  expect((await runFollowups(context)).sent).toBe(1);
  expect(mocks.send).toHaveBeenCalledWith("followup-run", expect.any(Function));
  expect(mocks.finish).toHaveBeenCalledWith(context.db, "run", "sent", expect.any(String));
});
