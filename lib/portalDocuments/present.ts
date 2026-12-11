// Pure: turns native invoice, contract and gallery records into what the
// client portal shows. Statuses come from the same functions the client's own
// document pages use, so the portal can never disagree with them.

import { clientContractStatus, type ClientContractStatus } from "@/lib/contracts/status";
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

export type InvoiceCandidate = { standing: InvoiceStanding; invoice: Expiring; path: string };

/**
 * One invoice per session: the newest that still has a balance, otherwise the
 * newest. `candidates` are issued invoices, newest first.
 */
export function invoiceTile(candidates: readonly InvoiceCandidate[], now: number): PortalDocumentTile | null {
  const chosen = candidates.find((candidate) => candidate.standing.outstandingCents > 0) ?? candidates[0];
  if (!chosen || chosen.standing.settlement === "void") return null;
  return {
    status: chosen.standing.settlement === "nothing_due" ? NOTHING_DUE_LABEL : CLIENT_STATUS_LABELS[chosen.standing.client],
    href: linkOpens(chosen.invoice, now) ? chosen.path : null,
    action: "View invoice",
  };
}

export type ContractCandidate = { contract: ContractRow; path: string };

/** The newest issued contract that is still the live one. `candidates` are newest first. */
export function contractTile(candidates: readonly ContractCandidate[], today: string, now: number): PortalDocumentTile | null {
  for (const { contract, path } of candidates) {
    const tile = CONTRACT_TILE[clientContractStatus(contract, today)];
    if (tile) return { ...tile, href: linkOpens(contract, now) ? path : null };
  }
  return null;
}

type OpenableGallery = Pick<Gallery, "slug" | "status" | "expires_at" | "is_practice">;

/** The newest gallery the client can open right now. `galleries` are newest first. */
export function galleryHref(galleries: readonly OpenableGallery[], now: number): string | null {
  const open = galleries.find((gallery) => !gallery.is_practice && canOpenGallery(gallery, now));
  return open ? `${PORTAL_GALLERY_PATH}/${open.slug}` : null;
}
