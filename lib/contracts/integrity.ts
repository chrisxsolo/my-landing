// Server-only: the hashes a contract's integrity rests on.
//
// The document hash is SHA-256 over the contract's frozen text as UTF-8,
// the same bytes Postgres hashes when it issues the contract. Sign-in codes
// and signing grants are stored only as hashes, and a code's hash is keyed
// with a server secret, so a copy of the table cannot be searched for the
// six digits.

import { createHash, createHmac, hkdfSync, randomBytes, randomInt } from "crypto";
import { CODE_DIGITS } from "./constants";

const KEY_LABEL = "soloxsnaps:contract-signing-codes:v1";

export function sha256Hex(data: string | Uint8Array): string {
  return createHash("sha256").update(data).digest("hex");
}

function codeKey(): Buffer {
  const secret = process.env.CLIENT_LINK_SECRET || process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!secret) throw new Error("Contract signing is not configured.");
  return Buffer.from(hkdfSync("sha256", secret, Buffer.alloc(0), KEY_LABEL, 32));
}

/** A fresh sign-in code, digits only, from the system's random source. */
export function newSigningCode(): string {
  return String(randomInt(0, 10 ** CODE_DIGITS)).padStart(CODE_DIGITS, "0");
}

/** What is stored for a code: bound to its contract, so a code for one contract opens no other. */
export function signingCodeHash(contractId: string, code: string): string {
  return createHmac("sha256", codeKey()).update(`${contractId.toLowerCase()}:${code.trim()}`).digest("hex");
}

/** A one-time signing grant and the hash that is stored for it. */
export function newSigningGrant(): { grant: string; hash: string } {
  const grant = randomBytes(32).toString("base64url");
  return { grant, hash: sha256Hex(grant) };
}

export function signingGrantHash(grant: string): string {
  return sha256Hex(grant);
}
