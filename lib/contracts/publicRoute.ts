// Server-only: what every public contract route does around its own work.
// A client holds a link, not an account: each request is slowed per address,
// checked against the link's signature, and answered with headers that keep
// the response out of caches, search engines and Referer headers.

import { NextRequest, NextResponse } from "next/server";
import type { SupabaseClient } from "@supabase/supabase-js";
import { todayInClientSessionTimeZone } from "../clientSessions";
import { isPhotographer, PRIVATE_DOCUMENT_HEADERS } from "../invoices/publicAccess";
import { createSupabaseServerClient } from "../supabaseServer";
import { resolveContractLink } from "./clientLink";
import { ContractError } from "./errors";
import { allowContractAction, allowContractLinkRequest } from "./http";
import type { ContractRecord } from "./types";

export interface ContractLinkContext {
  db: SupabaseClient;
  record: ContractRecord;
  /** True when the signed-in photographer is the one looking. */
  preview: boolean;
  today: string;
}

export const privateJson = (body: unknown, status = 200) => NextResponse.json(body, { status, headers: PRIVATE_DOCUMENT_HEADERS });
const refuse = (status: number, error: string) => privateJson({ error }, status);

/**
 * Runs `handler` for a genuine contract link. `action` names a step that
 * changes something (a code, a signature), which is limited more tightly
 * than reading. A link that does not verify gets the same bare 404 as a
 * contract that does not exist.
 */
export async function contractLinkRoute(req: NextRequest, token: string, action: string | null, handler: (context: ContractLinkContext) => Promise<NextResponse>): Promise<NextResponse> {
  const allowed = action ? allowContractAction(req.headers, action) : allowContractLinkRequest(req.headers);
  if (!allowed) return refuse(429, "Too many requests. Wait a minute and try again.");
  try {
    const db = createSupabaseServerClient();
    const link = await resolveContractLink(db, token, isPhotographer(req.cookies));
    if (link.access === "expired") return refuse(410, "This link has expired.");
    if (link.access !== "granted") return refuse(404, "Not found.");
    return await handler({ db, record: link.record, preview: link.preview, today: todayInClientSessionTimeZone() });
  } catch (error) {
    if (error instanceof ContractError) return privateJson({ error: error.message, code: error.code }, error.status);
    console.error("[contracts] client route failed:", error instanceof Error ? error.name : "error");
    return refuse(500, "Something went wrong. Nothing was changed.");
  }
}
