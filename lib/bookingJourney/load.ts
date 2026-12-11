import type { SupabaseClient } from "@supabase/supabase-js";
import { CLIENT_SESSION_TABLE, escapeIlikePattern, todayInClientSessionTimeZone, toClientSessionDTO, type ClientSessionRow } from "@/lib/clientSessions";
import { CONTRACTS_TABLE } from "@/lib/contracts/constants";
import { contractLinkPath } from "@/lib/contracts/clientLink";
import { clientContractStatus } from "@/lib/contracts/status";
import type { ContractRow } from "@/lib/contracts/types";
import { standingOf } from "@/lib/invoices/adminView";
import { loadPaymentReports } from "@/lib/invoices/paymentReports";
import type { InvoiceRecord } from "@/lib/invoices/types";
import { GALLERY_TABLES } from "@/lib/galleries/constants";
import { galleryHref } from "@/lib/portalDocuments/present";
import { bookingState } from "./state";

export async function linkedBookingContract(db: SupabaseClient, record: InvoiceRecord) {
  const { data, error } = await db.from(CONTRACTS_TABLE).select("*").is("deleted_at", null).eq("invoice_id", record.invoice.id)
    .eq("is_practice", false).neq("status", "draft").ilike("client_email", escapeIlikePattern(record.invoice.client_email))
    .order("contract_number", { ascending: false }).limit(1).maybeSingle<ContractRow>();
  if (error) throw new Error("The linked agreement could not be checked.");
  return data;
}

async function linkedSession(db: SupabaseClient, record: InvoiceRecord) {
  if (!record.invoice.client_session_id) return null;
  const { data, error } = await db.from(CLIENT_SESSION_TABLE).select("*").eq("id", record.invoice.client_session_id)
    .ilike("client_email", escapeIlikePattern(record.invoice.client_email)).maybeSingle<ClientSessionRow>();
  if (error) throw new Error("Your session could not be loaded.");
  if (!data) return null;
  // Only explicit invoice/session linkage permits private-link session access.
  const galleries = await db.from(GALLERY_TABLES.galleries).select("slug,status,expires_at,is_practice")
    .eq("client_session_id", data.id).eq("is_practice", false).eq("status", "published")
    .ilike("client_email", escapeIlikePattern(record.invoice.client_email)).order("created_at", { ascending: false });
  if (galleries.error) throw new Error("Your gallery could not be checked.");
  return { ...toClientSessionDTO(data), galleryUrl: null, documents: { invoice: null, contract: null, galleryHref: galleryHref(galleries.data ?? [], Date.now()) } };
}

export async function loadBookingJourney(db: SupabaseClient, record: InvoiceRecord) {
  const [contract, reports, session] = await Promise.all([linkedBookingContract(db, record), loadPaymentReports(db, record.invoice.id), linkedSession(db, record)]);
  const today = todayInClientSessionTimeZone();
  const standing = standingOf(record, today);
  const contractStatus = contract ? clientContractStatus(contract, today) : null;
  const pending = reports.some(report => report.status === "pending");
  const booked = Boolean(session && !["inquiry_received", "booking_in_progress"].includes(session.currentStatus));
  const contractHref = contract && (!contract.link_expires_at || Date.parse(contract.link_expires_at) > Date.now()) ? contractLinkPath(contract) : null;
  return { standing, contractStatus, contractHref, pending, session, state: bookingState(standing, contractStatus, pending, booked) };
}
