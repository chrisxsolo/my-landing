// Server-only: the studio's invoice settings, and the payment instructions a
// client is shown. Nothing here ships with a recipient, a username or a link:
// every one is typed into Payment settings by the photographer, and a method
// with no recipient is simply not offered.

import type { SupabaseClient } from "@supabase/supabase-js";
import { INVOICE_SETTINGS_TABLE, type ClientPaymentMethod } from "./constants";
import { throwInvoiceError } from "./errors";
import { invoiceSettingsSchema, type InvoiceSettings } from "./types";

const SETTINGS_ID = 1;
const VENMO_HOSTS = ["venmo.com", "www.venmo.com", "account.venmo.com"];

export interface PaymentMethodInstructions {
  method: ClientPaymentMethod;
  label: string;
  /** Who the client is paying, as their app will show it. */
  recipientName: string;
  /** The Zelle email or phone, or the Venmo @username. */
  handle: string;
  /** Opens the payment app. Venmo only: Zelle has no link of its own. */
  link: string | null;
  qrUrl: string | null;
}

export interface PaymentInstructions {
  methods: PaymentMethodInstructions[];
  note: string;
  reference: string;
}

function httpsUrl(value: string, hosts?: readonly string[]): string | null {
  try {
    const url = new URL(value.trim());
    if (url.protocol !== "https:") return null;
    return !hosts || hosts.includes(url.hostname.toLowerCase()) ? url.toString() : null;
  } catch {
    return null;
  }
}

export function venmoUsername(raw: string): string {
  return raw.trim().replace(/^@+/, "");
}

/** The configured Venmo link when it really is a Venmo address, otherwise the profile page of the configured username. */
function venmoLink(settings: InvoiceSettings): string | null {
  const configured = httpsUrl(settings.venmo_link, VENMO_HOSTS);
  if (configured) return configured;
  const username = venmoUsername(settings.venmo_username);
  return /^[A-Za-z0-9_-]{2,40}$/.test(username) ? `https://venmo.com/u/${username}` : null;
}

/** What a client is told about paying this invoice. `{invoice}` in the reference text becomes the invoice number. */
export function paymentInstructionsFor(settings: InvoiceSettings, invoiceNumber: number): PaymentInstructions {
  const recipientName = settings.recipient_name.trim() || settings.business_name.trim();
  const zelle = settings.zelle_recipient.trim();
  const venmo = venmoUsername(settings.venmo_username);
  const offered: Record<ClientPaymentMethod, PaymentMethodInstructions | null> = {
    zelle: zelle ? { method: "zelle", label: "Zelle", recipientName, handle: zelle, link: null, qrUrl: httpsUrl(settings.zelle_qr_url) } : null,
    venmo: venmo ? { method: "venmo", label: "Venmo", recipientName, handle: `@${venmo}`, link: venmoLink(settings), qrUrl: httpsUrl(settings.venmo_qr_url) } : null,
  };
  return {
    methods: settings.accepted_methods.flatMap((method) => offered[method] ?? []),
    note: settings.payment_instructions.trim(),
    reference: settings.reference_instructions.trim().replace(/\{invoice\}/gi, `#${invoiceNumber}`),
  };
}

/** What Payment settings must hold before an invoice can be sent to a client. */
export function paymentSettingsProblems(settings: InvoiceSettings): string[] {
  if (!paymentInstructionsFor(settings, 0).methods.length) {
    return ["No payment method is set up. Add your Zelle or Venmo details in Payment settings before sending an invoice."];
  }
  return [];
}

export async function loadInvoiceSettings(db: SupabaseClient): Promise<InvoiceSettings> {
  const { data, error } = await db.from(INVOICE_SETTINGS_TABLE).select("*").eq("id", SETTINGS_ID).maybeSingle();
  if (error) throwInvoiceError("load invoice settings", error);
  return invoiceSettingsSchema.parse(data ?? {});
}

export async function saveInvoiceSettings(db: SupabaseClient, settings: InvoiceSettings): Promise<InvoiceSettings> {
  const { error } = await db.from(INVOICE_SETTINGS_TABLE).upsert({ id: SETTINGS_ID, ...settings }, { onConflict: "id" });
  if (error) throwInvoiceError("save invoice settings", error);
  return settings;
}
