"use client";
// Everything that can be done to an invoice, in one bar: save, send, share
// the link, download, and the rarely used things behind "More".

import { ActionMenu } from "../ActionMenu";
import { useState } from "react";
import { T } from "./editorTheme";
import type { InvoiceDetailResponse, EmailKind } from "./invoicesApi";
import { Button, Dialog, TextField } from "./ui";

export interface InvoiceActionHandlers {
  save: () => void;
  discard: () => void;
  issue: () => void;
  email: (kind: EmailKind) => void;
  copyLink: () => void;
  recalculate: () => void;
  rotateLink: () => void;
  duplicate: () => void;
  voidInvoice: (reason: string) => void;
  remove: () => void;
}

interface Props {
  detail: InvoiceDetailResponse;
  dirty: boolean;
  busy: boolean;
  ready: boolean;
  remindersEnabled: boolean;
  pdfUrl: string;
  on: InvoiceActionHandlers;
  onDone: () => void;
  onDesign: () => void;
}


function VoidDialog({ number, onClose, onConfirm }: { number: number; onClose: () => void; onConfirm: (reason: string) => void }) {
  const [reason, setReason] = useState("");
  return (
    <Dialog title={`Void invoice #${number}?`} onClose={onClose}>
      <div className="space-y-4">
        <p className="text-sm" style={{ color: T.inkSoft }}>The client&apos;s link will show the invoice as void. The invoice and its history are kept; this cannot be undone.</p>
        <TextField label="Reason" value={reason} onChange={setReason} placeholder="e.g. Client rescheduled, replaced by a new invoice" />
        <div className="flex justify-end gap-2">
          <Button kind="quiet" onClick={onClose}>Keep it</Button>
          <Button kind="danger" disabled={reason.trim().length < 3} onClick={() => onConfirm(reason.trim())}>Void invoice</Button>
        </div>
      </div>
    </Dialog>
  );
}

function MoreMenu({ detail, busy, dirty, ready, remindersEnabled, pdfUrl, on, onVoid }: Omit<Props, "onDone" | "onDesign"> & { onVoid: () => void }) {
  const { invoice } = detail.record;
  const draft = invoice.status === "draft";
  return (
    <ActionMenu className="relative">
      <summary className="cursor-pointer list-none pointer-coarse:min-h-11 active:opacity-80 py-2 text-sm sm:px-2 sm:text-base" style={{ color: T.inkSoft }}>Actions ▾</summary>
      <div className="absolute left-0 md:left-auto md:right-0 z-20 mt-2 flex w-64 flex-col gap-1 rounded-xl p-2 pointer-coarse:[&>*]:min-h-11 [&>*]:active:opacity-80" style={{ background: T.panelSolid, border: `1px solid ${T.borderStrong}`, boxShadow: T.shadowHover }}>
        {dirty && <Button small kind="quiet" className="text-left" onClick={on.discard} disabled={busy}>Discard changes</Button>}
        {draft && <Button small kind="quiet" className="text-left" disabled={dirty || busy || !ready} onClick={() => on.email("invoice")}>Review &amp; send…</Button>}
        {draft && <Button small kind="quiet" className="text-left" disabled={dirty || busy || !ready} onClick={on.issue}>Issue without emailing</Button>}
        {invoice.status === "sent" && <Button small kind="quiet" className="text-left" disabled={dirty || busy} onClick={on.copyLink}>Copy client link</Button>}
        {detail.bookingPath && <a href={detail.bookingPath} target="_blank" rel="noreferrer" className="px-3 py-2 text-xs" style={{ color: T.inkSoft }}>Open guided session link</a>}
        {invoice.status === "sent" && <Button small kind="quiet" className="text-left" disabled={dirty || busy} onClick={() => on.email("invoice")}>Email invoice…</Button>}
        {invoice.status === "sent" && detail.standing.paidCents > 0 && <Button small kind="quiet" className="text-left" disabled={dirty || busy} onClick={() => on.email("receipt")}>Email receipt…</Button>}
        {remindersEnabled && invoice.status === "sent" && detail.standing.outstandingCents > 0 && <Button small kind="quiet" className="text-left" disabled={dirty || busy} onClick={() => on.email("reminder")}>Draft reminder…</Button>}
        {!dirty && <a href={pdfUrl} target="_blank" rel="noreferrer" className="px-3 py-1 text-xs" style={{ color: T.inkSoft }}>Download PDF</a>}
        {draft && invoice.inquiry_id !== null && <Button small kind="quiet" className="text-left" disabled={busy || dirty} onClick={on.recalculate}>Recalculate from the booking</Button>}
        {invoice.status === "sent" && <Button small kind="quiet" className="text-left" disabled={busy} onClick={on.rotateLink}>Replace the client link</Button>}
        <Button small kind="quiet" className="text-left" disabled={busy || dirty} title={dirty ? "Save or discard your changes first" : undefined} onClick={on.duplicate}>Duplicate as a new draft</Button>
        {invoice.inquiry_id !== null && <a href={`/admin/conversation/${invoice.inquiry_id}`} className="rounded-full px-3 py-1 text-xs font-semibold" style={{ color: T.inkSoft }}>Open the booking</a>}
        {invoice.status === "sent" && <Button small kind="quiet" className="text-left" style={{ color: T.red }} disabled={busy} onClick={onVoid}>Void this invoice</Button>}
        {((draft && !invoice.sent_at) || invoice.status === "void") && <Button small kind="quiet" className="text-left" style={{ color: T.red }} disabled={busy} onClick={on.remove}>{invoice.status === "void" ? "Delete voided invoice" : "Delete this draft"}</Button>}
      </div>
    </ActionMenu>
  );
}

export function InvoiceActions(props: Props) {
  const [voiding, setVoiding] = useState(false);
  const { detail, dirty, busy, on, onDone, onDesign } = props;
  return (
    <div className="flex w-full flex-wrap items-center justify-between gap-x-2 gap-y-1 text-sm sm:w-auto sm:justify-start sm:gap-5">
      <MoreMenu {...props} onVoid={() => setVoiding(true)} />
      <button type="button" onClick={onDesign} className="py-2 text-sm sm:text-base" style={{ color: T.inkSoft }}>Edit Design</button>
      {detail.linkPath && !dirty ? <a href={detail.linkPath} target="_blank" rel="noreferrer" className="py-2 text-sm sm:text-base" style={{ color: T.inkSoft }}>Preview</a>
        : <button type="button" disabled className="py-2 text-sm sm:text-base opacity-50" title="Save changes before previewing">Preview</button>}
      <button type="button" disabled={busy} onClick={onDone} className="min-w-16 px-4 py-2 text-sm sm:min-w-24 sm:text-base font-semibold disabled:opacity-50" style={{ background: T.action, color: T.actionText }}>{busy ? "Saving…" : "Done"}</button>
      {voiding && <VoidDialog number={detail.record.invoice.invoice_number} onClose={() => setVoiding(false)} onConfirm={reason => { setVoiding(false); on.voidInvoice(reason); }} />}
    </div>
  );
}
