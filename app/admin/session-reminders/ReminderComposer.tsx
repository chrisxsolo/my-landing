"use client";

import { useEffect, useRef, useState } from "react";
import { loadReminderEdits, saveReminderEdits } from "@/lib/sessionReminderDrafts";
import { C } from "@/lib/colors";
import { escapeHtml } from "@/lib/clientDocumentEmail";
import { buildReminderEmail } from "@/lib/reminderEmail";
import { normalizeReminderTiming, type QuickReminderType } from "@/lib/sessionReminderTiming";
import { Button, Field, inputClass, inputStyle, Notice, TextField } from "../invoices/ui";

interface Draft { subject: string; body: string }
interface Props {
  inquiryId: number;
  type: QuickReminderType;
  showToast: (message: string, ok?: boolean) => void;
}

function readSaved(id: number, type: string): Draft | null {
  try {
    return loadReminderEdits(id)[type] ?? null;
  } catch (error) { console.error("[reminders] Could not restore saved draft", error); return null; }
}

function draftHtml(type: QuickReminderType, name: string, body: string) {
  return type === "payment" ? `<p>${escapeHtml(body).replace(/\n/g, "<br>")}</p>` : buildReminderEmail(type, name.split(" ")[0], body);
}

function useReminderDraft(inquiryId: number, type: QuickReminderType) {
  const [draft, setDraft] = useState<Draft | null>(null);
  const [recipient, setRecipient] = useState({ name: "", email: "" });
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/session-reminders", { method: "POST", headers: { "Content-Type": "application/json" }, signal: controller.signal,
      body: JSON.stringify({ inquiry_id: inquiryId, reminder_id: type }) })
      .then(async response => {
        const result = await response.json();
        if (!response.ok) throw new Error(result.error || "Could not prepare reminder.");
        const generated = result.reminders?.find((item: { id: string }) => item.id === type);
        if (!generated) throw new Error("No reminder was returned. Try again.");
        if (controller.signal.aborted) return;
        setRecipient({ name: result.client_name, email: result.client_email });
        setDraft(readSaved(inquiryId, type) ?? { subject: generated.subject, body: normalizeReminderTiming(type, generated.body) });
      }).catch(failure => {
        if (controller.signal.aborted) return;
        console.error("[reminders] Draft failed", failure); setError(failure.message);
      });
    return () => controller.abort();
  }, [inquiryId, type, attempt]);
  return { draft, setDraft, recipient, error, retry: () => { setError(""); setAttempt(value => value + 1); } };
}

export function ReminderComposer({ inquiryId, type, showToast }: Props) {
  const { draft, setDraft, recipient, error, retry } = useReminderDraft(inquiryId, type);
  const [busy, setBusy] = useState(false);
  const [sendError, setSendError] = useState("");
  const [sent, setSent] = useState(false);
  const [preview, setPreview] = useState(false);
  const sending = useRef(false);
  function edit(patch: Partial<Draft>) {
    if (!draft) return;
    const next = { ...draft, ...patch };
    setDraft(next); setSent(false);
    try {
      saveReminderEdits(inquiryId, { [type]: next });
    } catch (failure) { console.error("[reminders] Save failed", failure); showToast("Could not save this draft on this device.", false); }
  }
  async function send() {
    if (!draft || sending.current || sent) return;
    sending.current = true; setBusy(true); setSendError("");
    try {
      const response = await fetch("/api/send-email", { method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ to: recipient.email, ...draft, html: draftHtml(type, recipient.name, draft.body) }) });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Send failed.");
      setSent(true); showToast(`Email sent to ${recipient.name}`);
    } catch (failure) {
      console.error("[reminders] Send failed", failure);
      const message = failure instanceof Error ? failure.message : "Send failed. Check Gmail Sent before retrying.";
      setSendError(message); showToast(message, false);
    } finally { sending.current = false; setBusy(false); }
  }
  if (error) return <Notice tone="red">{error} <Button small onClick={retry}>Try again</Button></Notice>;
  if (!draft) return <p role="status" style={{ color: C.admin.inkSoft }}>Preparing your email…</p>;
  return <div className="space-y-4">
    <p className="text-sm" style={{ color: C.admin.inkSoft }}>To: {recipient.name} · {recipient.email}</p>
    <TextField label="Subject" readOnly={busy} value={draft.subject} onChange={subject => edit({ subject })} />
    <Field label="Message">{id => <textarea id={id} rows={6} className={inputClass} style={inputStyle} value={draft.body} disabled={busy} onChange={event => edit({ body: event.target.value })} />}</Field>
    {preview && <iframe title="Reminder email preview" sandbox="" srcDoc={draftHtml(type, recipient.name, draft.body)} className="h-80 w-full rounded-xl" style={{ background: C.white }} />}
    {sendError && <Notice tone="red">{sendError}</Notice>}
    {sent && <Notice tone="green">Sent via Gmail.</Notice>}
    <div className="flex justify-end gap-2">
      <Button onClick={() => setPreview(value => !value)}>{preview ? "Hide preview" : "Preview"}</Button>
      <Button kind="primary" disabled={busy || sent || !recipient.email || !draft.body.trim() || !draft.subject.trim()} onClick={send}>{busy ? "Sending…" : sent ? "Sent" : "Send via Gmail"}</Button>
    </div>
  </div>;
}
