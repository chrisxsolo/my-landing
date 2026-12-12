import type { SupabaseClient } from "@supabase/supabase-js";
import { listInvoicesForInquiry } from "./invoices/store";
import { standingOf } from "./invoices/adminView";
import { CONTRACTS_TABLE } from "./contracts/constants";
import { contractDisplayStatus } from "./contracts/status";
import type { ContractRow } from "./contracts/types";
import { GALLERY_TABLES } from "./galleries/constants";

export type ClientResource = {
  id: string;
  label: string;
  status: string;
  href: string;
  practice: boolean;
  sentAt?: string;
};
export type ClientResources = {
  signedSession?: { date: string | null; dateLabel?: string; time?: string; location?: string };
  invoices: ClientResource[];
  contracts: ClientResource[];
  galleries: ClientResource[];
};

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
      status: standingOf(record, today).display,
      practice: record.invoice.is_practice === true,
      ...(!record.invoice.is_practice && record.invoice.sent_at && { sentAt: record.invoice.sent_at }),
      href: `/admin?tab=invoices&invoice=${record.invoice.id}`,
    })),
    contracts: contractRows.map((row) => ({
      id: row.id,
      label: `Contract #${row.contract_number}`,
      status: contractDisplayStatus(row, today),
      practice: row.is_practice === true,
      ...(!row.is_practice && row.sent_at && { sentAt: row.sent_at }),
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
