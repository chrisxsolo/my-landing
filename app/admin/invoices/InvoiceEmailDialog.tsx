"use client";
import { PT } from "@/lib/pacific";
// Review an invoice email before it goes: the recipient, an editable subject
// and message, and the email exactly as the client will see it. Nothing is
// sent until Send is pressed, and one key per dialog means it sends once.

import { useEffect, useState } from "react";
import { T } from "./editorTheme";
import { errorMessage, invoicesApi, type EmailKind, type EmailPreviewResponse } from "./invoicesApi";
import { Button, Dialog, Field, inputClass, inputStyle, Notice, TextField } from "./ui";

const TITLES: Record<EmailKind, string> = { invoice: "Send invoice", reminder: "Send a payment reminder", receipt: "Send a payment receipt" };
const when = (iso: string) => new Date(iso).toLocaleString("en-US", { timeZone: PT, month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });

interface Props {
  invoiceId: string;
  kind: EmailKind;
  /** True when sending will also issue a draft. */
  issues: boolean;
  onClose: () => void;
  onSent: (to: string) => void;
}

function PreviewFrame({ html }: { html: string }) {
  return (
    <iframe title="Email preview" sandbox="" srcDoc={html} className="h-80 w-full rounded-xl" style={{ border: `1px solid ${T.border}`, background: "#f4f1ec" }} />
  );
}

export function InvoiceEmailDialog({ invoiceId, kind, issues, onClose, onSent }: Props) {
  const [key] = useState(() => crypto.randomUUID());
  const [preview, setPreview] = useState<EmailPreviewResponse | null>(null);
  const [subject, setSubject] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [resend, setResend] = useState<string | null>(null);

  useEffect(() => {
    invoicesApi.previewEmail(invoiceId, kind).then((result) => {
      setPreview(result);
      setSubject(result.subject);
      setMessage(result.message);
      setResend(result.lastSentAt);
    }).catch((failure) => setError(errorMessage(failure)));
  }, [invoiceId, kind]);

  async function refresh() {
    setBusy(true);
    try {
      setPreview(await invoicesApi.previewEmail(invoiceId, kind, { subject, message }));
      setError(null);
    } catch (failure) {
      setError(errorMessage(failure));
    } finally {
      setBusy(false);
    }
  }

  async function send() {
    setBusy(true);
    setError(null);
    try {
      const result = await invoicesApi.sendEmail(invoiceId, { kind, idempotency_key: key, subject, message, confirm_resend: resend !== null });
      if (result.outcome === "confirm_resend") setResend(result.lastSentAt);
      else onSent(result.to);
    } catch (failure) {
      setError(errorMessage(failure));
    } finally {
      setBusy(false);
    }
  }

  const blocked = !preview || preview.problems.length > 0;
  const edited = preview !== null && (subject !== preview.subject || message !== preview.message);
  return (
    <Dialog title={TITLES[kind]} onClose={onClose} wide>
      <div className="space-y-4">
        {error && <Notice tone="red">{error}</Notice>}
        {preview?.problems.map((problem) => <Notice key={problem} tone="red">{problem}</Notice>)}
        {resend && <Notice tone="amber">This email was already sent on {when(resend)}. Sending again emails the client a second time.</Notice>}
        {!preview && !error && <p className="text-sm" style={{ color: T.inkSoft }}>Preparing the email…</p>}
        {preview && (
          <>
            <p className="text-sm" style={{ color: T.inkSoft }}>
              To <strong style={{ color: T.ink }}>{preview.to || "no email address"}</strong>, from your connected Gmail.
              {issues && " Sending also issues this draft, so the client's link opens."}
            </p>
            <TextField label="Subject" value={subject} onChange={setSubject} />
            <Field label="Message" hint="The invoice summary and the View invoice button are added below your message.">
              {(id) => <textarea id={id} rows={6} value={message} onChange={(event) => setMessage(event.target.value)} className={inputClass} style={inputStyle} />}
            </Field>
            {edited ? <Button small disabled={busy || !subject.trim() || !message.trim()} onClick={refresh}>Update preview</Button> : null}
            <PreviewFrame html={preview.html} />
          </>
        )}
        <div className="flex justify-end gap-2">
          <Button kind="quiet" onClick={onClose}>Cancel</Button>
          <Button kind="primary" disabled={blocked || busy || !subject.trim() || !message.trim()} onClick={send}>
            {busy ? "Working…" : resend ? "Send again" : "Send email"}
          </Button>
        </div>
      </div>
    </Dialog>
  );
}
