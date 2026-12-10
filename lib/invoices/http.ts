// Server-only: what every admin invoice route does around its own work:
// the admin check, a parsed body, and one way of answering with an error.

import { NextRequest, NextResponse } from "next/server";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { z } from "zod";
import { todayInClientSessionTimeZone } from "../clientSessions";
import { KNOWN_PLACES, type KnownPlace } from "../locations/places";
import { loadKnownPlaces } from "../locations/registry";
import { requireAdmin } from "../requireAdmin";
import { createSupabaseServerClient } from "../supabaseServer";
import { InvoiceError } from "./errors";
import { loadInvoiceRecord } from "./store";
import type { InvoiceRecord } from "./types";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export interface InvoiceRouteContext {
  db: SupabaseClient;
  /** The studio's calendar date, YYYY-MM-DD. */
  today: string;
}

export function invoiceErrorResponse(error: unknown): NextResponse {
  if (error instanceof InvoiceError) return NextResponse.json({ error: error.message, code: error.code }, { status: error.status });
  console.error("[invoices] route failed:", error instanceof Error ? error.message : "unknown error");
  return NextResponse.json({ error: "Something went wrong. Nothing was changed." }, { status: 500 });
}

/** Runs an admin-only invoice handler; an InvoiceError becomes its own status and sentence. */
export async function adminInvoiceRoute(req: NextRequest, handler: (context: InvoiceRouteContext) => Promise<NextResponse>): Promise<NextResponse> {
  const deny = requireAdmin(req);
  if (deny) return deny;
  try {
    return await handler({ db: createSupabaseServerClient(), today: todayInClientSessionTimeZone() });
  } catch (error) {
    return invoiceErrorResponse(error);
  }
}

/** The request body, checked against `schema`; the first problem is what the person is told. */
export async function parseInvoiceBody<S extends z.ZodType>(req: NextRequest, schema: S): Promise<z.infer<S>> {
  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (parsed.success) return parsed.data;
  const issue = parsed.error.issues[0];
  throw new InvoiceError("invoice_invalid_request", 400, issue?.message ?? "The request was not understood.");
}

export async function requireInvoiceRecord(db: SupabaseClient, id: string): Promise<InvoiceRecord> {
  const record = UUID.test(id) ? await loadInvoiceRecord(db, id) : null;
  if (!record) throw new InvoiceError("invoice_not_found", 404, "Invoice not found.");
  return record;
}

/** The verified places travel and location checks compare against. A failed read falls back to the built-in list. */
export async function placesForChecks(db: SupabaseClient): Promise<readonly KnownPlace[]> {
  try {
    return await loadKnownPlaces(db);
  } catch (error) {
    console.error("[invoices] verified places lookup failed:", error instanceof Error ? error.name : "error");
    return KNOWN_PLACES;
  }
}
