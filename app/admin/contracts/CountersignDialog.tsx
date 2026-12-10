"use client";
// The photographer's own signature on a contract the client has signed:
// a full name, a typed or drawn signature, and a ticked statement of intent.
// Nothing here signs on its own; "Sign contract" is the only way it happens.

import { useState } from "react";
import { T } from "@/app/admin/adminTheme";
import { SignaturePad } from "@/app/contract/SignaturePad";
import { COUNTERSIGN_INTENT_TEXT, type SignatureMethod } from "@/lib/contracts/constants";
import { G } from "@/lib/portalTheme";
import { errorMessage } from "../invoices/invoicesApi";
import { Button, Dialog, Notice, TextField } from "../invoices/ui";
import { contractsApi } from "./contractsApi";
import { CheckboxField } from "./ui";

const MIN_NAME_CHARS = 2;
const METHOD_LABELS: Record<SignatureMethod, string> = { typed: "Type", drawn: "Draw" };

interface Props {
  contractId: string;
  contractNumber: number;
  /** The fingerprint of the text on screen; a signature for any other text is refused. */
  documentSha256: string;
  photographerName: string;
  onClose: () => void;
  onSigned: (completed: boolean) => void;
}

function MethodToggle({ method, onChange }: { method: SignatureMethod; onChange: (next: SignatureMethod) => void }) {
  return (
    <div className="flex gap-2" role="radiogroup" aria-label="How to sign">
      {(Object.keys(METHOD_LABELS) as SignatureMethod[]).map((option) => (
        <button key={option} type="button" role="radio" aria-checked={method === option} onClick={() => onChange(option)}
          className="rounded-full px-4 py-1.5 text-sm font-semibold"
          style={method === option ? { background: T.action, color: T.actionText } : { background: T.inset, color: T.inkSoft, border: `1px solid ${T.border}` }}>
          {method === option ? "✓ " : ""}{METHOD_LABELS[option]}
        </button>
      ))}
    </div>
  );
}

function TypedSignature({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  return (
    <div className="space-y-2">
      <TextField label="Signature" value={value} onChange={onChange} placeholder="Type your name as your signature" />
      <p className="min-h-12 rounded-xl px-4 py-2 text-2xl italic" aria-hidden style={{ background: G.panel, color: G.ink, border: `1px dashed ${G.inkFaint}`, fontFamily: G.display }}>
        {value}
      </p>
    </div>
  );
}

export function CountersignDialog({ contractId, contractNumber, documentSha256, photographerName, onClose, onSigned }: Props) {
  const [name, setName] = useState(photographerName);
  const [method, setMethod] = useState<SignatureMethod>("typed");
  const [typed, setTyped] = useState("");
  const [drawn, setDrawn] = useState<string | null>(null);
  const [intent, setIntent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const marked = method === "typed" ? typed.trim().length >= MIN_NAME_CHARS : drawn !== null;
  const ready = name.trim().length >= MIN_NAME_CHARS && marked && intent;

  async function sign() {
    setBusy(true);
    setError(null);
    try {
      const result = await contractsApi.countersign(contractId, {
        signer_name: name.trim(), method, signature_text: method === "typed" ? typed.trim() : "", signature_png: method === "drawn" ? drawn : null,
        document_sha256: documentSha256, intent: true,
      });
      onSigned(result.completed);
    } catch (failure) {
      setError(errorMessage(failure));
      setBusy(false);
    }
  }

  return (
    <Dialog title={`Sign contract #${contractNumber}`} onClose={onClose}>
      <div className="space-y-4">
        {error && <Notice tone="red">{error}</Notice>}
        <p className="text-sm" style={{ color: T.inkSoft }}>
          You are signing the text shown on this contract, as the photographer. Your name, your email from Contract settings, the time, your IP address and your browser are recorded with the signature.
        </p>
        <TextField label="Full legal name" value={name} onChange={setName} />
        {/* The pad starts empty each time it is shown, so a drawing made before switching away is dropped with it. */}
        <MethodToggle method={method} onChange={(next) => { setMethod(next); setDrawn(null); }} />
        {method === "typed"
          ? <TypedSignature value={typed} onChange={setTyped} />
          : <SignaturePad onChange={setDrawn} ink={G.ink} paper={G.panel} border={G.inkFaint} />}
        <CheckboxField label={COUNTERSIGN_INTENT_TEXT} checked={intent} onChange={setIntent} />
        <div className="flex justify-end gap-2">
          <Button kind="quiet" onClick={onClose}>Cancel</Button>
          <Button kind="primary" disabled={!ready || busy} onClick={sign}>{busy ? "Signing…" : "Sign contract"}</Button>
        </div>
      </div>
    </Dialog>
  );
}
