// Pure: turns native invoice, contract and gallery records into what the
// client portal shows. Statuses come from the same functions the client's own
// document pages use, so the portal can never disagree with them.

import { clientCanSign, clientContractStatus, type ClientContractStatus } from "@/lib/contracts/status";
import type { ContractRow } from "@/lib/contracts/types";
import { canOpenGallery } from "@/lib/galleries/security";
import type { Gallery } from "@/lib/galleries/types";
import { CLIENT_STATUS_LABELS } from "@/lib/invoices/constants";
import type { InvoiceStanding } from "@/lib/invoices/status";
import type { PortalDocumentTile } from "./types";

export const PORTAL_GALLERY_PATH = "/gallery";

const NOTHING_DUE_LABEL = "No payment due";

const CONTRACT_TILE: Partial<Record<ClientContractStatus, { status: string; action: string }>> = {
  awaiting_signature: { status: "Awaiting your signature", action: "Review & sign" },
  signature_received: { status: "Signed by you", action: "View contract" },
  completed: { status: "Signed", action: "View contract" },
  expired: { status: "Signing deadline passed", action: "View contract" },
};

type Expiring = { link_expires_at: string | null };

const linkOpens = (document: Expiring, now: number) =>
  !document.link_expires_at || Date.parse(document.link_expires_at) > now;

export type InvoiceCandidate = { standing: InvoiceStanding; invoice: Expiring; path: string; pendingPayment?: boolean | null; paymentMethodsReady?: boolean };

/**
 * Prefer an invoice the client can act on, then an outstanding invoice, then
 * the newest issued invoice. `candidates` are newest first.
 */
export function invoiceTile(candidates: readonly InvoiceCandidate[], now: number): PortalDocumentTile | null {
  const issued = candidates.filter(({ standing }) => standing.display !== "draft" && standing.display !== "void" && standing.settlement !== "void");
  const chosen = issued.find((candidate) => invoiceNextStep(candidate, now) === "pay_balance")
    ?? issued.find((candidate) => invoiceNextStep(candidate, now) === "payment_pending")
    ?? issued.find((candidate) => candidate.standing.outstandingCents > 0) ?? issued[0];
  if (!chosen) return null;
  return {
    status: chosen.standing.settlement === "nothing_due" ? NOTHING_DUE_LABEL : CLIENT_STATUS_LABELS[chosen.standing.client],
    href: linkOpens(chosen.invoice, now) ? chosen.path : null,
    action: "View invoice",
    nextStep: invoiceNextStep(chosen, now),
  };
}

function invoiceNextStep(candidate: InvoiceCandidate, now: number): PortalDocumentTile["nextStep"] {
  const { standing, invoice, pendingPayment } = candidate;
  if (!linkOpens(invoice, now) || standing.display === "draft" || standing.display === "void"
    || standing.settlement !== "payment_due" || standing.dueNowCents <= 0) return null;
  if (pendingPayment === true) return "payment_pending";
  return pendingPayment === false && candidate.paymentMethodsReady === true ? "pay_balance" : null;
}

export type ContractCandidate = { contract: ContractRow; path: string };

/** Prefer a signable issued contract, then the newest live contract. `candidates` are newest first. */
export function contractTile(candidates: readonly ContractCandidate[], today: string, now: number): PortalDocumentTile | null {
  const live = candidates.filter(({ contract }) => contract.status === "sent" && CONTRACT_TILE[clientContractStatus(contract, today)]);
  const signable = live.find(({ contract }) => linkOpens(contract, now) && clientCanSign(contract, today));
  const chosen = signable ?? live[0];
  if (!chosen) return null;
  const { contract, path } = chosen;
  const tile = CONTRACT_TILE[clientContractStatus(contract, today)]!;
  return {
    ...tile, href: linkOpens(contract, now) ? path : null,
    nextStep: signable ? "sign_contract" : null,
  };
}

type OpenableGallery = Pick<Gallery, "slug" | "status" | "expires_at" | "is_practice">;

/** The newest gallery the client can open right now. `galleries` are newest first. */
export function galleryHref(galleries: readonly OpenableGallery[], now: number): string | null {
  const open = galleries.find((gallery) => !gallery.is_practice && canOpenGallery(gallery, now));
  return open ? `${PORTAL_GALLERY_PATH}/${open.slug}` : null;
}
