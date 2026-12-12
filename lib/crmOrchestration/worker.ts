import { GmailError } from "@/lib/inboxAssistant/history";
import { InvoiceError } from "@/lib/invoices/errors";
import type { Outcome } from "./booking";
import { handoffMode } from "./policy";

export type Claim = { id: string; lease: string };
// Leave room for the existing profile, scope and Send As checks before any search.
const CONNECTION_WINDOW_MS = 26000;
export type Queue = {
  claim: () => Promise<Claim | null>;
  process: (claim: Claim) => Promise<Outcome>;
  finish: (claim: Claim, result: Outcome) => Promise<void>;
};

function failure(error: unknown): Outcome {
  if (error instanceof GmailError && [401, 403].includes(error.status)) return { state: "needs_review", reason: "auth" };
  if (error instanceof GmailError && error.status === 404) return { state: "needs_review", reason: "missing" };
  if ((error instanceof GmailError && (error.status === 429 || error.status >= 500)) ||
      (error instanceof InvoiceError && error.status >= 500) ||
      (error instanceof Error && ["TimeoutError", "AbortError"].includes(error.name)) ||
      (error instanceof TypeError && error.message === "fetch failed"))
    return { state: "retry_wait", reason: "temporary" };
  return { state: "failed", reason: "unexpected" };
}

export async function runQueue(queue: Queue, until: number) {
  for (let i = 0; i < 2 && Date.now() + CONNECTION_WINDOW_MS < until && handoffMode() !== "off"; i++) {
    const claim = await queue.claim();
    if (!claim) break;
    let outcome: Outcome;
    try {
      outcome = await queue.process(claim);
    } catch (err) {
      outcome = failure(err);
    }
    if (Date.now() >= until || handoffMode() === "off") break;
    // An interrupted response is ambiguous. Only the lease reaper may recover a missing commit.
    await queue.finish(claim, outcome);
    if (outcome.reason === "auth") break;
  }
}
