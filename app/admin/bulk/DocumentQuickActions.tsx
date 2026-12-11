"use client";
import { useState } from "react";
import { invoicesApi } from "../invoices/invoicesApi";
import { contractsApi } from "../contracts/contractsApi";
import { Button, Dialog } from "../invoices/ui";
import type { ReminderDocumentType } from "@/lib/admin/reminderTypes";

export function DocumentQuickActions({ type, id, email, canCopy, disabled, showToast, canDelete = false, onChanged }: {
  canDelete?: boolean; onChanged?: () => void;
  type: ReminderDocumentType; id: string; email: string; canCopy: boolean; disabled: boolean;
  showToast: (message: string, ok?: boolean) => void;
}) {
  const [preview, setPreview] = useState(false);
  const [busy, setBusy] = useState(false);
  const api = type === "invoices" ? invoicesApi : contractsApi;
  async function copyLink() {
    setBusy(true);
    try {
      const detail = await api.detail(id);
      const record = "record" in detail ? detail.record.invoice : detail.contract;
      const expired = record.link_expires_at && Date.parse(record.link_expires_at) <= Date.now();
      const unavailable = record.status !== "sent" || ("superseded_by_id" in record && record.superseded_by_id)
        || ("summary" in detail && ["expired", "void", "declined", "superseded"].includes(detail.summary.status));
      if (expired || unavailable) throw new Error("This document has no active client link. Check its status and expiry first.");
      if (!detail.linkPath) throw new Error("This document has no active client link.");
      await navigator.clipboard.writeText(new URL(detail.linkPath, window.location.origin).href);
      showToast("Client link copied.", true);
    } catch (error) { console.error("[document actions] copy failed", error); showToast(error instanceof Error ? error.message : "Could not copy link.", false); }
    finally { setBusy(false); }
  }
  async function remove() {
    const noun = type === "invoices" ? "invoice" : "contract";
    if (!window.confirm(`Delete this voided ${noun} from your workspace? Its history is retained for your records.${type === "invoices" ? " Any pending payment reports will be dismissed without recording money." : ""}`)) return;
    setBusy(true);
    try {
      await api.remove(id);
      showToast(`${noun === "invoice" ? "Invoice" : "Contract"} deleted.`, true);
      onChanged?.();
    } catch (error) { console.error("[document actions] delete failed", error); showToast(error instanceof Error ? error.message : "Could not delete document.", false); }
    finally { setBusy(false); }
  }
  return <div className="flex flex-wrap items-center gap-2 px-4 pb-3 pl-14 text-xs">
    <Button small disabled={disabled || busy || !canCopy} onClick={() => void copyLink()}>Copy client link</Button>
    <Button small disabled={disabled} onClick={() => setPreview(true)}>Preview</Button>
    <a className="px-2 py-2 underline" href={api.pdfUrl(id)} target="_blank" rel="noopener noreferrer">PDF</a>
    {email && <a className="px-2 py-2 underline" href={`/admin?tab=clients&client=${encodeURIComponent(email)}`}>Client profile</a>}
    {canDelete && <Button small kind="danger" disabled={disabled || busy} onClick={() => void remove()}>Delete voided {type === "invoices" ? "invoice" : "contract"}</Button>}
    {preview && <Dialog wide title={`${type === "invoices" ? "Invoice" : "Contract"} preview`} onClose={() => setPreview(false)}>
      <iframe title="Document preview" src={api.pdfUrl(id)} className="h-[65vh] w-full" />
      <a className="text-sm underline" href={api.pdfUrl(id)} target="_blank" rel="noopener noreferrer">Open PDF in a new tab</a>
    </Dialog>}
  </div>;
}
