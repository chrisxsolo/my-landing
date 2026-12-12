import type { SupabaseClient } from "@supabase/supabase-js";
import { listInvoicesForInquiry } from "./invoices/store";
import { standingOf } from "./invoices/adminView";
import { CONTRACTS_TABLE } from "./contracts/constants";
import { contractDisplayStatus } from "./contracts/status";
import type { ContractRow } from "./contracts/types";
import { GALLERY_TABLES } from "./galleries/constants";
import { acceptedDeliveries } from "./inboxAssistant/evidenceDocuments";

export type ClientResource = {
  id: string;
  label: string;
  status: string;
  href: string;
  practice: boolean;
  issuedAt?: string;
  sentAt?: string;
};
export type ClientResources = {
  signedSession?: { date: string | null; dateLabel?: string; time?: string; location?: string };
  invoices: ClientResource[];
  contracts: ClientResource[];
  galleries: ClientResource[];
};

const deliveryStatus = (status: string, verified: boolean, practice: boolean) =>
  status === "sent" && !verified && !practice ? "delivery unverified" : status;

/** Follow explicit booking/document links, never guess by name or email. */
export async function loadClientResources(
  db: SupabaseClient,
  inquiryId: number,
  today: string,
): Promise<ClientResources> {
  const invoices = await listInvoicesForInquiry(db, inquiryId);
  const invoiceIds = invoices.map(({ invoice }) => invoice.id);
  const contractFilter = [`inquiry_id.eq.${inquiryId}`];
  if (invoiceIds.length)
    contractFilter.push(`invoice_id.in.(${invoiceIds.join(",")})`);
  const contracts = await db
    .from(CONTRACTS_TABLE)
    .select("*").is("deleted_at", null)
    .or(contractFilter.join(","))
    .order("created_at", { ascending: false });
  if (contracts.error) throw contracts.error;
  const contractRows = (contracts.data ?? []) as ContractRow[];
  const galleryFilter = [...contractFilter];
  if (contractRows.length)
    galleryFilter.push(
      `contract_id.in.(${contractRows.map((row) => row.id).join(",")})`,
    );
  const sessionIds = invoices.flatMap(({ invoice }) =>
    invoice.client_session_id ? [invoice.client_session_id] : [],
  );
  if (sessionIds.length)
    galleryFilter.push(`client_session_id.in.(${sessionIds.join(",")})`);
  const galleries = await db
    .from(GALLERY_TABLES.galleries)
    .select("id,title,status,is_practice,expires_at")
    .or(galleryFilter.join(","))
    .neq("status", "deleted")
    .order("updated_at", { ascending: false });
  if (galleries.error) throw galleries.error;
  const signed = contractRows.filter(row =>
    !row.is_practice && contractDisplayStatus(row, today) === "signed"
  );
  const contract = signed.length === 1 ? signed[0] : null;
  const [invoiceMail, contractMail] = await Promise.all([
    acceptedDeliveries(db, "invoice", invoices.map(({ invoice }) => invoice)),
    acceptedDeliveries(db, "contract", contractRows),
  ]);
  return {
    ...(contract && { signedSession: {
      date: contract.session_date,
      dateLabel: contract.variables?.SESSION_DATE,
      time: contract.variables?.SESSION_TIME,
      location: contract.variables?.SESSION_LOCATION,
    } }),
    invoices: invoices.map((record) => ({
      id: record.invoice.id,
      label: `Invoice #${record.invoice.invoice_number}`,
      status: deliveryStatus(standingOf(record, today).display, invoiceMail.has(record.invoice.id), record.invoice.is_practice),
      practice: record.invoice.is_practice === true,
      ...(record.invoice.sent_at && { issuedAt: record.invoice.sent_at }),
      sentAt: invoiceMail.get(record.invoice.id)?.sent_at,
      href: `/admin?tab=invoices&invoice=${record.invoice.id}`,
    })),
    contracts: contractRows.map((row) => ({
      id: row.id,
      label: `Contract #${row.contract_number}`,
      status: deliveryStatus(contractDisplayStatus(row, today), contractMail.has(row.id), row.is_practice),
      practice: row.is_practice === true,
      ...(row.sent_at && { issuedAt: row.sent_at }),
      sentAt: contractMail.get(row.id)?.sent_at,
      href: `/admin?tab=contracts&contract=${row.id}`,
    })),
    galleries: (galleries.data ?? []).map((row) => ({
      id: row.id,
      label: row.title,
      practice: row.is_practice === true,
      status:
        row.status === "published" &&
        row.expires_at &&
        new Date(row.expires_at).getTime() <= Date.now()
          ? "expired"
          : row.status,
      href: `/admin/galleries/${row.id}`,
    })),
  };
}
