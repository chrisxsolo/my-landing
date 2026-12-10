// Server-only: the completed, signed PDF. It is rendered once, when the last
// signature lands, stored in a private bucket, and its SHA-256 is written to
// the contract. Every later download is that stored file, checked against
// the recorded hash before it is served.

import type { SupabaseClient } from "@supabase/supabase-js";
import { CONTRACT_PDF_BUCKET } from "./constants";
import type { ContractBranding } from "./document";
import { buildContractDocument } from "./document";
import { ContractError } from "./errors";
import { sha256Hex } from "./integrity";
import { renderContractPdf } from "./pdf";
import { loadContractEvents, logContractEvent, recordFinalPdf } from "./store";
import type { ContractRecord, ContractSettings } from "./types";

export interface FinalPdfContext { db: SupabaseClient; today: string; settings: ContractSettings; business: ContractBranding }

const storagePath = (record: ContractRecord) => `${record.contract.id}/contract-${record.contract.contract_number}-signed.pdf`;

async function download(db: SupabaseClient, path: string): Promise<Uint8Array | null> {
  const { data, error } = await db.storage.from(CONTRACT_PDF_BUCKET).download(path);
  if (error || !data) return null;
  return new Uint8Array(await data.arrayBuffer());
}

/** The stored copy, refused if it is not byte-for-byte the file whose hash was recorded. */
async function storedCopy({ db }: FinalPdfContext, record: ContractRecord): Promise<Uint8Array> {
  const { contract } = record;
  const bytes = contract.final_pdf_path ? await download(db, contract.final_pdf_path) : null;
  if (bytes && sha256Hex(bytes) === contract.final_pdf_sha256) return bytes;
  await logContractEvent(db, contract.id, "pdf_integrity_failed", { missing: bytes === null }, "system");
  console.error("[contracts] stored PDF failed its integrity check for contract", contract.contract_number);
  throw new ContractError("contract_pdf_integrity", 500, "The stored copy of this contract could not be verified. Contact the photographer.");
}

/**
 * The completed PDF for a fully signed contract: the stored file when there
 * is one, otherwise it is rendered, stored and recorded now. If two requests
 * race, the first file stored is the one both return.
 */
export async function completedContractPdf(context: FinalPdfContext, record: ContractRecord): Promise<Uint8Array> {
  const { db } = context;
  if (!record.contract.completed_at) throw new ContractError("contract_not_completed", 409, "This contract is not fully signed yet.");
  if (record.contract.final_pdf_sha256) return storedCopy(context, record);

  const events = [...await loadContractEvents(db, record.contract.id)].reverse();
  const bytes = await renderContractPdf(buildContractDocument(record, context.settings, context.business, context.today), events);
  const path = storagePath(record);
  const uploaded = await db.storage.from(CONTRACT_PDF_BUCKET).upload(path, bytes, { contentType: "application/pdf", upsert: false });
  const kept = uploaded.error ? await download(db, path) : bytes;
  if (!kept) {
    console.error("[contracts] completed PDF could not be stored:", uploaded.error?.message);
    throw new ContractError("contract_pdf_store_failed", 500, "The signed copy could not be stored. Try again.");
  }
  const recorded = await recordFinalPdf(db, record.contract.id, path, sha256Hex(kept));
  if (recorded.sha256 !== sha256Hex(kept)) throw new ContractError("contract_pdf_integrity", 500, "The stored copy of this contract could not be verified. Contact the photographer.");
  return kept;
}
