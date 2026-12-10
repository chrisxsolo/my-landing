"use client";
// Step two of signing: agree to electronic records, give a full legal name,
// type or draw a signature, state the intent to sign, and submit. Nothing
// is signed until the last button is pressed.

import { useCallback, useState } from "react";
import { C } from "@/lib/colors";
import type { SignatureMethod } from "@/lib/contracts/constants";
import { SignaturePad } from "./SignaturePad";
import { failureMessage, signingApi, type SigningLink } from "./signingApi";

const G = C.document;

interface Props {
  link: SigningLink;
  grant: string;
  documentSha256: string;
  clientName: string;
  consentText: string;
  intentText: string;
  onSigned: () => void;
  /** The grant stopped working (it expired, or was used): go back to the code step. */
  onGrantLost: (message: string) => void;
}

const METHODS: { key: SignatureMethod; label: string }[] = [{ key: "typed", label: "Type" }, { key: "drawn", label: "Draw" }];

function Check({ checked, onChange, children }: { checked: boolean; onChange: (value: boolean) => void; children: React.ReactNode }) {
  return (
    <label className="flex cursor-pointer items-start gap-3 text-sm leading-relaxed" style={{ color: G.ink }}>
      <input type="checkbox" checked={checked} onChange={(event) => onChange(event.target.checked)} className="mt-1 h-5 w-5 shrink-0" style={{ accentColor: G.accent }} />
      <span>{children}</span>
    </label>
  );
}

export function SignatureStep({ link, grant, documentSha256, clientName, consentText, intentText, onSigned, onGrantLost }: Props) {
  const [name, setName] = useState(clientName);
  const [method, setMethod] = useState<SignatureMethod>("typed");
  const [typed, setTyped] = useState("");
  const [drawn, setDrawn] = useState<string | null>(null);
  const [consent, setConsent] = useState(false);
  const [intent, setIntent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const onDrawn = useCallback((png: string | null) => setDrawn(png), []);

  const hasMark = method === "typed" ? typed.trim().length >= 2 : drawn !== null;
  const ready = consent && intent && name.trim().length >= 2 && hasMark && !busy;
  const [consentLead, ...consentPoints] = consentText.split("\n");

  const submit = () => {
    setBusy(true);
    setProblem(null);
    signingApi.sign(link, {
      grant, signer_name: name.trim(), method, signature_text: method === "typed" ? typed.trim() : "", signature_png: method === "drawn" ? drawn : null,
      document_sha256: documentSha256, consent: true, intent: true,
    }).then(onSigned, (error: unknown) => {
      const message = failureMessage(error);
      setBusy(false);
      if (/verification has expired/i.test(message)) onGrantLost(message);
      else setProblem(message);
    });
  };

  return (
    <div className="space-y-6">
      <p className="text-sm" style={{ color: G.green }}>Your email address is confirmed.</p>

      <fieldset>
        <legend className="gp-mono mb-2">Electronic records and signature</legend>
        <div className="rounded-xl p-4 text-sm leading-relaxed" style={{ background: G.inset, border: `1px solid ${G.insetBorder}`, color: G.inkSoft }}>
          <p>{consentLead}</p>
          <ul className="mt-2 space-y-1.5">{consentPoints.map((line) => <li key={line}>{line}</li>)}</ul>
        </div>
        <div className="mt-3"><Check checked={consent} onChange={setConsent}>I agree to use electronic records and an electronic signature, as described above.</Check></div>
      </fieldset>

      <div>
        <label htmlFor="sxs-legal-name" className="gp-mono">Your full legal name</label>
        <input id="sxs-legal-name" className="gp-input mt-2" autoComplete="name" value={name} onChange={(event) => setName(event.target.value)} />
      </div>

      <div>
        <div className="mb-2 flex items-center justify-between">
          <span className="gp-mono" id="sxs-signature-label">Your signature</span>
          <div role="tablist" aria-label="How to sign" className="flex gap-1 rounded-full p-1" style={{ background: G.inset, border: `1px solid ${G.insetBorder}` }}>
            {METHODS.map(({ key, label }) => (
              <button key={key} type="button" role="tab" aria-selected={method === key} onClick={() => setMethod(key)}
                className="rounded-full px-4 py-1.5 text-xs font-semibold"
                style={method === key ? { background: G.dark, color: G.paperText } : { color: G.inkSoft }}>{label}</button>
            ))}
          </div>
        </div>
        {method === "typed" ? (
          <>
            <input className="gp-input" aria-labelledby="sxs-signature-label" placeholder="Type your name as your signature" value={typed} onChange={(event) => setTyped(event.target.value)} />
            <div className="mt-3 flex h-20 items-end px-2 pb-2" style={{ borderBottom: `1px solid ${G.ink}` }} aria-hidden>
              <span className="sxs-script">{typed}</span>
            </div>
          </>
        ) : (
          <SignaturePad onChange={onDrawn} ink={G.ink} paper={G.panel} border={G.inkFaint} label="Sign here with your finger or mouse" />
        )}
      </div>

      <Check checked={intent} onChange={setIntent}>{intentText}</Check>

      {problem && <p role="alert" className="text-sm" style={{ color: G.red }}>{problem}</p>}
      <button type="button" className="gp-btn w-full sm:w-auto" onClick={submit} disabled={!ready}>{busy ? "Signing…" : "Sign contract"}</button>
    </div>
  );
}
