"use client";
// Everything that can be done to an invoice, in one bar: save, send, share
// the link, download, and the rarely used things behind "More".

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
}

const linkStyle = { borderRadius: "var(--invoice-input-radius, 9999px)", background: T.inset, color: T.ink, border: `1px solid ${T.borderStrong}` } as const;
const linkClass = "rounded-full px-4 py-2 text-sm font-semibold";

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

function MoreMenu({ detail, busy, dirty, on, onVoid }: Pick<Props, "detail" | "busy" | "dirty" | "on"> & { onVoid: () => void }) {
  const { invoice } = detail.record;
  const draft = invoice.status === "draft";
  return (
    <details className="relative">
      <summary className={`${linkClass} cursor-pointer list-none`} style={linkStyle}>Actions ▾</summary>
      <div className="absolute right-0 z-20 mt-2 flex w-64 flex-col gap-1 rounded-xl p-2" style={{ background: T.panelSolid, border: `1px solid ${T.borderStrong}`, boxShadow: T.shadowHover }}>
        {draft && invoice.inquiry_id !== null && <Button small kind="quiet" className="text-left" disabled={busy || dirty} onClick={on.recalculate}>Recalculate from the booking</Button>}
        {invoice.status === "sent" && <Button small kind="quiet" className="text-left" disabled={busy} onClick={on.rotateLink}>Replace the client link</Button>}
        <Button small kind="quiet" className="text-left" disabled={busy || dirty} title={dirty ? "Save or discard your changes first" : undefined} onClick={on.duplicate}>Duplicate as a new draft</Button>
        {invoice.inquiry_id !== null && <a href={`/admin/conversation/${invoice.inquiry_id}`} className="rounded-full px-3 py-1 text-xs font-semibold" style={{ color: T.inkSoft }}>Open the booking</a>}
        {invoice.status === "sent" && <Button small kind="quiet" className="text-left" style={{ color: T.red }} disabled={busy} onClick={onVoid}>Void this invoice</Button>}
        {draft && !invoice.sent_at && <Button small kind="quiet" className="text-left" style={{ color: T.red }} disabled={busy} onClick={on.remove}>Delete this draft</Button>}
      </div>
    </details>
  );
}

export function InvoiceActions({ detail, dirty, busy, ready, remindersEnabled, pdfUrl, on }: Props) {
  const [voiding, setVoiding] = useState(false);
  const { record, standing, linkPath } = detail;
  const { status } = record.invoice;
  const sendable = !dirty && !busy && ready;
  return (
    <div className="flex flex-wrap items-center gap-2">
      {dirty && <Button kind="primary" disabled={busy} onClick={on.save}>{busy ? "Saving…" : "Done · save changes"}</Button>}
      {dirty && <Button kind="quiet" disabled={busy} onClick={on.discard}>Discard</Button>}
      {status === "draft" && !dirty && (
        <>
          <Button kind="primary" disabled={!sendable} onClick={() => on.email("invoice")} title={ready ? undefined : "Fix what is listed under “Not ready to send” first"}>Review &amp; send…</Button>
          <Button disabled={!sendable} onClick={on.issue}>Issue without emailing</Button>
        </>
      )}
      {status === "sent" && !dirty && (
        <>
          <Button onClick={on.copyLink}>Copy client link</Button>
          <Button disabled={busy} onClick={() => on.email("invoice")}>Email invoice…</Button>
          {standing.paidCents > 0 && <Button disabled={busy} onClick={() => on.email("receipt")}>Email receipt…</Button>}
          {remindersEnabled && standing.outstandingCents > 0 && <Button disabled={busy} onClick={() => on.email("reminder")}>Draft reminder…</Button>}
        </>
      )}
      {linkPath && !dirty && <a href={linkPath} target="_blank" rel="noreferrer" className={linkClass} style={linkStyle}>{status === "draft" ? "Preview client page" : "Open client page"}</a>}
      {!dirty && <a href={pdfUrl} target="_blank" rel="noreferrer" className={linkClass} style={linkStyle}>PDF</a>}
      <MoreMenu detail={detail} busy={busy} dirty={dirty} on={on} onVoid={() => setVoiding(true)} />
      {voiding && <VoidDialog number={record.invoice.invoice_number} onClose={() => setVoiding(false)} onConfirm={(reason) => { setVoiding(false); on.voidInvoice(reason); }} />}
    </div>
  );
}
