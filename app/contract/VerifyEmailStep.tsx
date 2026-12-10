"use client";
// Step one of signing: prove the signer reads the email address the
// agreement was made out to. A code is emailed there, and entering it
// yields a short-lived grant that the signature is submitted with.

import { useState } from "react";
import { C } from "@/lib/colors";
import { CODE_DIGITS, CODE_MINUTES } from "@/lib/contracts/constants";
import { failureMessage, signingApi, type SigningLink } from "./signingApi";

const G = C.document;

interface Props {
  link: SigningLink;
  /** "j•••@gmail.com": where the code will go. */
  emailHint: string;
  onVerified: (grant: string) => void;
}

export function VerifyEmailStep({ link, emailHint, onVerified }: Props) {
  const [sentTo, setSentTo] = useState<string | null>(null);
  // Someone who asked for a code, then came back to this page, can enter it without asking again.
  const [haveCode, setHaveCode] = useState(false);
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  const run = (work: () => Promise<void>) => {
    setBusy(true);
    setProblem(null);
    work().catch((error: unknown) => setProblem(failureMessage(error))).finally(() => setBusy(false));
  };
  const sendCode = () => run(async () => { setSentTo((await signingApi.sendCode(link)).sentTo); setCode(""); });
  const confirm = () => run(async () => onVerified((await signingApi.confirmCode(link, code)).grant));

  return (
    <div>
      <p className="text-sm leading-relaxed" style={{ color: G.inkSoft }}>
        First, confirm it is you. A {CODE_DIGITS}-digit code will be emailed to <strong style={{ color: G.ink }}>{sentTo ?? emailHint}</strong>.
      </p>
      {!sentTo && !haveCode && (
        <div className="mt-4 flex flex-wrap items-center gap-4">
          <button type="button" className="gp-btn" onClick={sendCode} disabled={busy}>{busy ? "Sending…" : "Email me a code"}</button>
          <button type="button" className="text-sm underline" style={{ color: G.inkSoft }} onClick={() => setHaveCode(true)} disabled={busy}>I already have a code</button>
        </div>
      )}
      {(sentTo || haveCode) && (
        <form className="mt-4" onSubmit={(event) => { event.preventDefault(); confirm(); }}>
          <label htmlFor="sxs-code" className="gp-mono">Code from the email</label>
          <div className="mt-2 flex flex-wrap gap-3">
            <input id="sxs-code" className="gp-input" style={{ maxWidth: 200, fontFamily: G.mono, fontSize: 22, letterSpacing: "0.3em" }}
              inputMode="numeric" autoComplete="one-time-code" pattern={`\\d{${CODE_DIGITS}}`} maxLength={CODE_DIGITS} value={code}
              onChange={(event) => setCode(event.target.value.replace(/\D/g, ""))} />
            <button type="submit" className="gp-btn" disabled={busy || code.length !== CODE_DIGITS}>{busy ? "Checking…" : "Confirm"}</button>
          </div>
          <p className="mt-3 text-xs" style={{ color: G.inkFaint }}>
            The code works for {CODE_MINUTES} minutes. Not there? Check spam, or{" "}
            <button type="button" className="underline" onClick={sendCode} disabled={busy}>send a new code</button>.
          </p>
        </form>
      )}
      {problem && <p role="alert" className="mt-3 text-sm" style={{ color: G.red }}>{problem}</p>}
    </div>
  );
}
