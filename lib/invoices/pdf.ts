// Server-only: the invoice as a PDF, drawn here with pdf-lib from the same
// InvoiceDocument the client page and the email use. No outside service sees
// the invoice, and the PDF cannot show a number the page does not.

import { PDFDocument, StandardFonts, degrees, rgb, type PDFFont, type PDFPage, type RGB } from "pdf-lib";
import { PRACTICE_NOTICE } from "../practice/constants";
import { formatLongDate, type InvoiceDocument } from "./document";
import { formatCents } from "./money";

const PAGE = { width: 612, height: 792, margin: 54 } as const;
const RIGHT = PAGE.width - PAGE.margin;
const COLUMNS = { item: PAGE.margin, itemWidth: 286, qty: PAGE.margin + 344, unit: PAGE.margin + 426, amount: RIGHT } as const;
const INK = rgb(0.1, 0.09, 0.1);
const SOFT = rgb(0.43, 0.41, 0.39);
const RULE = rgb(0.86, 0.84, 0.81);
const ACCENT = rgb(0.69, 0.42, 0.1);
const WATERMARK = rgb(0.93, 0.91, 0.89);

// What the built-in PDF fonts can draw beyond Latin-1 (Windows-1252).
const CP1252_EXTRAS = "€‚ƒ„…†‡ˆ‰Š‹ŒŽ‘’“”•–—˜™š›œžŸ";

function drawable(char: string): boolean {
  const code = char.codePointAt(0) ?? 0;
  return (code >= 0x20 && code <= 0x7e) || (code >= 0xa0 && code <= 0xff) || CP1252_EXTRAS.includes(char);
}

/** Text the standard fonts can draw: an accent they lack is dropped from its letter, anything else becomes "?". */
export function pdfSafeText(text: string): string {
  return Array.from(text.replace(/[\t\r]/g, " ")).map((char) => {
    if (char === "\n" || drawable(char)) return char;
    const plain = char.normalize("NFKD").replace(/[̀-ͯ]/g, "");
    return plain && Array.from(plain).every(drawable) ? plain : "?";
  }).join("");
}

interface TextStyle { font?: PDFFont; size?: number; color?: RGB }

/** One PDF being written top to bottom; it starts a new page when a block does not fit. */
class Sheet {
  page: PDFPage;
  y: number = PAGE.height - PAGE.margin;

  constructor(private readonly pdf: PDFDocument, readonly regular: PDFFont, readonly bold: PDFFont, readonly mono: PDFFont, private readonly watermark: string | null) {
    this.page = this.addPage();
  }

  private addPage(): PDFPage {
    const page = this.pdf.addPage([PAGE.width, PAGE.height]);
    if (this.watermark) {
      page.drawText(this.watermark, { x: 120, y: 250, size: 110, font: this.bold, color: WATERMARK, rotate: degrees(38) });
    }
    return page;
  }

  /** Makes sure `height` points fit above the bottom margin. */
  need(height: number): void {
    if (this.y - height >= PAGE.margin) return;
    this.page = this.addPage();
    this.y = PAGE.height - PAGE.margin;
  }

  text(value: string, x: number, style: TextStyle = {}): void {
    this.page.drawText(pdfSafeText(value), { x, y: this.y, size: style.size ?? 10, font: style.font ?? this.regular, color: style.color ?? INK });
  }

  right(value: string, xRight: number, style: TextStyle = {}): void {
    const font = style.font ?? this.regular;
    const safe = pdfSafeText(value);
    this.page.drawText(safe, { x: xRight - font.widthOfTextAtSize(safe, style.size ?? 10), y: this.y, size: style.size ?? 10, font, color: style.color ?? INK });
  }

  lines(value: string, width: number, style: TextStyle = {}): string[] {
    const font = style.font ?? this.regular;
    const size = style.size ?? 10;
    return pdfSafeText(value).split("\n").flatMap((paragraph) => {
      const out: string[] = [];
      let line = "";
      for (const word of paragraph.split(/\s+/).filter(Boolean)) {
        const next = line ? `${line} ${word}` : word;
        if (line && font.widthOfTextAtSize(next, size) > width) { out.push(line); line = word; } else line = next;
      }
      return [...out, line];
    });
  }

  /** A wrapped block; the pen ends below it. */
  block(value: string, x: number, width: number, style: TextStyle = {}): void {
    const leading = (style.size ?? 10) * 1.4;
    for (const line of this.lines(value, width, style)) {
      this.need(leading);
      this.text(line, x, style);
      this.y -= leading;
    }
  }

  rule(): void {
    this.page.drawLine({ start: { x: PAGE.margin, y: this.y }, end: { x: RIGHT, y: this.y }, thickness: 0.6, color: RULE });
  }

  label(value: string, x: number): void {
    this.text(value.toUpperCase(), x, { font: this.bold, size: 7.5, color: SOFT });
  }
}

function drawHeader(sheet: Sheet, doc: InvoiceDocument): void {
  sheet.text(doc.business.name, PAGE.margin, { font: sheet.bold, size: 20 });
  sheet.right(`Invoice #${doc.number}`, RIGHT, { font: sheet.bold, size: 14, color: ACCENT });
  sheet.y -= 16;
  sheet.text([doc.business.contactEmail, doc.business.contactPhone].filter(Boolean).join("  ·  "), PAGE.margin, { size: 9, color: SOFT });
  sheet.right(doc.preview ? "DRAFT PREVIEW" : doc.statusLabel.toUpperCase(), RIGHT, { font: sheet.bold, size: 9, color: SOFT });
  sheet.y -= 14;
  if (doc.practice) {
    sheet.text(PRACTICE_NOTICE.toUpperCase(), PAGE.margin, { font: sheet.bold, size: 9, color: ACCENT });
    sheet.y -= 14;
  }
  sheet.rule();
  sheet.y -= 22;
}

function drawParties(sheet: Sheet, doc: InvoiceDocument): void {
  const columns = [PAGE.margin, PAGE.margin + 190, PAGE.margin + 360];
  const session = [doc.session.service, [formatLongDate(doc.session.date), doc.session.time].filter(Boolean).join(" at "), doc.session.location].filter(Boolean);
  const cells: [string, string[]][] = [
    ["Billed to", [doc.client.name]],
    ["Session", session.length ? session : ["To be confirmed"]],
    ["Dates", [`Issued ${formatLongDate(doc.issueDate)}`, doc.dueDate ? `Due ${formatLongDate(doc.dueDate)}` : ""].filter(Boolean)],
  ];
  const top = sheet.y;
  let lowest = top;
  cells.forEach(([label, values], index) => {
    sheet.y = top;
    sheet.label(label, columns[index]);
    sheet.y -= 14;
    sheet.block(values.join("\n"), columns[index], 160);
    lowest = Math.min(lowest, sheet.y);
  });
  sheet.y = lowest - 12;
}

function drawItems(sheet: Sheet, doc: InvoiceDocument): void {
  sheet.label("Item", COLUMNS.item);
  sheet.right("QTY", COLUMNS.qty, { font: sheet.bold, size: 7.5, color: SOFT });
  sheet.right("UNIT PRICE", COLUMNS.unit, { font: sheet.bold, size: 7.5, color: SOFT });
  sheet.right("AMOUNT", COLUMNS.amount, { font: sheet.bold, size: 7.5, color: SOFT });
  sheet.y -= 8;
  sheet.rule();
  for (const line of doc.lines) {
    const description = line.description ? sheet.lines(line.description, COLUMNS.itemWidth, { size: 8.5 }).length : 0;
    sheet.need(30 + description * 12);
    sheet.y -= 16;
    sheet.text(line.name, COLUMNS.item, { font: sheet.bold });
    sheet.right(String(line.quantity), COLUMNS.qty, { font: sheet.mono, size: 9 });
    sheet.right(formatCents(line.unitCents), COLUMNS.unit, { font: sheet.mono, size: 9 });
    sheet.right(`${line.discount ? "-" : ""}${formatCents(line.amountCents)}`, COLUMNS.amount, { font: sheet.mono, size: 9 });
    sheet.y -= 13;
    if (line.description) sheet.block(line.description, COLUMNS.item, COLUMNS.itemWidth, { size: 8.5, color: SOFT });
    sheet.y += 4;
    sheet.rule();
  }
  sheet.y -= 6;
}

function drawTotals(sheet: Sheet, doc: InvoiceDocument): void {
  const rows: [string, string, boolean][] = [
    ["Subtotal", formatCents(doc.subtotalCents), false],
    ...(doc.discountCents ? [["Discount", `-${formatCents(doc.discountCents)}`, false] as [string, string, boolean]] : []),
    ...(doc.taxCents ? [["Tax", formatCents(doc.taxCents), false] as [string, string, boolean]] : []),
    ["Total", formatCents(doc.totalCents), true],
    ["Paid", formatCents(doc.paidCents), false],
    // A cancelled invoice owes nothing, so it prints no balance to contradict the VOID mark.
    ...(doc.settlement === "void" ? [] : [["Balance due", formatCents(doc.outstandingCents), true] as [string, string, boolean]]),
  ];
  sheet.need(rows.length * 16 + 10);
  for (const [label, value, strong] of rows) {
    sheet.y -= 16;
    sheet.right(label, COLUMNS.unit, { font: strong ? sheet.bold : sheet.regular, color: strong ? INK : SOFT });
    sheet.right(value, COLUMNS.amount, { font: sheet.mono, size: strong ? 11 : 9.5 });
  }
  sheet.y -= 26;
}

function drawSchedule(sheet: Sheet, doc: InvoiceDocument): void {
  if (!doc.payments.length) return;
  sheet.need(30 + doc.payments.length * 16);
  sheet.label("Payment schedule", PAGE.margin);
  sheet.y -= 6;
  sheet.rule();
  for (const payment of doc.payments) {
    sheet.y -= 16;
    const when = payment.status === "paid" && payment.receivedOn ? `Received ${formatLongDate(payment.receivedOn)}` : payment.dueDate ? `Due ${formatLongDate(payment.dueDate)}` : "";
    sheet.text(payment.label, PAGE.margin);
    sheet.text(when, PAGE.margin + 190, { color: SOFT, size: 9 });
    sheet.right(payment.statusLabel, COLUMNS.unit, { size: 9, color: payment.status === "paid" ? SOFT : ACCENT });
    sheet.right(formatCents(payment.amountCents), COLUMNS.amount, { font: sheet.mono, size: 9.5 });
  }
  sheet.y -= 26;
}

/** A balance with no scheduled payment to ask for: say so, and print no payment details to send money to. */
function drawScheduleNotice(sheet: Sheet, doc: InvoiceDocument): void {
  sheet.need(50);
  sheet.label(doc.preview ? "Payment schedule not set" : "Before you pay", PAGE.margin);
  sheet.y -= 14;
  const text = doc.preview
    ? "This draft has a balance but no payment schedule. Add the schedule before the invoice is issued."
    : `The payment schedule for this invoice is being confirmed. Please contact ${doc.business.name} before sending a payment.`;
  sheet.block(text, PAGE.margin, RIGHT - PAGE.margin, { size: 9, color: SOFT });
  sheet.y -= 14;
}

function drawInstructions(sheet: Sheet, doc: InvoiceDocument): void {
  const { methods, note, reference } = doc.instructions;
  if (doc.settlement === "schedule_missing") return drawScheduleNotice(sheet, doc);
  if (!methods.length || doc.settlement !== "payment_due") return;
  sheet.need(60 + methods.length * 30);
  sheet.label("How to pay", PAGE.margin);
  sheet.y -= 16;
  for (const method of methods) {
    sheet.text(method.label, PAGE.margin, { font: sheet.bold });
    sheet.text(method.handle, PAGE.margin + 60, { font: sheet.mono, size: 9.5 });
    sheet.text(`Recipient: ${method.recipientName}`, PAGE.margin + 290, { size: 9, color: SOFT });
    sheet.y -= 15;
  }
  const footer = [reference, note, `Payments are sent outside this invoice and confirmed by ${doc.business.name} once received.`].filter(Boolean).join("\n");
  sheet.block(footer, PAGE.margin, RIGHT - PAGE.margin, { size: 9, color: SOFT });
  sheet.y -= 14;
}

function drawNotes(sheet: Sheet, doc: InvoiceDocument): void {
  if (!doc.notes.trim()) return;
  sheet.need(40);
  sheet.label("Notes", PAGE.margin);
  sheet.y -= 14;
  sheet.block(doc.notes, PAGE.margin, RIGHT - PAGE.margin, { size: 9.5 });
}

/** The PDF bytes for one invoice. */
export async function renderInvoicePdf(doc: InvoiceDocument): Promise<Uint8Array> {
  const pdf = await PDFDocument.create();
  pdf.setTitle(pdfSafeText(`Invoice #${doc.number} from ${doc.business.name}`));
  pdf.setAuthor(pdfSafeText(doc.business.name));
  pdf.setCreator(pdfSafeText(doc.business.name));
  const [regular, bold, mono] = await Promise.all([
    pdf.embedFont(StandardFonts.Helvetica), pdf.embedFont(StandardFonts.HelveticaBold), pdf.embedFont(StandardFonts.Courier),
  ]);
  const watermark = doc.status === "void" ? "VOID" : doc.practice ? "PRACTICE" : doc.preview ? "DRAFT" : null;
  const sheet = new Sheet(pdf, regular, bold, mono, watermark);
  for (const draw of [drawHeader, drawParties, drawItems, drawTotals, drawSchedule, drawInstructions, drawNotes]) draw(sheet, doc);
  return pdf.save();
}

export function invoicePdfFilename(doc: Pick<InvoiceDocument, "number" | "business">): string {
  const studio = doc.business.name.replace(/[^A-Za-z0-9]+/g, "") || "Invoice";
  return `${studio}-Invoice-${doc.number}.pdf`;
}
