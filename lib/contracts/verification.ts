// Server-only: proving a signer controls the email address the contract was
// made out to. The client asks for a code, it is emailed to the address on
// the contract and nowhere else, and entering it yields a grant that lets
// them sign once within a short time. Only hashes are stored.

import type { SupabaseClient } from "@supabase/supabase-js";
import { clientContractStatus } from "./status";
import { CODES_PER_HOUR, CODE_EMAIL_KIND, CODE_MAX_ATTEMPTS, CODE_MINUTES, CONTRACT_VERIFICATIONS_TABLE, GRANT_MINUTES } from "./constants";
import { buildCodeEmail } from "./email";
import { isPracticeInbox } from "../practice/constants";
import { resolvePracticeInbox } from "../practice/inbox";
import { claimAndDeliver, type ContractEmailContext } from "./emailSend";
import { ContractError, throwContractError } from "./errors";
import { newSigningCode, newSigningGrant, signingCodeHash } from "./integrity";
import { loadBranding } from "./issue";
import { logContractEvent } from "./store";
import type { ContractRecord } from "./types";

const HOUR_MS = 3_600_000;
const NOT_OPEN = "This contract is not open for signing.";
const CODE_NOT_SENT = "Your code could not be emailed just now. Please try again in a few minutes, or contact the photographer.";
const CODE_REASONS: Readonly<Record<string, string>> = {
  wrong: "That code is not right. Check the email and try again.",
  expired: "That code has expired. Request a new one.",
  locked: "Too many wrong codes. Request a new one.",
};

/** "j•••@gmail.com": enough for the signer to know which inbox to look in. */
export function maskEmail(email: string): string {
  const [name, domain] = email.trim().split("@");
  return domain ? `${name.slice(0, 1)}•••@${domain}` : "your email address";
}

function requireOpen(record: ContractRecord, today: string): void {
  const { contract } = record;
  if (contract.status !== "sent" || clientContractStatus(contract, today) !== "awaiting_signature") throw new ContractError("contract_not_open", 409, NOT_OPEN);
}

async function recentCodes(db: SupabaseClient, contractId: string): Promise<number> {
  const since = new Date(Date.now() - HOUR_MS).toISOString();
  const { count, error } = await db.from(CONTRACT_VERIFICATIONS_TABLE).select("id", { count: "exact", head: true }).eq("contract_id", contractId).gte("created_at", since);
  if (error) throwContractError("count sign-in codes", error);
  return count ?? 0;
}

/** This runs on the client's link, so its refusal names no address. */
async function requirePracticeSigner(context: ContractEmailContext, to: string): Promise<void> {
  const inbox = await resolvePracticeInbox(context.gmail?.tokens);
  if (inbox && isPracticeInbox(to, inbox)) return;
  throw new ContractError("practice_recipient_mismatch", 403, "This practice contract is not addressed to the studio's own inbox, so no code was sent.");
}

/**
 * Emails a fresh code to the address on the contract. Limited per contract
 * per hour in the database, so restarting a server does not reset it.
 */
export async function startVerification(context: ContractEmailContext, record: ContractRecord): Promise<{ sentTo: string }> {
  const { db } = context;
  const { contract } = record;
  requireOpen(record, context.today);
  const practice = contract.is_practice === true;
  // Checked before a code exists: a practice contract's code only ever goes to the photographer's own inbox.
  if (practice) await requirePracticeSigner(context, contract.client_email);
  if (await recentCodes(db, contract.id) >= CODES_PER_HOUR) {
    throw new ContractError("contract_code_limit", 429, "Too many codes were requested. Wait an hour, or contact the photographer.");
  }
  const code = newSigningCode();
  const row = { contract_id: contract.id, email: contract.client_email, code_hash: signingCodeHash(contract.id, code), expires_at: new Date(Date.now() + CODE_MINUTES * 60_000).toISOString() };
  const inserted = await db.from(CONTRACT_VERIFICATIONS_TABLE).insert(row).select("id").single();
  if (inserted.error) throwContractError("create sign-in code", inserted.error);

  const business = await loadBranding(db);
  const email = buildCodeEmail(business.name, code, contract.client_email, practice);
  try {
    await claimAndDeliver(context, contract.id, { kind: CODE_EMAIL_KIND, idempotency_key: `code-${inserted.data.id}`, subject: "Sign-in code" }, contract.client_email, async () => ({ email, fromName: business.name }), practice);
  } catch (error) {
    console.error("[contracts] sign-in code was not emailed:", error instanceof Error ? error.name : "error");
    await db.from(CONTRACT_VERIFICATIONS_TABLE).update({ expires_at: new Date().toISOString() }).eq("id", inserted.data.id);
    throw new ContractError("contract_code_not_sent", 502, CODE_NOT_SENT);
  }
  await logContractEvent(db, contract.id, "code_sent", { to: contract.client_email }, "system");
  return { sentTo: maskEmail(contract.client_email) };
}

/** Checks the code. A right one returns the grant the signer submits with their signature; it is shown once and never stored. */
export async function confirmVerification(db: SupabaseClient, record: ContractRecord, code: string, today: string): Promise<{ grant: string; expiresInMinutes: number }> {
  requireOpen(record, today);
  const { grant, hash } = newSigningGrant();
  const { data, error } = await db.rpc("confirm_contract_verification", {
    p_contract_id: record.contract.id, p_code_hash: signingCodeHash(record.contract.id, code), p_grant_hash: hash,
    p_grant_minutes: GRANT_MINUTES, p_max_attempts: CODE_MAX_ATTEMPTS,
  });
  if (error) throwContractError("check sign-in code", error);
  const answer = data as { ok: boolean; reason?: string };
  if (!answer.ok) throw new ContractError(`contract_code_${answer.reason ?? "wrong"}`, 400, CODE_REASONS[answer.reason ?? "wrong"] ?? CODE_REASONS.wrong);
  return { grant, expiresInMinutes: GRANT_MINUTES };
}
