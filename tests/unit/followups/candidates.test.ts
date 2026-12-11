import { beforeEach, expect, it, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import { evaluateCandidate } from "@/lib/followups/candidates";
import type { FollowupPolicy } from "@/lib/followups/types";
const mocks = vi.hoisted(() => ({ invoice: vi.fn(), reminder: vi.fn(), standing: vi.fn(), runs: vi.fn() }));
vi.mock("@/lib/invoices/http", () => ({ requireInvoiceRecord: mocks.invoice }));
vi.mock("@/lib/contracts/http", () => ({ requireContractRecord: vi.fn() }));
vi.mock("@/lib/admin/reminderService", () => ({ loadReminder: mocks.reminder }));
vi.mock("@/lib/invoices/adminView", () => ({ standingOf: mocks.standing }));
vi.mock("@/lib/followups/store", () => ({ entityRuns: mocks.runs, checked: vi.fn() }));
vi.mock("@/lib/followups/gallery", () => ({ galleryFollowup: vi.fn() }));
const context = { db: {} as SupabaseClient, today: "2026-12-10", origin: "https://example.com" };
const policy: FollowupPolicy = { kind: "invoice_due", enabled: true, enabled_at: "2026-01-01T00:00:00Z", updated_at: "2026-01-01T00:00:00Z", delay_days: 0, interval_days: 7, max_sends: 2 };
beforeEach(() => {
  vi.resetAllMocks();
  mocks.invoice.mockResolvedValue({ invoice: { is_practice: false, sent_at: "2026-12-11T02:00:00Z" } });
  mocks.reminder.mockResolvedValue({ preview: { label: "Invoice #1", lastSentAt: null, problems: [] } });
  mocks.standing.mockReturnValue({ next: { due_date: null } });
  mocks.runs.mockResolvedValue([]);
});
it.each([
  ["2026-12-11T02:00:00Z", "2026-12-10T08:00:00.000Z"],
  ["2026-06-11T02:00:00Z", "2026-06-10T07:00:00.000Z"],
])("schedules receipt-due installments on the studio date of %s", async (sent_at, expected) => {
  mocks.invoice.mockResolvedValue({ invoice: { is_practice: false, sent_at } });
  const result = await evaluateCandidate(context, policy, "synthetic-invoice");
  expect(result.nextAt).toBe(expected);
  expect(result.problems).toEqual([]);
});
it("preserves an explicit installment due date", async () => {
  mocks.standing.mockReturnValue({ next: { due_date: "2026-12-20" } });
  expect((await evaluateCandidate(context, policy, "synthetic-invoice")).nextAt).toBe("2026-12-20T08:00:00.000Z");
});
it("does not infer a due date when no outstanding installment exists", async () => {
  mocks.standing.mockReturnValue({ next: null });
  expect((await evaluateCandidate(context, policy, "synthetic-invoice")).nextAt).toBeNull();
});
