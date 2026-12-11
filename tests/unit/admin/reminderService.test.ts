import { beforeEach, expect, it, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import { loadReminder, sendReviewedReminder } from "@/lib/admin/reminderService";
const mocks = vi.hoisted(() => ({ invoice: vi.fn(), contract: vi.fn(), preview: vi.fn(), sendInvoice: vi.fn(), sendContract: vi.fn(), reports: vi.fn(), emails: vi.fn() }));
vi.mock("@/lib/invoices/http", () => ({ requireInvoiceRecord: mocks.invoice }));
vi.mock("@/lib/contracts/http", () => ({ requireContractRecord: mocks.contract }));
vi.mock("@/lib/invoices/emailSend", () => ({ previewInvoiceEmail: mocks.preview, sendInvoiceEmail: mocks.sendInvoice }));
vi.mock("@/lib/contracts/emailSend", () => ({ previewContractEmail: mocks.preview, sendContractEmail: mocks.sendContract }));
vi.mock("@/lib/invoices/store", () => ({ loadInvoiceEmails: mocks.emails }));
vi.mock("@/lib/contracts/store", () => ({ loadContractEmails: mocks.emails }));
vi.mock("@/lib/invoices/paymentReports", () => ({ loadPaymentReports: mocks.reports }));
const context = { db: {} as SupabaseClient, today: "2026-12-10", origin: "https://example.com" };
beforeEach(() => {
  vi.resetAllMocks();
  mocks.invoice.mockResolvedValue({ invoice: { invoice_number: 1, status: "sent", is_practice: false } });
  mocks.contract.mockResolvedValue({ contract: { contract_number: 2, status: "sent", sign_by: "2026-12-11" } });
  mocks.preview.mockResolvedValue({ email: { to: "one@example.com", subject: "Reminder", message: "Please review", html: "<p>Review</p>", text: "Review session at Pier 7" }, lastSentAt: null, problems: [] });
  mocks.reports.mockResolvedValue([]); mocks.emails.mockResolvedValue([]);
});
it("preview has no send side effects", async () => {
  const result = await loadReminder(context, "invoices", "id");
  expect(result.preview.to).toBe("one@example.com"); expect(mocks.sendInvoice).not.toHaveBeenCalled(); expect(mocks.sendContract).not.toHaveBeenCalled();
});
it("reloads and refuses a changed recipient on send", async () => {
  const reviewed = await loadReminder(context, "invoices", "id");
  mocks.preview.mockResolvedValue({ ...reviewed.preview, email: { ...reviewed.preview, to: "different@example.com" } });
  await expect(sendReviewedReminder(context, { type: "invoices", id: "id", reviewHash: reviewed.preview.reviewHash, includeRecent: false })).rejects.toThrow(/changed/);
  expect(mocks.sendInvoice).not.toHaveBeenCalled();
});
it.each([{ client_signed_at: "2026-12-10" }, { sign_by: "2026-12-09" }, { status: "declined" }, { superseded_by_id: "new" }])("excludes unsigned contracts that can no longer be signed: %j", async change => {
  mocks.contract.mockResolvedValue({ contract: { contract_number: 2, status: "sent", ...change } });
  expect((await loadReminder(context, "contracts", "id")).preview.problems).toContain("This contract is no longer awaiting the client's signature.");
});
it("blocks pending payment reports and practice documents", async () => {
  mocks.reports.mockResolvedValue([{ status: "pending" }]);
  expect((await loadReminder(context, "invoices", "id")).preview.problems.join(" ")).toMatch(/pending payment/);
  mocks.contract.mockResolvedValue({ contract: { contract_number: 2, status: "sent", is_practice: true } });
  expect((await loadReminder(context, "contracts", "id")).preview.problems.join(" ")).toMatch(/Practice/);
});

it("blocks a previous reminder with an uncertain delivery outcome", async () => {
 mocks.emails.mockResolvedValue([{ kind: "reminder", status: "sending" }]);
 expect((await loadReminder(context, "invoices", "id")).preview.problems.join(" ")).toMatch(/Gmail Sent/);
 expect((await loadReminder(context, "contracts", "id")).preview.problems.join(" ")).toMatch(/Gmail Sent/);
});

it.each(["invoices", "contracts"] as const)("blocks expired %s client links", async type => {
 const mock = type === "invoices" ? mocks.invoice : mocks.contract;
 mock.mockResolvedValue({ [type === "invoices" ? "invoice" : "contract"]: { status: "sent", link_expires_at: "2020-01-01T00:00:00Z" } });
 expect((await loadReminder(context, type, "id")).preview.problems.join(" ")).toMatch(/expired/);
});

it.each(["invoices", "contracts"] as const)("rechecks current content immediately before %s transport", async type => {
  const reviewed = await loadReminder(context, type, "id");
  const transport = vi.fn();
  const sender = type === "invoices" ? mocks.sendInvoice : mocks.sendContract;
  sender.mockImplementation(async (_context, _record, input) => {
    mocks.preview.mockResolvedValue({ email: { ...reviewed.preview, html: "Changed business settings" }, lastSentAt: null, problems: [] });
    await input.before_delivery(reviewed.preview);
    transport();
  });
  await expect(sendReviewedReminder(context, { type, id: "id", reviewHash: reviewed.preview.reviewHash, includeRecent: false })).rejects.toThrow(/changed/);
  expect(transport).not.toHaveBeenCalled();
});
it("rechecks pending payment reports after reservation and before invoice transport", async () => {
  const reviewed = await loadReminder(context, "invoices", "id");
  mocks.sendInvoice.mockImplementation(async (_context, _record, input) => {
    mocks.reports.mockResolvedValue([{ status: "pending" }]);
    await input.before_delivery(reviewed.preview);
  });
  await expect(sendReviewedReminder(context, { type: "invoices", id: "id", reviewHash: reviewed.preview.reviewHash, includeRecent: false })).rejects.toThrow(/pending payment/);
});

it.each(["invoices", "contracts"] as const)("rejects a text-only change in the actual %s transport email", async type => {
  const reviewed = await loadReminder(context, type, "id");
  const sender = type === "invoices" ? mocks.sendInvoice : mocks.sendContract;
  sender.mockImplementation(async (_context, _record, input) => input.before_delivery({ ...reviewed.preview, text: "Changed session location" }));
  await expect(sendReviewedReminder(context, { type, id: "id", reviewHash: reviewed.preview.reviewHash, includeRecent: false })).rejects.toThrow(/changed/);
});
