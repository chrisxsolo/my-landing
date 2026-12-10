// Browser-side calls a client's contract page makes. Only a 2xx answer is
// a success; anything else becomes the sentence the server answered with.

import type { SignatureMethod } from "@/lib/contracts/constants";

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

async function post<T>(token: string, step: string, body: unknown): Promise<T> {
  const response = await fetch(`/api/contract/${token}/${step}`, {
    method: "POST", cache: "no-store", referrerPolicy: "no-referrer",
    headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
  });
  const json = (await response.json().catch(() => null)) as (T & { error?: string }) | null;
  if (response.ok && json) return json;
  throw new Error(json?.error ?? "Something went wrong. Nothing was signed. Please try again.");
}

export const signingApi = {
  sendCode: (token: string) => post<{ sentTo: string }>(token, "verify", { action: "start" }),
  confirmCode: (token: string, code: string) => post<{ grant: string; expiresInMinutes: number }>(token, "verify", { action: "confirm", code }),
  sign: (token: string, request: SignRequest) => post<{ ok: true; completed: boolean }>(token, "sign", request),
  decline: (token: string, reason: string) => post<{ ok: true }>(token, "decline", { reason }),
};

export const failureMessage = (error: unknown): string => (error instanceof Error ? error.message : "Something went wrong. Please try again.");
