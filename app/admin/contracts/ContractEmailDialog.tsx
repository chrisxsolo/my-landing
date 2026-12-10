"use client";
// Review a contract email before it goes: the recipient, an editable subject
// and message, and the email exactly as the client will see it. Nothing is
// sent until Send is pressed, and one key per dialog means it sends once.

import { useEffect, useState } from "react";
import { T } from "@/app/admin/adminTheme";
import type { ContractEmailKind } from "@/lib/contracts/constants";
import { G } from "@/lib/portalTheme";
import { errorMessage } from "../invoices/invoicesApi";
import { Button, Dialog, Field, inputClass, inputStyle, Notice, TextField } from "../invoices/ui";
import { contractsApi, type ContractEmailPreview } from "./contractsApi";
import { dateTime } from "./ui";

const TITLES: Record<ContractEmailKind, string> = {
  contract: "Send contract", reminder: "Send a signature reminder", signed: "Send a signed confirmation", completed: "Send the completed contract",
};

export type ContractEmailOutcome = "sent" | "already_sent";

interface Props {
  contractId: string;
  kind: ContractEmailKind;
  /** True when sending will also send out a draft, freezing its text. */
  issues: boolean;
  onClose: () => void;
  onSent: (to: string, outcome: ContractEmailOutcome) => void;
}

function PreviewFrame({ html }: { html: string }) {
  return <iframe title="Email preview" sandbox="" srcDoc={html} className="h-80 w-full rounded-xl" style={{ border: `1px solid ${T.border}`, background: G.page }} />;
}

/** The email being reviewed: the server's preview, the edits on top of it, and the one key it is sent under. */
function useEmailDraft({ contractId, kind, onSent }: Pick<Props, "contractId" | "kind" | "onSent">) {
  const [key] = useState(() => crypto.randomUUID());
  const [preview, setPreview] = useState<ContractEmailPreview | null>(null);
  const [subject, setSubject] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [resend, setResend] = useState<string | null>(null);

  useEffect(() => {
    contractsApi.previewEmail(contractId, kind).then((result) => {
      setPreview(result);
      setSubject(result.subject);
      setMessage(result.message);
      setResend(result.lastSentAt);
    }).catch((failure) => setError(errorMessage(failure)));
  }, [contractId, kind]);

  /** Runs one request with the dialog marked busy; a failure is shown in the dialog. */
  async function attempt(work: () => Promise<void>) {
    setBusy(true);
    setError(null);
    try {
      await work();
    } catch (failure) {
      setError(errorMessage(failure));
    } finally {
      setBusy(false);
    }
  }
  const refresh = () => attempt(async () => setPreview(await contractsApi.previewEmail(contractId, kind, { subject, message })));
  const send = () => attempt(async () => {
    const result = await contractsApi.sendEmail(contractId, { kind, idempotency_key: key, subject, message, confirm_resend: resend !== null });
    if (result.outcome === "confirm_resend") setResend(result.lastSentAt);
    else onSent(result.to, result.outcome);
  });
  return { preview, subject, setSubject, message, setMessage, busy, error, resend, refresh, send };
}

export function ContractEmailDialog({ contractId, kind, issues, onClose, onSent }: Props) {
  const draft = useEmailDraft({ contractId, kind, onSent });
  const { preview, subject, message, busy, error, resend } = draft;
  const written = subject.trim() !== "" && message.trim() !== "";
  const blocked = !preview || preview.problems.length > 0;
  const edited = preview !== null && (subject !== preview.subject || message !== preview.message);
  return (
    <Dialog title={TITLES[kind]} onClose={onClose} wide>
      <div className="space-y-4">
        {error && <Notice tone="red">{error}</Notice>}
        {preview?.problems.map((problem) => <Notice key={problem} tone="red">{problem}</Notice>)}
        {resend && <Notice tone="amber">This email was already sent on {dateTime(resend)}. Sending again emails the client a second time.</Notice>}
        {!preview && !error && <p className="text-sm" style={{ color: T.inkSoft }}>Preparing the email…</p>}
        {preview && (
          <>
            <p className="text-sm" style={{ color: T.inkSoft }}>
              To <strong style={{ color: T.ink }}>{preview.to || "no email address"}</strong>, from your connected Gmail.
              {issues && " Sending also freezes this draft's text and opens the client's link, so the contract can be read and signed."}
            </p>
            <TextField label="Subject" value={subject} onChange={draft.setSubject} />
            <Field label="Message" hint="The contract summary and the button that opens the contract are added below your message.">
              {(id) => <textarea id={id} rows={6} value={message} onChange={(event) => draft.setMessage(event.target.value)} className={inputClass} style={inputStyle} />}
            </Field>
            {edited ? <Button small disabled={busy || !written} onClick={() => void draft.refresh()}>Update preview</Button> : null}
            <PreviewFrame html={preview.html} />
          </>
        )}
        <div className="flex justify-end gap-2">
          <Button kind="quiet" onClick={onClose}>Cancel</Button>
          <Button kind="primary" disabled={blocked || busy || !written} onClick={() => void draft.send()}>
            {busy ? "Working…" : resend ? "Send again" : "Send email"}
          </Button>
        </div>
      </div>
    </Dialog>
  );
}
