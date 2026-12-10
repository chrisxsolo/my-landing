"use client";
// The signing steps on a client's contract page: confirm the email address
// with a code, then consent, sign and submit. The grant from the code step
// lives only in this page's memory; reloading the page asks for a new code.
// A client who does not want to sign can say so instead.

import { useRouter } from "next/navigation";
import { useState } from "react";
import { C } from "@/lib/colors";
import { SignatureStep } from "./SignatureStep";
import { failureMessage, signingApi, type SigningLink } from "./signingApi";
import { VerifyEmailStep } from "./VerifyEmailStep";

const G = C.document;

interface Props {
  link: SigningLink;
  documentSha256: string;
  clientName: string;
  emailHint: string;
  consentText: string;
  intentText: string;
}

function Decline({ link, onDeclined }: { link: SigningLink; onDeclined: () => void }) {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const decline = () => {
    setBusy(true);
    signingApi.decline(link, reason).then(onDeclined, (error: unknown) => { setProblem(failureMessage(error)); setBusy(false); });
  };
  if (!open) {
    return <button type="button" className="text-xs underline" style={{ color: G.inkFaint }} onClick={() => setOpen(true)}>I do not want to sign this agreement</button>;
  }
  return (
    <div className="rounded-xl p-4" style={{ background: G.inset, border: `1px solid ${G.insetBorder}` }}>
      <label htmlFor="sxs-decline-reason" className="text-sm font-semibold" style={{ color: G.ink }}>Decline this agreement</label>
      <p className="mt-1 text-xs" style={{ color: G.inkSoft }}>Nothing will be signed. You can say why, if you like.</p>
      <textarea id="sxs-decline-reason" className="gp-input mt-3" style={{ minHeight: 80, paddingTop: 10 }} maxLength={1000} value={reason} onChange={(event) => setReason(event.target.value)} />
      {problem && <p role="alert" className="mt-2 text-sm" style={{ color: G.red }}>{problem}</p>}
      <div className="mt-3 flex gap-2">
        <button type="button" className="gp-ghost" onClick={decline} disabled={busy}>{busy ? "Declining…" : "Decline agreement"}</button>
        <button type="button" className="gp-ghost" onClick={() => setOpen(false)} disabled={busy}>Keep reading</button>
      </div>
    </div>
  );
}

export function SigningPanel({ link, documentSha256, clientName, emailHint, consentText, intentText }: Props) {
  const router = useRouter();
  const [grant, setGrant] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  // The server page is read again, so what shows next is what was recorded.
  const reload = () => router.refresh();

  return (
    <div>
      {notice && <p role="alert" className="mb-4 text-sm" style={{ color: G.red }}>{notice}</p>}
      {grant === null
        ? <VerifyEmailStep link={link} emailHint={emailHint} onVerified={(value) => { setNotice(null); setGrant(value); }} />
        : <SignatureStep link={link} grant={grant} documentSha256={documentSha256} clientName={clientName} consentText={consentText} intentText={intentText}
            onSigned={reload} onGrantLost={(message) => { setGrant(null); setNotice(message); }} />}
      <div className="mt-8"><Decline link={link} onDeclined={reload} /></div>
    </div>
  );
}
