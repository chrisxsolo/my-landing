// The calls a client's contract page makes from the browser, and the address
// each one goes to (the server page builds the PDF link from the same rule).
// Only a 2xx answer is a success; anything else becomes the sentence the
// server answered with.

import { rehearsalQuery, type SignatureMethod } from "@/lib/contracts/constants";

export interface SignRequest {
  grant: string;
  signer_name: string;
  method: SignatureMethod;
  signature_text: string;
  signature_png: string | null;
  document_sha256: string;
  consent: true;
  intent: true;
}

/** The contract a page is open on. `rehearsal` is the photographer practising as the client; the server decides whether that is allowed. */
export interface SigningLink {
  token: string;
  rehearsal: boolean;
}

/** Where a step of this link is sent, carrying the rehearsal request when there is one. */
export const signingStepUrl = ({ token, rehearsal }: SigningLink, step: string): string => `/api/contract/${token}/${step}${rehearsalQuery(rehearsal)}`;

async function post<T>(link: SigningLink, step: string, body: unknown): Promise<T> {
  const response = await fetch(signingStepUrl(link, step), {
    method: "POST", cache: "no-store", referrerPolicy: "no-referrer",
    headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
  });
  const json = (await response.json().catch(() => null)) as (T & { error?: string }) | null;
  if (response.ok && json) return json;
  throw new Error(json?.error ?? "Something went wrong. Nothing was signed. Please try again.");
}

export const signingApi = {
  sendCode: (link: SigningLink) => post<{ sentTo: string }>(link, "verify", { action: "start" }),
  confirmCode: (link: SigningLink, code: string) => post<{ grant: string; expiresInMinutes: number }>(link, "verify", { action: "confirm", code }),
  sign: (link: SigningLink, request: SignRequest) => post<{ ok: true; completed: boolean }>(link, "sign", request),
  decline: (link: SigningLink, reason: string) => post<{ ok: true }>(link, "decline", { reason }),
};

export const failureMessage = (error: unknown): string => (error instanceof Error ? error.message : "Something went wrong. Please try again.");
