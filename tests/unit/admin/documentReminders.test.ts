import { describe, expect, it } from "vitest";
import { isRecentReminder, reminderReviewHash, assertReviewedReminder, reminderRequestSchema, reminderSendKey } from "@/lib/admin/documentReminders";
const preview = { to: "a@example.com", subject: "Reminder", message: "Please review", html: "<p>Review</p>", text: "Review session at Pier 7", lastSentAt: null, problems: [] as string[] };
describe("document reminder review safety", () => {
  it("defaults to excluding reminders sent within three days, including future dates", () => {
    const now = Date.parse("2026-12-10T12:00:00Z");
    expect(isRecentReminder("2026-12-08T12:00:00Z", now)).toBe(true);
    expect(isRecentReminder("2026-12-11T12:00:00Z", now)).toBe(true);
    expect(isRecentReminder("2026-12-07T12:00:00Z", now)).toBe(false);
    expect(isRecentReminder(null, now)).toBe(false);
  });
  it("rejects changed recipient, message, document link, or reminder history", () => {
    const hash = reminderReviewHash(preview);
    for (const change of [{ to: "other@example.com" }, { message: "new" }, { html: "new link" }, { lastSentAt: "2026-12-10T12:00:00Z" }]) {
      expect(() => assertReviewedReminder({ ...preview, ...change }, hash, false)).toThrow(/changed/);
    }
  });
  it("blocks newly ineligible records and recent reminders unless explicitly included", () => {
    expect(() => assertReviewedReminder({ ...preview, problems: ["Already signed"] }, reminderReviewHash(preview), false)).toThrow("Already signed");
    const recent = { ...preview, lastSentAt: new Date().toISOString() };
    expect(() => assertReviewedReminder(recent, reminderReviewHash(recent), false)).toThrow(/recent/);
    expect(() => assertReviewedReminder(recent, reminderReviewHash(recent), true)).not.toThrow();
  });
  it("limits batches and requires a concrete reviewed item on send", () => {
    expect(reminderRequestSchema.safeParse({ action: "preview", type: "invoices", ids: [] }).success).toBe(false);
    expect(reminderRequestSchema.safeParse({ action: "preview", type: "invoices", ids: ["not-an-id"] }).success).toBe(false);
    expect(reminderRequestSchema.safeParse({ action: "send", type: "contracts", id: crypto.randomUUID() }).success).toBe(false);
  });
});

it("uses the same send reservation for concurrent copies of the same review", () => {
  const hash = reminderReviewHash(preview);
  expect(reminderSendKey("invoices", "one", hash)).toBe(reminderSendKey("invoices", "one", hash));
  expect(reminderSendKey("invoices", "one", hash)).not.toBe(reminderSendKey("contracts", "one", hash));
  expect(reminderSendKey("invoices", "one", hash)).toMatch(/^[a-f0-9-]{36}$/);
});

it("rejects text-only document changes even when HTML and opening message match", () => {
  expect(() => assertReviewedReminder({ ...preview, text: "Review session at City Hall" }, reminderReviewHash(preview), false)).toThrow(/changed/);
});
