// Names and fixed vocabularies for native invoices. One place, so a table
// name or a status is never typed as a bare string elsewhere.

export const INVOICES_TABLE = "invoices";
export const INVOICE_ITEMS_TABLE = "invoice_items";
export const INVOICE_SCHEDULE_TABLE = "invoice_schedule";
export const INVOICE_EVENTS_TABLE = "invoice_events";
export const INVOICE_EMAILS_TABLE = "invoice_emails";
export const INVOICE_SETTINGS_TABLE = "invoice_settings";
export const INVOICE_PAYMENT_REPORTS_TABLE = "invoice_payment_reports";
export const LEDGER_TABLE = "payments";
/** Simulated payments on practice invoices. Never the ledger. */
export const INVOICE_PRACTICE_PAYMENTS_TABLE = "invoice_practice_payments";
export const PRACTICE_PAYMENT_SOURCE = "practice";

export const INVOICE_STORED_STATUSES = ["draft", "sent", "void"] as const;
export type InvoiceStoredStatus = (typeof INVOICE_STORED_STATUSES)[number];

/** What the admin sees: the stored status refined by views, payments and due dates. */
export const INVOICE_DISPLAY_STATUSES = ["draft", "sent", "viewed", "partially_paid", "paid", "overdue", "void"] as const;
export type InvoiceDisplayStatus = (typeof INVOICE_DISPLAY_STATUSES)[number];

export const INVOICE_STATUS_LABELS: Record<InvoiceDisplayStatus, string> = {
  draft: "Draft",
  sent: "Sent",
  viewed: "Viewed",
  partially_paid: "Partially paid",
  paid: "Paid",
  overdue: "Overdue",
  void: "Void",
};

/** What the client sees on their invoice. They never see "draft", "sent" or "viewed". */
export const CLIENT_INVOICE_STATUSES = ["unpaid", "partially_paid", "paid", "overdue", "void"] as const;
export type ClientInvoiceStatus = (typeof CLIENT_INVOICE_STATUSES)[number];

export const CLIENT_STATUS_LABELS: Record<ClientInvoiceStatus, string> = {
  unpaid: "Unpaid",
  partially_paid: "Partially paid",
  paid: "Paid",
  overdue: "Overdue",
  void: "Void",
};

export const INVOICE_ITEM_KINDS = ["package", "add_on", "travel", "custom", "discount"] as const;
export type InvoiceItemKind = (typeof INVOICE_ITEM_KINDS)[number];

export const INVOICE_SCHEDULE_KINDS = ["retainer", "balance", "installment", "full"] as const;
export type InvoiceScheduleKind = (typeof INVOICE_SCHEDULE_KINDS)[number];

/** Ledger method labels, spelled the way the Revenue dashboard already groups them. */
export const INVOICE_PAYMENT_METHODS = ["Zelle", "Venmo", "Cash", "Other"] as const;
export type InvoicePaymentMethod = (typeof INVOICE_PAYMENT_METHODS)[number];

/** The methods a client can be given instructions for. */
export const CLIENT_PAYMENT_METHODS = ["zelle", "venmo"] as const;
export type ClientPaymentMethod = (typeof CLIENT_PAYMENT_METHODS)[number];

/** The ledger's spelling of each method a client can pay by. */
export const LEDGER_METHOD_FOR: Record<ClientPaymentMethod, InvoicePaymentMethod> = { zelle: "Zelle", venmo: "Venmo" };

/**
 * Where a client's "I've sent my payment" report stands. Its own vocabulary on
 * purpose: a report is a claim, never one of the invoice or ledger statuses.
 */
export const PAYMENT_REPORT_STATUSES = ["pending", "verified", "dismissed"] as const;
export type PaymentReportStatus = (typeof PAYMENT_REPORT_STATUSES)[number];

/** Where the studio's email about a report stands. */
export const PAYMENT_REPORT_NOTICE_STATUSES = ["queued", "sending", "sent", "failed", "exhausted"] as const;
export type PaymentReportNoticeStatus = (typeof PAYMENT_REPORT_NOTICE_STATUSES)[number];

/** $100,000, the same ceiling the invoice draft uses. */
export const MAX_INVOICE_CENTS = 10_000_000;
export const MAX_ITEM_QUANTITY = 999;
export const DEFAULT_LINK_DAYS = 365;

/** The first segment of every private client document path. */
export const CLIENT_INVOICE_PATH = "/invoice";

export const DEFAULT_RETAINER_DUE_DAYS = 7;
