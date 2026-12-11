import type { InvoiceSummary } from "@/lib/invoices/adminView";
import type { ContractSummary } from "@/lib/contracts/adminView";
import type { AdminGallery } from "@/lib/galleries/types";
import { galleryApi } from "@/lib/galleries/client/api";
import { invoicesApi } from "../invoices/invoicesApi";
import { contractsApi } from "../contracts/contractsApi";
import type { BulkAction } from "./runBulkAction";

export const invoiceBulkActions: BulkAction<InvoiceSummary>[] = [
  {
    id: "duplicate", label: "Copy to new drafts",
    description: "Create a separate draft copy of each selected invoice. Originals and payments stay in place. Nothing is emailed. If a request fails, check for a new copy before retrying.",
    eligible: () => true, perform: row => invoicesApi.duplicate(row.id),
  },
  {
    id: "void", label: "Void unpaid invoices", danger: true, requiresReason: true,
    description: "Cancel selected unpaid invoices and disable their client links. History is preserved. Invoices with payments, pending payment reports, or an existing void status are skipped.",
    eligible: row => row.status !== "void" && row.paidCents === 0 && row.pendingReports === 0,
    perform: (row, reason) => invoicesApi.voidInvoice(row.id, reason),
  },
  {
    id: "delete", label: "Delete drafts / voided", danger: true, confirmation: "DELETE",
    description: "Delete unsent drafts and remove voided invoices from the workspace. Voided invoice history and payment records are retained. Pending reports on removed invoices are dismissed without recording money. Active issued invoices are skipped.",
    eligible: row => row.status === "void" || row.status === "draft" && !row.sentAt && row.paidCents === 0 && row.pendingReports === 0,
    perform: row => invoicesApi.remove(row.id),
  },
];

export const contractBulkActions: BulkAction<ContractSummary>[] = [
  {
    id: "void", label: "Void unsigned contracts", danger: true, requiresReason: true,
    description: "Cancel selected unsigned contracts and disable their signing links. History is preserved. Contracts with any signature, or already void or superseded, are skipped.",
    eligible: row => ["draft", "sent", "viewed", "expired", "declined"].includes(row.status) && !row.signed_at && !row.needs_countersignature,
    perform: (row, reason) => contractsApi.voidContract(row.id, reason),
  },
  {
    id: "delete", label: "Delete drafts / voided", danger: true, confirmation: "DELETE",
    description: "Delete unsent drafts and remove voided contracts from the workspace. Voided contract text, signatures and history are retained. Active issued contracts are skipped.",
    eligible: row => row.status === "void" || row.status === "draft" && !row.sent_at && !row.signed_at,
    perform: row => contractsApi.remove(row.id),
  },
];

const galleryAction = (action: string, row: AdminGallery) => galleryApi(`/api/admin/galleries/${row.id}`, { action, confirmation: row.title });
const editable = (row: AdminGallery) => row.status !== "deleted" && !row.purging_at;
export const galleryBulkActions: BulkAction<AdminGallery>[] = [
  {
    id: "publish", label: "Publish",
    description: "Make selected draft or archived galleries available at their client links. Nothing is emailed. Expired galleries are skipped; each gallery still needs a ready photograph and any required password.",
    eligible: row => editable(row) && row.status !== "published" && (!row.expires_at || Date.parse(row.expires_at) > Date.now()),
    perform: row => galleryAction("publish", row),
  },
  {
    id: "unpublish", label: "Take offline",
    description: "Return selected published galleries to drafts. Client links stop opening the galleries; photographs and settings are kept.",
    eligible: row => editable(row) && row.status === "published", perform: row => galleryAction("unpublish", row),
  },
  {
    id: "archive", label: "Archive",
    description: "Take selected galleries offline and mark them archived. Keep their photographs and settings for later.",
    eligible: row => editable(row) && row.status !== "archived", perform: row => galleryAction("archive", row),
  },
  {
    id: "restore", label: "Restore to drafts",
    description: "Return selected archived galleries to drafts. Deleted galleries can only be restored if permanent cleanup has not started. Nothing is published or emailed.",
    eligible: row => ["archived", "deleted"].includes(row.status) && !row.purging_at, perform: row => galleryAction("restore", row),
  },
  {
    id: "delete", label: "Delete galleries", danger: true, confirmation: "DELETE",
    description: "Take selected galleries offline and start permanently deleting their photographs from storage. This cannot be undone. Use Archive if you want to keep the photographs.",
    eligible: editable, perform: row => galleryAction("delete", row),
  },
];
