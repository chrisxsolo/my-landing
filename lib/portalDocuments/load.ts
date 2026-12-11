// Server-only: reads the native invoices, contracts and galleries behind a
// client's portal sessions. Only sessions flagged portal_autofill are filled;
// a session without the flag costs no query and shows what it always did.
//
// A document is matched on the email address it is addressed to, so the
// portal never offers a link to anyone but the person it was already sent to.

import type { SupabaseClient } from "@supabase/supabase-js";
import { escapeIlikePattern, todayInClientSessionTimeZone, type ClientSessionRow } from "@/lib/clientSessions";
import { INQUIRIES_TABLE } from "@/lib/clientSessionInquirySeed";
import { contractLinkPath } from "@/lib/contracts/clientLink";
import { listIssuedContractsForClient } from "@/lib/contracts/store";
import type { ContractRow } from "@/lib/contracts/types";
import { GALLERY_TABLES } from "@/lib/galleries/constants";
import type { Gallery } from "@/lib/galleries/types";
import { INVOICE_PAYMENT_REPORTS_TABLE } from "@/lib/invoices/constants";
import { standingOf } from "@/lib/invoices/adminView";
import { invoiceLinkPath } from "@/lib/invoices/clientLink";
import { loadInvoiceSettings, paymentInstructionsFor } from "@/lib/invoices/settings";
import { listIssuedInvoicesForClient } from "@/lib/invoices/store";
import type { InvoiceRecord } from "@/lib/invoices/types";
import { groupBySession, type MatchInquiry } from "./match";
import { contractTile, galleryHref, invoiceTile } from "./present";
import type { PortalDocuments } from "./types";
import { bookingPath } from "@/lib/bookingJourney/access";

const MAX_CLIENT_GALLERIES = 25;
const INQUIRY_COLUMNS = "id,session_type,session_date,date_in_mind";
const GALLERY_COLUMNS = "id,slug,status,expires_at,is_practice,client_session_id,inquiry_id,created_at";

type PortalGallery = Pick<Gallery, "id" | "slug" | "status" | "expires_at" | "is_practice" | "client_session_id" | "inquiry_id">;

type ClientRecords = {
  inquiries: MatchInquiry[];
  invoices: InvoiceRecord[];
  contracts: ContractRow[];
  galleries: PortalGallery[];
  pendingPayments: Map<string, boolean | null>;
  paymentMethodsReady: boolean;
};

async function loadClientRecords(db: SupabaseClient, email: string): Promise<ClientRecords> {
  const pattern = escapeIlikePattern(email);
  const [inquiries, invoices, contracts, galleries] = await Promise.all([
    db.from(INQUIRIES_TABLE).select(INQUIRY_COLUMNS).ilike("email", pattern).returns<MatchInquiry[]>(),
    listIssuedInvoicesForClient(db, pattern),
    listIssuedContractsForClient(db, pattern),
    db.from(GALLERY_TABLES.galleries).select(GALLERY_COLUMNS).eq("is_practice", false).eq("status", "published")
      .ilike("client_email", pattern).order("created_at", { ascending: false }).limit(MAX_CLIENT_GALLERIES)
      .returns<PortalGallery[]>(),
  ]);
  if (inquiries.error) throw new Error(`portal documents: inquiries could not be read (${inquiries.error.message})`);
  if (galleries.error) throw new Error(`portal documents: galleries could not be read (${galleries.error.message})`);
  const [pendingPayments, paymentMethodsReady] = await Promise.all([
    loadPendingPayments(db, invoices), invoices.length ? canAcceptPayments(db) : Promise.resolve(false),
  ]);
  return { inquiries: inquiries.data ?? [], invoices, contracts, galleries: galleries.data ?? [], pendingPayments, paymentMethodsReady };
}

async function canAcceptPayments(db: SupabaseClient): Promise<boolean> {
  try {
    return paymentInstructionsFor(await loadInvoiceSettings(db), 0).methods.length > 0;
  } catch (error) {
    console.error("[portal-documents] could not check payment methods:", error);
    return false;
  }
}

/** A failed report check suppresses a pay prompt without hiding the other documents. */
async function loadPendingPayments(db: SupabaseClient, invoices: readonly InvoiceRecord[]) {
  const entries = await Promise.all(invoices.map(async ({ invoice }) => {
    const { data, error } = await db.from(INVOICE_PAYMENT_REPORTS_TABLE).select("invoice_id")
      .eq("invoice_id", invoice.id).eq("status", "pending").limit(1);
    if (error) console.error("[portal-documents] could not check pending payment:", error.message);
    return [invoice.id, error ? null : Boolean(data?.length)] as const;
  }));
  return new Map<string, boolean | null>(entries);
}

/** The tiles for every auto-filled session of one client. `sessions` is all of that client's sessions. */
function documentsForClient(sessions: readonly ClientSessionRow[], records: ClientRecords, today: string, now: number) {
  const invoices = groupBySession(sessions, records.inquiries, records.invoices.map((record) => ({
    client_session_id: record.invoice.client_session_id, inquiry_id: record.invoice.inquiry_id, record,
  })));
  const contracts = groupBySession(sessions, records.inquiries, records.contracts.map((contract) => ({
    inquiry_id: contract.inquiry_id, contract,
  })));
  const galleries = groupBySession(sessions, records.inquiries, records.galleries);

  const result = new Map<string, PortalDocuments>();
  for (const session of sessions) {
    if (session.portal_autofill !== true) continue;
    const documents: PortalDocuments = {
      invoice: invoiceTile((invoices.get(session.id) ?? []).map(({ record }) => ({
        standing: standingOf(record, today), invoice: record.invoice, path: invoiceLinkPath(record.invoice),
        pendingPayment: records.pendingPayments.get(record.invoice.id) ?? null,
        paymentMethodsReady: records.paymentMethodsReady,
      })), now),
      contract: contractTile((contracts.get(session.id) ?? []).map(({ contract }) => ({
        contract, path: contractLinkPath(contract),
      })), today, now),
      galleryHref: galleryHref(galleries.get(session.id) ?? [], now),
    };
    const chosenInvoice = (invoices.get(session.id) ?? []).find(({ record }) => invoiceLinkPath(record.invoice) === documents.invoice?.href);
    documents.bookingHref = chosenInvoice ? bookingPath(chosenInvoice.record.invoice) : null;
    if (documents.invoice || documents.contract || documents.galleryHref) result.set(session.id, documents);
  }
  return result;
}

/**
 * Session id → what the portal shows for its invoice, contract and gallery.
 * `sessions` must hold every session of each client concerned: whether a
 * client has one session or several decides where a document may be placed.
 */
export async function loadPortalDocuments(
  db: SupabaseClient,
  sessions: readonly ClientSessionRow[],
  now: Date = new Date(),
): Promise<Map<string, PortalDocuments>> {
  const byEmail = new Map<string, ClientSessionRow[]>();
  for (const session of sessions) {
    const email = session.client_email.trim().toLowerCase();
    byEmail.set(email, [...(byEmail.get(email) ?? []), session]);
  }
  const clients = [...byEmail].filter(([, rows]) => rows.some((row) => row.portal_autofill === true));
  const today = todayInClientSessionTimeZone();
  const perClient = await Promise.all(clients.map(async ([email, rows]) =>
    documentsForClient(rows, await loadClientRecords(db, email), today, now.getTime())));
  return new Map(perClient.flatMap((documents) => [...documents]));
}

/**
 * The same, for a caller that must still answer when the documents cannot be
 * read: the failure is logged and the sessions show their stored values.
 */
export async function loadPortalDocumentsSafely(
  db: SupabaseClient,
  sessions: readonly ClientSessionRow[],
): Promise<Map<string, PortalDocuments>> {
  try {
    return await loadPortalDocuments(db, sessions);
  } catch (error) {
    console.error("[portal-documents] could not load linked documents:", error instanceof Error ? error.message : error);
    return new Map(sessions.filter(session => session.portal_autofill).map(session => [session.id, { invoice: null, contract: null, galleryHref: null, unavailable: true }]));
  }
}
