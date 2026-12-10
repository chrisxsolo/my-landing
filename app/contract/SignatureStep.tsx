"use client";
// The private link grants access. Only the deliberate Sign contract action
// adopts the displayed name and records consent to the agreement.
import { useState } from "react";
import { C } from "@/lib/colors";
import { failureMessage, signingApi, type SigningLink } from "./signingApi";
const G = C.document;
interface Props {
  link: SigningLink; documentSha256: string; clientName: string;
  consentText: string; intentText: string; onSigned: () => void;
}
export function SignatureStep({ link, documentSha256, clientName, consentText, intentText, onSigned }: Props) {
  const [name, setName] = useState(clientName);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const submit = async () => {
    if (busy || name.trim().length < 2) return;
    setBusy(true); setProblem(null);
    try {
      await signingApi.sign(link, { signer_name: name.trim(), method: "typed", signature_text: name.trim(), signature_png: null,
        document_sha256: documentSha256, consent: true, intent: true });
      onSigned();
    } catch (error) { setBusy(false); setProblem(failureMessage(error)); }
  };
  return <div className="space-y-6">
    <div>
      <label htmlFor="sxs-legal-name" className="gp-mono">Your full legal name</label>
      <input id="sxs-legal-name" className="gp-input mt-2" autoComplete="name" maxLength={200} value={name} onChange={event => setName(event.target.value)} />
    </div>
    <div className="px-5 py-7" style={{ background: G.inset, borderBottom: `1px solid ${G.inkFaint}` }}>
      <span className="sxs-script" aria-label={`Your signature: ${name}`}>{name}</span>
    </div>
    <details className="text-sm leading-relaxed" style={{ color: G.inkSoft }}>
      <summary className="cursor-pointer underline">Electronic records and signature disclosure</summary>
      <p className="mt-3 whitespace-pre-line">{consentText}</p>
    </details>
    <p className="text-sm leading-relaxed" style={{ color: G.ink }}>By clicking Sign contract, I adopt the signature shown above, agree to electronic records and signatures, and confirm: {intentText}</p>
    {problem && <p role="alert" className="text-sm" style={{ color: G.red }}>{problem}</p>}
    <button type="button" className="gp-btn w-full sm:w-auto" onClick={submit} disabled={busy || name.trim().length < 2}>{busy ? "Signing…" : "Sign contract"}</button>
  </div>;
}
