// The PDF is drawn from the same document as the client page: it must hold
// the same numbers, survive names the built-in fonts cannot draw, and never
// carry anything internal.

import { describe, expect, it } from "vitest";
import { writeFileSync } from "node:fs";
import { PDFDocument } from "pdf-lib";
import type { InvoiceDocument } from "@/lib/invoices/document";
import { invoicePdfFilename, pdfSafeText, renderInvoicePdf } from "@/lib/invoices/pdf";

const document = (over: Partial<InvoiceDocument> = {}): InvoiceDocument => ({
  number: 2001, status: "partially_paid", statusLabel: "Partially paid", preview: false, practice: false,
  business: { name: "SoloXSnaps", contactEmail: "studio@example.com", contactPhone: "", bannerImageUrl: "" },
  client: { name: "Nguyễn Thị Synthetic", firstName: "Nguyễn" }, issueDate: "2027-03-10", dueDate: "2027-06-12",
  session: { service: "Engagement photography", date: "2027-06-12", time: "5:30 PM", location: "Pier 7, San Francisco" },
  lines: [
    { name: "Engagement Session", description: "Engagement photography session. Minimum of 70 edited images delivered within two weeks through an online gallery.", quantity: 1, unitCents: 65000, amountCents: 65000, discount: false },
    { name: "Additional outfit", description: "", quantity: 2, unitCents: 7500, amountCents: 15000, discount: false },
    { name: "Returning client", description: "", quantity: 1, unitCents: 5000, amountCents: 5000, discount: true },
  ],
  subtotalCents: 80000, discountCents: 5000, taxCents: 0, totalCents: 75000, paidCents: 37500, outstandingCents: 37500,
  payments: [
    { label: "Initial retainer", amountCents: 37500, remainingCents: 0, dueDate: "2027-03-12", status: "paid", statusLabel: "Paid", receivedOn: "2027-03-11" },
    { label: "Remaining balance", amountCents: 37500, remainingCents: 37500, dueDate: "2027-06-12", status: "unpaid", statusLabel: "Unpaid", receivedOn: null },
  ],
  settlement: "payment_due", next: { label: "Remaining balance", amountCents: 37500, dueDate: "2027-06-12" },
  notes: "Thank you for booking! A 50% non-refundable retainer reserves your session → the balance is due on or before the session date.",
  instructions: {
    methods: [
      { method: "zelle", label: "Zelle", recipientName: "Synthetic Studio Owner", handle: "pay@example.com", link: null, qrUrl: null },
      { method: "venmo", label: "Venmo", recipientName: "Synthetic Studio Owner", handle: "@synthetic-studio", link: "https://venmo.com/u/synthetic-studio", qrUrl: null },
    ],
    note: "Payments are verified by hand, usually within a day.", reference: "Include invoice #2001 in your payment note.",
  },
  ...over,
});

describe("invoice PDF", () => {
  it("renders a real, single-page PDF with the invoice's title", async () => {
    const bytes = await renderInvoicePdf(document());
    expect(Buffer.from(bytes.subarray(0, 5)).toString()).toBe("%PDF-");
    const parsed = await PDFDocument.load(bytes);
    expect(parsed.getPageCount()).toBe(1);
    expect(parsed.getTitle()).toBe("Invoice #2001 from SoloXSnaps");
    if (process.env.INVOICE_PDF_SAMPLE) writeFileSync(process.env.INVOICE_PDF_SAMPLE, bytes);
  });

  it("flows onto more pages instead of running off the bottom", async () => {
    const many = Array.from({ length: 45 }, (_, index) => ({ name: `Print ${index + 1}`, description: "Archival print, matte finish.", quantity: 1, unitCents: 2500, amountCents: 2500, discount: false }));
    const parsed = await PDFDocument.load(await renderInvoicePdf(document({ lines: many })));
    expect(parsed.getPageCount()).toBeGreaterThan(1);
  });

  it("draws void and draft invoices without failing", async () => {
    await expect(renderInvoicePdf(document({ status: "void", statusLabel: "Void", settlement: "void", next: null }))).resolves.toBeInstanceOf(Uint8Array);
    await expect(renderInvoicePdf(document({ preview: true, payments: [], lines: [] }))).resolves.toBeInstanceOf(Uint8Array);
  });

  it("draws every settlement, including a balance with no schedule and an invoice with nothing due", async () => {
    const noSchedule = { settlement: "schedule_missing" as const, next: null, payments: [] };
    for (const over of [noSchedule, { ...noSchedule, preview: true }, { settlement: "nothing_due" as const, next: null, statusLabel: "No payment due", totalCents: 0, outstandingCents: 0, paidCents: 0 }, { settlement: "settled" as const, next: null, outstandingCents: 0 }]) {
      const parsed = await PDFDocument.load(await renderInvoicePdf(document(over)));
      expect(parsed.getPageCount()).toBeGreaterThan(0);
    }
  });

  it("keeps text the built-in fonts can draw and replaces what they cannot", () => {
    expect(pdfSafeText("Nguyễn Thị")).toBe("Nguyen Thi");
    expect(pdfSafeText("José — “quoted” • €5")).toBe("José — “quoted” • €5");
    expect(pdfSafeText("A → B 📸")).toBe("A ? B ?");
    expect(pdfSafeText("line one\nline\ttwo")).toBe("line one\nline two");
  });

  it("names the file after the studio and the invoice number only", () => {
    expect(invoicePdfFilename(document())).toBe("SoloXSnaps-Invoice-2001.pdf");
  });
});
