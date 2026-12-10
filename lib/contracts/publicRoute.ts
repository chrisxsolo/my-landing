// Server-only: what every public contract route does around its own work.
// A client holds a link, not an account: each request is slowed per address,
// checked against the link's signature, and answered with headers that keep
// the response out of caches, search engines and Referer headers.

import { NextRequest, NextResponse } from "next/server";
import type { SupabaseClient } from "@supabase/supabase-js";
import { todayInClientSessionTimeZone } from "../clientSessions";
import { isPhotographer, PRIVATE_DOCUMENT_HEADERS } from "../invoices/publicAccess";
import { createSupabaseServerClient } from "../supabaseServer";
import { resolveContractLink, type ContractViewer } from "./clientLink";
import { CLIENT_REHEARSAL_PARAM, asksToRehearse } from "./constants";
import { ContractError } from "./errors";
import { allowContractAction, allowContractLinkRequest } from "./http";
import type { ContractRecord } from "./types";

export interface ContractLinkContext {
  db: SupabaseClient;
  record: ContractRecord;
  /** True when the signed-in photographer is the one looking, and not practising as the client. */
  preview: boolean;
  today: string;
}

export const privateJson = (body: unknown, status = 200) => NextResponse.json(body, { status, headers: PRIVATE_DOCUMENT_HEADERS });
const refuse = (status: number, error: string) => privateJson({ error }, status);

/** Who a request comes from: the admin session it carries, and whether its link asks to practise as the client. */
export function contractViewer(cookies: Parameters<typeof isPhotographer>[0], rehearsalParam: string | string[] | null | undefined): ContractViewer {
  return { photographer: isPhotographer(cookies), rehearse: asksToRehearse(rehearsalParam) };
}

/** The same, for a route handler: the request is read from its own address. */
export const requestViewer = (req: NextRequest): ContractViewer => contractViewer(req.cookies, req.nextUrl.searchParams.getAll(CLIENT_REHEARSAL_PARAM));

/** Refuses a step that belongs to the client when it is the photographer's preview asking. */
export function requireClient({ preview, record }: Pick<ContractLinkContext, "preview" | "record">): void {
  if (!preview) return;
  const how = record.contract.is_practice === true
    ? "Reload this page and choose “Practice as client” at the top, or open the link in a private window, to sign as the client."
    : "Open this link in a private window to act as the client.";
  throw new ContractError("contract_preview", 403, `You are signed in as the photographer. ${how}`);
}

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
    const link = await resolveContractLink(db, token, requestViewer(req));
    if (link.access === "expired") return refuse(410, "This link has expired.");
    if (link.access !== "granted") return refuse(404, "Not found.");
    return await handler({ db, record: link.record, preview: link.preview, today: todayInClientSessionTimeZone() });
  } catch (error) {
    if (error instanceof ContractError) return privateJson({ error: error.message, code: error.code }, error.status);
    console.error("[contracts] client route failed:", error instanceof Error ? error.name : "error");
    return refuse(500, "Something went wrong. Nothing was changed.");
  }
}
