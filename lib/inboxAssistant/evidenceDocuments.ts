import type { SupabaseClient } from "@supabase/supabase-js";
import { CONTRACTS_TABLE, CONTRACT_EMAILS_TABLE } from "@/lib/contracts/constants";
import { INVOICES_TABLE, INVOICE_EMAILS_TABLE } from "@/lib/invoices/constants";

type Kind = "invoice" | "contract";
type Document = { id: string; client_email: string; sent_at: string | null; is_practice?: boolean };
type Invoice = Document & { service_label: string; total_cents: number; status: string };
type Contract = Document & {
  inquiry_id: number | null; invoice_id: string | null; completed_at: string | null;
  client_signed_at: string | null; status: string; superseded_by_id: string | null;
  session_date: string | null; time: string | null; location: string | null;
};
type Delivery = {
  id: string; invoice_id?: string; contract_id?: string; sent_at: string;
  status: string; kind: string; to_email: string; gmail_message_id: string;
};
export type Terms = { date: string | null; time: string | null; location: string | null };
export type Documents = {
  invoiceSent: string | null; contractSent: string | null;
  invoiceIssued?: string | null; contractIssued?: string | null;
  signed: Terms | null; quote: { service: string; totalCents: number } | null;
  refs: string[]; reason?: string;
};

const MAIL = { invoice: INVOICE_EMAILS_TABLE, contract: CONTRACT_EMAILS_TABLE };
const DOCS = { invoice: INVOICES_TABLE, contract: CONTRACTS_TABLE };
const COLUMNS = "id,client_email,status,sent_at,is_practice";
const normalize = (email: string) => email.trim().toLowerCase();
const confirmed = (row: Delivery, email: string) => row.status === "sent"
  && row.gmail_message_id && Number.isFinite(Date.parse(row.sent_at)) && normalize(row.to_email) === normalize(email);

// The native sent_at timestamp is set at issuance, before Gmail can accept
// or reject delivery. Only the original document email supplies this date.
export async function acceptedDeliveries(db: SupabaseClient, kind: Kind, docs: Document[]) {
  const actual = docs.filter(doc => !doc.is_practice && doc.sent_at);
  const results = new Map<string, Delivery>();
  if (!actual.length) return results;
  const column = kind === "invoice" ? "invoice_id" : "contract_id";
  const { data, error } = await db.from(MAIL[kind])
    .select(`id,${column},kind,status,to_email,sent_at,gmail_message_id`)
    .eq("kind", kind).in(column, actual.map(doc => doc.id)).returns<Delivery[]>();
  if (error) throw error;
  for (const row of data ?? []) {
    const doc = actual.find(item => item.id === row[column]);
    if (!doc || !confirmed(row, doc.client_email)) continue;
    const previous = results.get(doc.id);
    if (!previous || Date.parse(row.sent_at) < Date.parse(previous.sent_at)) results.set(doc.id, row);
  }
  return results;
}

async function sentLink(db: SupabaseClient, kind: Kind, id: string, email: string) {
  const column = kind === "invoice" ? "invoice_id" : "contract_id";
  const { data, error } = await db.from(MAIL[kind])
    .select(`${column},status,to_email,sent_at,gmail_message_id`).eq("kind", kind)
    .eq("gmail_message_id", id).returns<Delivery[]>();
  if (error) throw error;
  const ids = (data ?? []).filter(row => confirmed(row, email)).map(row => row[column]);
  if (!ids.length) return [];
  const docs = await db.from(DOCS[kind]).select("inquiry_id,client_email").is("deleted_at", null)
    .eq("is_practice", false).in("id", ids);
  if (docs.error) throw docs.error;
  return (docs.data ?? []).filter(row => normalize(row.client_email) === normalize(email))
    .map(row => row.inquiry_id as number | null);
}

export async function sentDocumentLinks(db: SupabaseClient, id: string, email: string) {
  const matches = await Promise.all([sentLink(db, "invoice", id, email), sentLink(db, "contract", id, email)]);
  return [...new Set(matches.flat())];
}

async function linkedDocuments(db: SupabaseClient, inquiryId: number) {
  const invoices = await db.from(INVOICES_TABLE).select(COLUMNS + ",service_label,total_cents")
    .eq("inquiry_id", inquiryId).eq("is_practice", false).is("deleted_at", null).returns<Invoice[]>();
  if (invoices.error) throw invoices.error;
  const ids = invoices.data.map(row => row.id);
  const selectors = [`inquiry_id.eq.${inquiryId}`, ...(ids.length ? [`invoice_id.in.(${ids.join(",")})`] : [])];
  const contracts = await db.from(CONTRACTS_TABLE)
    .select(COLUMNS + ",inquiry_id,invoice_id,completed_at,client_signed_at,superseded_by_id,session_date,time:variables->>SESSION_TIME,location:variables->>SESSION_LOCATION")
    .eq("is_practice", false).is("deleted_at", null).or(selectors.join(",")).returns<Contract[]>();
  if (contracts.error) throw contracts.error;
  return { invoices: invoices.data, contracts: contracts.data };
}

export async function loadEvidenceDocuments(db: SupabaseClient, inquiryId: number, email: string): Promise<Documents> {
  const { invoices, contracts } = await linkedDocuments(db, inquiryId);
  const linked = contracts.every(contract =>
    (contract.inquiry_id == null || contract.inquiry_id === inquiryId)
    && (!contract.invoice_id || invoices.some(invoice => invoice.id === contract.invoice_id)));
  const matching = [...invoices, ...contracts].every(row => normalize(row.client_email) === normalize(email));
  if (!linked || !matching) {
    return { invoiceSent: null, contractSent: null, quote: null, signed: null, refs: [],
      reason: "Check the linked document recipient and booking." };
  }
  const issued = invoices.filter(row => row.status === "sent");
  const active = contracts.filter(row => row.status === "sent" && !row.superseded_by_id);
  const [invoiceMail, contractMail] = await Promise.all([
    acceptedDeliveries(db, "invoice", issued), acceptedDeliveries(db, "contract", active),
  ]);
  const invoice = issued.length === 1 ? issued[0] : null;
  const contract = active.length === 1 ? active[0] : null;
  const invoiceLog = invoice && invoiceMail.get(invoice.id);
  const contractLog = contract && contractMail.get(contract.id);
  const signed = contract?.completed_at && contract.client_signed_at ? contract : null;
  const ambiguous = issued.length > 1 || active.length > 1;
  const uncertain = (invoice && !invoiceLog) || (contract && !contractLog);
  return {
    invoiceIssued: invoice?.sent_at, contractIssued: contract?.sent_at,
    invoiceSent: invoiceLog?.sent_at ?? null,
    contractSent: contractLog?.sent_at ?? null,
    quote: invoice && invoiceLog && invoice.total_cents > 0 ? { service: invoice.service_label, totalCents: invoice.total_cents } : null,
    signed: signed ? { date: signed.session_date, time: signed.time || null, location: signed.location || null } : null,
    refs: [
      ...(signed ? ["signed:" + signed.id] : []),
      ...(invoiceLog ? ["invoice_email:" + invoiceLog.id] : []),
      ...(contractLog ? ["contract_email:" + contractLog.id] : []),
    ],
    reason: ambiguous ? "Check the multiple active documents for this booking."
      : uncertain ? "Delivery is unverified. Check Gmail Sent and the document history." : undefined,
  };
}
