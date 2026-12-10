// Private links to client documents (/invoice/<token>, later /contract and
// /booking). Server-only.
//
// A token is the document's id followed by a signature over its id, the kind
// of document and its link version. Nothing secret is stored in the database:
// a leaked table cannot be turned into working links, a link cannot be
// guessed or altered, and bumping a document's link_version (Replace link)
// makes every earlier link for it stop working.
//
// The signing key is derived from a server-only secret, CLIENT_LINK_SECRET
// when it is set and otherwise the Supabase service-role key, through HKDF
// with a label of its own. The derived key is used for nothing else.

import { createHmac, hkdfSync, timingSafeEqual } from "crypto";

export type ClientDocumentScope = "invoice" | "contract" | "booking";

const KEY_LABEL = "soloxsnaps:client-document-links:v1";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ID_CHARS = 22; // 16 bytes, base64url
const SIGNATURE_BYTES = 16;
const SIGNATURE_CHARS = 22;
const TOKEN = new RegExp(`^[A-Za-z0-9_-]{${ID_CHARS + SIGNATURE_CHARS}}$`);

function signingKey(): Buffer {
  const secret = process.env.CLIENT_LINK_SECRET || process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!secret) throw new Error("Client document links are not configured.");
  return Buffer.from(hkdfSync("sha256", secret, Buffer.alloc(0), KEY_LABEL, 32));
}

function sign(scope: ClientDocumentScope, id: string, version: number): Buffer {
  return createHmac("sha256", signingKey()).update(`${scope}:${id.toLowerCase()}:${version}`).digest().subarray(0, SIGNATURE_BYTES);
}

function idToCompact(id: string): string {
  return Buffer.from(id.replace(/-/g, ""), "hex").toString("base64url");
}

function compactToId(compact: string): string | null {
  const hex = Buffer.from(compact, "base64url").toString("hex");
  if (hex.length !== 32) return null;
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

/** The link token for one document at its current link version. */
export function mintDocumentToken(scope: ClientDocumentScope, id: string, version: number): string {
  if (!UUID.test(id)) throw new Error("A client link needs a document id.");
  return `${idToCompact(id)}${sign(scope, id, version).toString("base64url")}`;
}

/** The document id a token names, or null when it is not shaped like a token. Proves nothing until verified. */
export function documentIdFromToken(token: string): string | null {
  return TOKEN.test(token) ? compactToId(token.slice(0, ID_CHARS)) : null;
}

/** Whether the token is the genuine link for this document at this version. Constant-time. */
export function verifyDocumentToken(scope: ClientDocumentScope, token: string, id: string, version: number): boolean {
  if (!TOKEN.test(token) || documentIdFromToken(token) !== id.toLowerCase()) return false;
  const given = Buffer.from(token.slice(ID_CHARS), "base64url");
  const expected = sign(scope, id, version);
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) return false;
  // One spelling per link: base64url's spare trailing bits would otherwise let a few look-alike tokens through.
  return token === `${idToCompact(id)}${expected.toString("base64url")}`;
}
