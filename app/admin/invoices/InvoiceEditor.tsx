"use client";
// A paper-style invoice workspace with payment history below the editable form.

import { BookingLink } from "@/app/admin/booking-approvals/Queue";
import { useRef, useState } from "react";
import { T } from "./editorTheme";
import { InvoiceWorkspace } from "./InvoiceWorkspace";
import { useInvoiceToast } from "./useInvoiceToast";
import styles from "./invoiceWorkspace.module.css";
import { InvoiceFormSections, InvoiceAdvancedOptions } from "./InvoiceFormSections";
import { formatCents } from "@/lib/invoices/money";
import { InvoiceActions, type InvoiceActionHandlers } from "./InvoiceActions";
import { InvoiceChecks } from "./InvoiceChecks";
import { InvoiceEmailDialog } from "./InvoiceEmailDialog";
import { InvoiceHistory } from "./InvoiceHistory";
import { InvoicePaymentReportsPanel, type ReportHandlers } from "./InvoicePaymentReportsPanel";
import { InvoicePaymentsPanel } from "./InvoicePaymentsPanel";
import { invoicesApi, type EmailKind, type InvoiceDetailResponse, type PaymentResponse } from "./invoicesApi";
import type { InvoicePaymentReportRow } from "@/lib/invoices/types";
import { RecordPaymentDialog } from "./RecordPaymentDialog";
import { Notice, StatusChip } from "./ui";
import { useInvoiceEditor, type InvoiceEditorState } from "./useInvoiceEditor";
import { PracticeBadge, PracticeNotice } from "../practice/PracticeBadge";

interface Props {
  id: string;
  showToast: (msg: string, ok?: boolean) => void;
  onBack: () => void;
  /** Opens another invoice in this editor (a copy just made). */
  onOpen: (id: string) => void;
  onChanged: () => void;
  onOpenSettings: () => void;
}

function useHandlers(editor: InvoiceEditorState, props: Props, openEmail: (kind: EmailKind) => void): InvoiceActionHandlers {
  const { id, showToast, onBack, onChanged, onOpen } = props;
  const linkPath = editor.detail?.linkPath ?? null;
  // One copy per click, however fast the second click comes.
  const copying = useRef(false);
  return {
    save: () => void editor.save(),
    discard: editor.discard,
    issue: () => void editor.act(() => invoicesApi.issue(id), "Invoice issued. The client link now works; no email was sent."),
    email: openEmail,
    copyLink: () => {
      if (!linkPath) return;
      navigator.clipboard.writeText(`${window.location.origin}${linkPath}`).then(() => showToast("Client link copied ✓"), () => showToast("Could not copy the link", false));
    },
    recalculate: () => void editor.act(() => invoicesApi.recalculate(id), "Recalculated from the booking ✓"),
    rotateLink: () => {
      if (window.confirm("Replace the client link? The link already sent to the client will stop working.")) void editor.act(() => invoicesApi.rotateLink(id), "Client link replaced. Send the client the new one.");
    },
    duplicate: () => {
      if (copying.current) return;
      copying.current = true;
      invoicesApi.duplicate(id).then((copy) => { showToast(`Draft #${copy.number} created as a copy. Nothing was sent.`); onChanged(); onOpen(copy.id); }, (failure: Error) => showToast(failure.message, false))
        .finally(() => { copying.current = false; });
    },
    voidInvoice: (reason) => void editor.act(() => invoicesApi.voidInvoice(id, reason), "Invoice voided"),
    remove: () => {
      if (!window.confirm(editor.detail?.record.invoice.status === "void" ? "Delete this voided invoice from your workspace? Its history is retained for your records. Any pending payment reports will be dismissed without recording money." : "Delete this draft? This cannot be undone.")) return;
      invoicesApi.remove(id).then(() => { showToast("Invoice deleted"); onChanged(); onBack(); }, (failure: Error) => showToast(failure.message, false));
    },
  };
}

function reportHandlers(editor: InvoiceEditorState, id: string, review: (report: InvoicePaymentReportRow) => void): ReportHandlers {
  return {
    review,
    dismiss: (reportId, note) => void editor.act(() => invoicesApi.dismissReport(id, reportId, note), "Report dismissed. Nothing was recorded."),
    link: (reportId, paymentId) => void editor.act(() => invoicesApi.linkReport(id, reportId, paymentId), "Report linked to the recorded payment ✓"),
    retryNotice: (reportId) => void editor.act(() => invoicesApi.retryReportNotice(id, reportId), "Email sent ✓"),
  };
}

type Recorded = Extract<PaymentResponse, { paymentId: number }>;

function recordedToast(result: Recorded): { message: string; ok: boolean } {
  if (result.report && !result.report.resolved) {
    return { message: `Payment recorded, but the client's report is still open: ${result.report.error} Use "Link to recorded payment" to close it.`, ok: false };
  }
  if (result.outcome === "already_recorded") return { message: "That payment was already recorded", ok: true };
  return { message: result.bookingUpdated ? "Payment recorded ✓ Booking marked paid" : "Payment recorded ✓", ok: true };
}

/** What the photographer must know before touching this invoice: void, unpayable, or about to change what the client sees. */
function EditorNotices({ detail, dirty }: { detail: InvoiceDetailResponse; dirty: boolean }) {
  const { invoice } = detail.record;
  const issued = invoice.status === "sent";
  return (
    <>
      {invoice.is_practice && <PracticeNotice kind="invoice" inbox={invoice.client_email} />}
      {invoice.status === "void" && <Notice tone="red">This invoice is void{invoice.void_reason ? `: ${invoice.void_reason}` : ""}. It is kept for the record and cannot be changed.</Notice>}
      {issued && detail.standing.settlement === "schedule_missing" && (
        <Notice tone="red">
          This issued invoice has a balance of {formatCents(detail.standing.outstandingCents)} but no payment schedule that covers it, so the client cannot pay from their link and is told to contact you.
          Fix the payment schedule below and save.
        </Notice>
      )}
      {issued && dirty && <Notice tone="amber">This invoice has been issued. Saving changes what the client sees at their link; the version they were sent is kept in the history.</Notice>}
    </>
  );
}

/** The money side: what the client says they sent, what the photographer has verified, and the history of both. */
function MoneyColumn({ id, detail, editor, onRecord }: { id: string; detail: InvoiceDetailResponse; editor: InvoiceEditorState; onRecord: (report: InvoicePaymentReportRow | null) => void }) {
  const busy = editor.busy || editor.dirty;
  return (
    <div className="min-w-0 space-y-6">
      <InvoicePaymentReportsPanel detail={detail} busy={busy} on={reportHandlers(editor, id, onRecord)} />
      <InvoicePaymentsPanel detail={detail} busy={busy} onRecord={() => onRecord(null)}
        onReverse={(paymentId, reason) => void editor.act(() => invoicesApi.reversePayment(id, paymentId, reason), "Payment reversed")}
        onAttach={(paymentId) => void editor.act(() => invoicesApi.attachPayment(id, paymentId), "Payment applied to this invoice ✓")} />
      <InvoiceHistory events={detail.events} emails={detail.emails} />
    </div>
  );
}

export function InvoiceEditor(props: Props) {
  const { id, onBack, onChanged, onOpenSettings } = props;
  const { showToast, notice } = useInvoiceToast(props.showToast);
  const editor = useInvoiceEditor(id, showToast, onChanged);
  const [emailKind, setEmailKind] = useState<EmailKind | null>(null);
  const [recording, setRecording] = useState<{ report: InvoicePaymentReportRow | null } | null>(null);
  const handlers = useHandlers(editor, { ...props, showToast }, setEmailKind);
  const { detail, form, check } = editor;
  if (!detail || !form || !check) return <InvoiceWorkspace><button type="button" onClick={onBack} className="m-6 p-2">← Back to invoices</button><p className="py-20 text-center" style={{ color: T.inkSoft }}>Loading invoice…</p>{notice}</InvoiceWorkspace>;

  const { invoice } = detail.record;
  const isVoid = invoice.status === "void";
  const ready = check.blockers.length === 0 && detail.settingsProblems.length === 0;
  const back = () => { if (!editor.dirty || window.confirm("Leave without saving your changes?")) onBack(); };
  return (
    <InvoiceWorkspace>
      {notice}
      <header className={styles.header}>
        <div className="flex min-w-0 items-center gap-2 sm:gap-4">
          <button type="button" aria-label="Back to invoices" onClick={back} className="p-2 text-2xl" style={{ color: T.inkFaint }}>←</button>
          <div><h1 className="flex flex-wrap items-center gap-2 text-xl font-medium sm:gap-4 sm:text-[22px]" style={{ color: T.inkSoft }}>
            Invoice #{invoice.invoice_number} <StatusChip status={detail.standing.display} />{invoice.is_practice && <PracticeBadge />}
          </h1><p className="mt-0.5 break-words text-sm" style={{ color: T.inkFaint }}>{invoice.service_label || "No project"}{editor.dirty ? " · Unsaved changes" : ""}</p></div>
        </div>
        <InvoiceActions detail={detail} dirty={editor.dirty} busy={editor.busy} ready={ready} remindersEnabled={detail.remindersEnabled} pdfUrl={invoicesApi.pdfUrl(id)} on={handlers}
          onDone={() => { if (editor.dirty) void editor.save().then(saved => { if (saved) onBack(); }); else onBack(); }}
          onDesign={() => { if (!editor.dirty || window.confirm("Leave without saving your changes?")) onOpenSettings(); }} />
      </header>

      <div className={styles.content}>
        <EditorNotices detail={detail} dirty={editor.dirty} />
        <BookingLink id={invoice.id} />
        <fieldset disabled={isVoid || editor.busy} className="min-w-0 space-y-6">
          {!isVoid && (check.blockers.length > 0 || check.warnings.length > 0 || detail.settingsProblems.length > 0 || (invoice.status === "draft" && (invoice.pricing_snapshot?.warnings.length ?? 0) > 0)) && (
            <InvoiceChecks check={check} settingsProblems={detail.settingsProblems} onOpenSettings={onOpenSettings} issued={invoice.status === "sent"}
              resolverWarnings={invoice.status === "draft" ? invoice.pricing_snapshot?.warnings ?? [] : []}
              onResolve={(reason) => editor.setFields({ review_reasons: form.fields.review_reasons.filter((entry) => entry !== reason) })} />
          )}
          <InvoiceFormSections editor={editor} form={form} practice={invoice.is_practice === true} />
          <div className="pt-10"><InvoiceAdvancedOptions editor={editor} form={form} onOpenSettings={() => { if (!editor.dirty || window.confirm("Leave without saving your changes?")) onOpenSettings(); }} /></div>
        </fieldset>
        <details className="border-t pt-6" style={{ borderColor: T.border }}><summary className="cursor-pointer text-lg font-semibold">Payments &amp; history</summary><div className="pt-6"><MoneyColumn id={id} detail={detail} editor={editor} onRecord={(report) => setRecording({ report })} /></div></details>
      </div>
      {emailKind && (
        <InvoiceEmailDialog invoiceId={id} kind={emailKind} issues={invoice.status === "draft"} onClose={() => { setEmailKind(null); void editor.reload(); }}
          onSent={(to) => { setEmailKind(null); showToast(`Email sent to ${to} ✓`); onChanged(); void editor.reload(); }} />
      )}
      {recording && (
        <RecordPaymentDialog invoiceId={id} invoiceNumber={invoice.invoice_number} today={detail.today} outstandingCents={detail.standing.outstandingCents} report={recording.report}
          suggestedCents={recording.report?.amount_cents ?? (detail.standing.dueNowCents || detail.standing.outstandingCents)} onClose={() => setRecording(null)}
          onRecorded={(result) => {
            setRecording(null);
            const toast = recordedToast(result);
            showToast(toast.message, toast.ok);
            onChanged();
            void editor.reload();
          }} />
      )}
    </InvoiceWorkspace>
  );
}
