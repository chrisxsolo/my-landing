import { describe, expect, it, vi } from "vitest";
import { runBulkAction } from "@/app/admin/bulk/runBulkAction";
import { invoiceBulkActions, contractBulkActions, galleryBulkActions } from "@/app/admin/bulk/actions";
import type { InvoiceSummary } from "@/lib/invoices/adminView";
import type { ContractSummary } from "@/lib/contracts/adminView";
import type { AdminGallery } from "@/lib/galleries/types";

describe("bulk execution", () => {
  it("continues after a failure, skips ineligible rows and reports progress", async () => {
    const perform = vi.fn(async ({ id }: { id: string }) => { if (id === "b") throw new Error("Changed elsewhere"); });
    const progress = vi.fn();
    const rows = [{ id: "a" }, { id: "b" }, { id: "c" }, { id: "d" }];
    const result = await runBulkAction(rows, { id: "delete", label: "Delete", description: "Delete", eligible: r => r.id !== "c", perform }, "", progress);
    expect(result.succeeded).toEqual(["a", "d"]);
    expect(result.failed).toEqual([{ id: "b", message: "Changed elsewhere" }]);
    expect(result.skipped).toEqual(["c"]);
    expect(perform).toHaveBeenCalledTimes(3);
    expect(progress).toHaveBeenLastCalledWith(3, 3);
  });
});

describe("bulk eligibility", () => {
  const invoice = (fields: Partial<InvoiceSummary>) => ({ status: "draft", sentAt: null, paidCents: 0, pendingReports: 0, ...fields }) as InvoiceSummary;
  it("only deletes unsent invoice drafts and avoids voiding payments or unresolved reports", () => {
    const remove = invoiceBulkActions.find(a => a.id === "delete")!;
    const cancel = invoiceBulkActions.find(a => a.id === "void")!;
    expect(remove.eligible(invoice({}))).toBe(true);
    expect(remove.eligible(invoice({ status: "sent" }))).toBe(false);
    expect(remove.eligible(invoice({ sentAt: "2026-12-10" }))).toBe(false);
    expect(cancel.eligible(invoice({ status: "paid", paidCents: 100 }))).toBe(false);
    expect(cancel.eligible(invoice({ status: "sent", pendingReports: 1 }))).toBe(false);
  });
  it("does not offer bulk void for signed or superseded contracts", () => {
    const cancel = contractBulkActions.find(a => a.id === "void")!;
    for (const status of ["signed", "partially_signed", "superseded", "void"] as const) {
      expect(cancel.eligible({ status } as ContractSummary)).toBe(false);
    }
    expect(cancel.eligible({ status: "sent" } as ContractSummary)).toBe(true);
  });
  it("does not republish expired galleries or restore galleries being permanently deleted", () => {
    const publish = galleryBulkActions.find(a => a.id === "publish")!;
    const restore = galleryBulkActions.find(a => a.id === "restore")!;
    expect(publish.eligible({ status: "draft", expires_at: "2000-01-01" } as AdminGallery)).toBe(false);
    expect(restore.eligible({ status: "deleted", purging_at: "2026-12-10" } as AdminGallery)).toBe(false);
    expect(restore.eligible({ status: "archived", purging_at: null } as AdminGallery)).toBe(true);
  });
});
