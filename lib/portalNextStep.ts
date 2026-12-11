import type { ClientSessionDTO } from "@/lib/clientSessions";

export type PortalNextStep = {
  kind: "sign_contract" | "pay_balance" | "view_gallery" | "payment_pending";
  title: string;
  description: string;
  href: string;
  action: string;
  session: ClientSessionDTO;
};

const COPY = {
  sign_contract: { title: "Sign your contract", description: "Your contract is ready. Review the details and add your signature.", action: "Sign your contract" },
  pay_balance: { title: "Pay your remaining balance", description: "Open your invoice to see your payment schedule and the amount to pay next.", action: "Pay your remaining balance" },
  view_gallery: { title: "View your gallery", description: "Your photos are ready to view.", action: "View your gallery" },
  payment_pending: { title: "Payment awaiting verification", description: "Chris is checking your reported payment. You do not need to send it again.", action: "View payment details" },
} as const;

const PRIORITY: PortalNextStep["kind"][] = ["sign_contract", "pay_balance", "view_gallery", "payment_pending"];

/** Consider every linked session so an older booking's action is never hidden in an accordion. */
export function selectPortalNextStep(sessions: readonly ClientSessionDTO[]): PortalNextStep | null {
  const steps = sessions.flatMap((session) => {
    const documents = session.documents;
    const result: PortalNextStep[] = [];
    for (const document of [documents?.contract, documents?.invoice]) {
      if (document?.nextStep && document.href) {
        result.push({ kind: document.nextStep, ...COPY[document.nextStep], href: document.href, session });
      }
    }
    // A manually stored gallery URL has no publication or expiry evidence.
    if (documents?.galleryHref) {
      result.push({ kind: "view_gallery", ...COPY.view_gallery, href: documents.galleryHref, session });
    }
    return result;
  });
  for (const kind of PRIORITY) {
    const step = steps.find((candidate) => candidate.kind === kind);
    if (step) return step;
  }
  return null;
}
