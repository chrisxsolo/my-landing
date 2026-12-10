// Browser-side calls to the practice route. Failures carry the sentence the server answered with.

import type { PracticeDocumentSummary, PracticeKind, PracticeResetResult, StartedPractice } from "@/lib/practice/documents";
import { InvoiceApiError } from "../invoices/invoicesApi";

const BASE = "/api/admin/practice";

export interface PracticeOverview {
  clientName: string;
  /** The connected Gmail address practice documents go to. Null when Gmail is not connected. */
  inbox: string | null;
  invoices: PracticeDocumentSummary[];
  contracts: PracticeDocumentSummary[];
}

async function call<T>(method: "GET" | "POST", body?: unknown): Promise<T> {
  const response = await fetch(BASE, {
    method, cache: "no-store",
    headers: body === undefined ? undefined : { "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const json: unknown = await response.json().catch(() => null);
  if (response.ok) return json as T;
  const failure = (json ?? {}) as { error?: string; code?: string };
  throw new InvoiceApiError(failure.error ?? "The request failed. Nothing was changed.", response.status, failure.code ?? null, json);
}

export const practiceApi = {
  overview: () => call<PracticeOverview>("GET"),
  start: (kind: PracticeKind, fresh = false) => call<StartedPractice>("POST", { action: "start", kind, fresh }),
  reset: () => call<PracticeResetResult>("POST", { action: "reset" }),
};
