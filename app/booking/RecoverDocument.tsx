"use client";
import { useState } from "react";
import type { RecoveryScope } from "@/lib/clientDocumentRecovery";

export function RecoverDocument({ scope, token }: { scope: RecoveryScope; token: string }) {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  async function recover() {
    setBusy(true); setError("");
    try {
      const response = await fetch("/api/client-document-recovery", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ scope, token }) });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Please contact the studio for a fresh link.");
      setMessage(result.message);
    } catch (failure) { setError(failure instanceof Error ? failure.message : "Please try again."); }
    finally { setBusy(false); }
  }
  return <div className="mt-6">
    {!message && <button type="button" className="gp-btn" disabled={busy} onClick={recover}>{busy ? "Requesting…" : "Email me a new link"}</button>}
    {message && <p role="status" className="mt-3">{message}</p>}
    {error && <p role="alert" className="mt-3">{error}</p>}
  </div>;
}
