// @vitest-environment jsdom
import React from "react";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { InvoiceDashboard } from "@/app/admin/invoices/InvoiceDashboard";
import { invoiceBulkActions, contractBulkActions } from "@/app/admin/bulk/actions";
import { invoicesApi } from "@/app/admin/invoices/invoicesApi";
import type { InvoiceSummary } from "@/lib/invoices/adminView";

vi.mock("@/app/admin/views/useRememberedView", () => ({ useRememberedView: () => ({ view: { filter: "all", query: "", sort: "newest" }, setView: vi.fn() }) }));
vi.mock("@/app/admin/views/SavedViews", () => ({ SavedViews: () => null }));
vi.mock("@/app/admin/bulk/ReminderReview", () => ({ ReminderReview: () => null }));
afterEach(() => { cleanup(); vi.restoreAllMocks(); });
const row = { id: "invoice-1", number: 2001, status: "sent", clientName: "Test Client", clientEmail: "test@example.com", pendingReports: 1, totalCents: 10000, paidCents: 0, outstandingCents: 10000, overdueCents: 0, sentAt: "2026-12-10", createdAt: "2026-12-10", issueDate: "2026-12-10" } as InvoiceSummary;
const report = { id: "report-1", amount_cents: 5000, method: "zelle", status: "pending", reported_at: "2026-12-10T12:00:00Z" };
function dashboard(invoice = row) {
  const onOpen = vi.fn(), onChanged = vi.fn(), showToast = vi.fn();
  render(<InvoiceDashboard invoices={[invoice]} metrics={{ outstandingCents: 10000, overdueCents: 0, receivedThisMonthCents: 0, awaitingPayment: 1, overdue: 0, drafts: 0 }} onOpen={onOpen} onChanged={onChanged} showToast={showToast} onNew={vi.fn()} onSettings={vi.fn()} onPractice={vi.fn()} exportUrl="/export" />);
  return { onOpen, onChanged, showToast };
}
it("dismisses a specific payment alert from the list without opening the invoice", async () => {
  vi.spyOn(invoicesApi, "detail").mockResolvedValue({ reports: [report] } as never);
  const dismiss = vi.spyOn(invoicesApi, "dismissReport").mockResolvedValue({ replayed: false });
  const { onOpen, onChanged } = dashboard();
  fireEvent.click(screen.getByRole("button", { name: /Dismiss alerts for invoice #2001/i }));
  fireEvent.click(await screen.findByRole("button", { name: "Dismiss report" }));
  await waitFor(() => expect(dismiss).toHaveBeenCalledWith(row.id, report.id, ""));
  expect(onChanged).toHaveBeenCalled();
  expect(onOpen).not.toHaveBeenCalled();
});
it("keeps a failed dismissal visible and reports the error", async () => {
  vi.spyOn(invoicesApi, "detail").mockResolvedValue({ reports: [report] } as never);
  vi.spyOn(invoicesApi, "dismissReport").mockRejectedValue(new Error("Please retry"));
  vi.spyOn(console, "error").mockImplementation(() => {});
  const { showToast } = dashboard();
  fireEvent.click(screen.getByRole("button", { name: /Dismiss alerts for invoice #2001/i }));
  fireEvent.click(await screen.findByRole("button", { name: "Dismiss report" }));
  await waitFor(() => expect(showToast).toHaveBeenCalledWith("Please retry", false));
  expect(screen.getByRole("button", { name: "Dismiss report" })).toBeTruthy();
});
it("deletes a voided invoice from the list after confirmation", async () => {
  const remove = vi.spyOn(invoicesApi, "remove").mockResolvedValue({ ok: true });
  vi.spyOn(window, "confirm").mockReturnValue(true);
  const { onOpen, onChanged } = dashboard({ ...row, status: "void", pendingReports: 0 });
  fireEvent.click(screen.getByRole("button", { name: "Delete voided invoice" }));
  await waitFor(() => expect(remove).toHaveBeenCalledWith(row.id));
  expect(onChanged).toHaveBeenCalled();
  expect(onOpen).not.toHaveBeenCalled();
});
it("allows voided documents in bulk deletion, including signed voided contracts", () => {
  expect(invoiceBulkActions.find(action => action.id === "delete")!.eligible({ ...row, status: "void" })).toBe(true);
  expect(contractBulkActions.find(action => action.id === "delete")!.eligible({ status: "void", signed_at: "2026-12-10", sent_at: "2026-12-10" } as never)).toBe(true);
  expect(invoiceBulkActions.find(action => action.id === "delete")!.eligible(row)).toBe(false);
});
