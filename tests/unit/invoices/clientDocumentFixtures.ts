import type { InvoiceDocument } from "@/lib/invoices/document";

export const ZELLE = { method: "zelle" as const, label: "Zelle", recipientName: "Synthetic Studio Owner", handle: "pay@example.com", link: null, qrUrl: null };
export const VENMO = { method: "venmo" as const, label: "Venmo", recipientName: "Synthetic Studio Owner", handle: "@synthetic-studio", link: "https://venmo.com/u/synthetic-studio", qrUrl: null };

export const doc = (over: Partial<InvoiceDocument> = {}): InvoiceDocument => ({
  number: 2001, status: "unpaid", statusLabel: "Unpaid", preview: false, practice: false,
  business: { name: "SoloXSnaps", contactEmail: "studio@example.com", contactPhone: "", bannerImageUrl: "" },
  client: { name: "Ana Synthetic", firstName: "Ana" }, issueDate: "2027-03-10", dueDate: "2027-06-12",
  session: { service: "Engagement photography", date: "2027-06-12", time: "", location: "Pier 7" },
  lines: [{ name: "Engagement Session", description: "", quantity: 1, unitCents: 50000, amountCents: 50000, discount: false }],
  subtotalCents: 50000, discountCents: 0, taxCents: 0, totalCents: 50000, paidCents: 0, outstandingCents: 50000, payments: [],
  settlement: "payment_due", next: { label: "Initial retainer", amountCents: 25000, dueDate: "2027-03-12" }, notes: "",
  instructions: { methods: [ZELLE, VENMO], note: "Payments are verified by hand.", reference: "Include invoice #2001 in your payment note." },
  ...over,
});
