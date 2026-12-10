// Server-only: a contract as a PDF, drawn here with pdf-lib from the same
// ContractDocument the client page shows. The signed copy ends with a
// signature certificate: who signed, when, how, and the SHA-256 of the exact
// text they signed. No outside service sees the contract.

import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFImage, type PDFPage, type RGB } from "pdf-lib";
import { pdfSafeText } from "../invoices/pdf";
import { PRACTICE_NOTICE } from "../practice/constants";
import { formatSignedAt, type ContractDocument, type ContractDocumentSignature } from "./document";
import { clauseLead, type ContractBlock } from "./template";
import type { ContractEventRow } from "./types";

const PAGE = { width: 612, height: 792, margin: 60 } as const;
const WIDTH = PAGE.width - PAGE.margin * 2;
const INK = rgb(0.1, 0.09, 0.1);
const SOFT = rgb(0.43, 0.41, 0.39);
const RULE = rgb(0.82, 0.8, 0.77);
const ACCENT = rgb(0.69, 0.42, 0.1);
const BODY_SIZE = 10.5;
const LEADING = 1.42;
const SIGNATURE_BOX = { width: 220, height: 56 } as const;
const MAX_CERTIFICATE_EVENTS = 40;
/** History entries that belong on the certificate, as the reader should see them. */
const EVENT_LABELS: Readonly<Record<string, string>> = {
  issued: "Contract sent", viewed: "Opened by the client", email_verified: "Client's email address verified by code",
  signed: "Signed", completed: "Fully signed", declined: "Declined by the client", voided: "Voided", superseded: "Replaced by a newer version",
};
const PARTY_LABELS = { client: "Client", photographer: "Photographer" } as const;

interface Fonts { regular: PDFFont; bold: PDFFont; italic: PDFFont; script: PDFFont; mono: PDFFont }
interface Run { text: string; font: PDFFont }
interface Style { size?: number; color?: RGB; indent?: number; hanging?: number }

/** One PDF being written top to bottom; it starts a new page when a line does not fit. */
class Sheet {
  page: PDFPage;
  y = PAGE.height - PAGE.margin;

  constructor(private readonly pdf: PDFDocument, readonly fonts: Fonts, private readonly footer: string) {
    this.page = this.addPage();
  }

  private addPage(): PDFPage {
    const page = this.pdf.addPage([PAGE.width, PAGE.height]);
    page.drawText(pdfSafeText(this.footer), { x: PAGE.margin, y: 30, size: 7.5, font: this.fonts.regular, color: SOFT });
    return page;
  }

  need(height: number): void {
    if (this.y - height >= PAGE.margin) return;
    this.page = this.addPage();
    this.y = PAGE.height - PAGE.margin;
  }

  newPage(): void {
    this.page = this.addPage();
    this.y = PAGE.height - PAGE.margin;
  }

  /** Words in one or more fonts, wrapped to the page. `hanging` indents every line after the first. */
  flow(runs: readonly Run[], style: Style = {}): void {
    const size = style.size ?? BODY_SIZE;
    const indent = style.indent ?? 0;
    const words = runs.flatMap((run) => pdfSafeText(run.text).split(/\s+/).filter(Boolean).map((word) => ({ word, font: run.font })));
    let x = PAGE.margin + indent;
    const startLine = () => { this.need(size * LEADING); this.y -= size * LEADING; };
    startLine();
    for (const { word, font } of words) {
      const width = font.widthOfTextAtSize(word, size);
      const space = font.widthOfTextAtSize(" ", size);
      const lineStart = PAGE.margin + indent + (style.hanging ?? 0);
      if (x + width > PAGE.margin + WIDTH && x > lineStart) { startLine(); x = lineStart; }
      this.page.drawText(word, { x, y: this.y, size, font, color: style.color ?? INK });
      x += width + space;
    }
  }

  line(text: string, font: PDFFont, style: Style = {}): void {
    this.flow([{ text, font }], style);
  }

  rule(): void {
    this.need(14);
    this.y -= 10;
    this.page.drawLine({ start: { x: PAGE.margin, y: this.y }, end: { x: PAGE.margin + WIDTH, y: this.y }, thickness: 0.6, color: RULE });
  }

  gap(points: number): void {
    this.y -= points;
  }
}

function statusLine(doc: ContractDocument): string {
  if (doc.status === "completed") return "Signed by all parties";
  if (doc.status === "signature_received") return "Signed by the client. Awaiting the photographer's signature";
  if (doc.status === "void") return "VOID";
  if (doc.status === "declined") return "Declined by the client";
  if (doc.status === "replaced") return "Replaced by a newer version";
  return doc.draft ? "DRAFT: not sent" : "Unsigned copy";
}

function drawHeader(sheet: Sheet, doc: ContractDocument): void {
  const { fonts } = sheet;
  sheet.line(doc.business.name.toUpperCase(), fonts.bold, { size: 8.5, color: ACCENT });
  sheet.line(`Contract #${doc.number}  ·  ${statusLine(doc)}`, fonts.regular, { size: 8.5, color: SOFT });
  if (doc.practice) sheet.line(PRACTICE_NOTICE.toUpperCase(), fonts.bold, { size: 8.5, color: ACCENT });
  sheet.rule();
  sheet.gap(6);
}

function drawBlock(sheet: Sheet, block: ContractBlock): void {
  const { fonts } = sheet;
  if (block.kind === "title") { sheet.line(block.text, fonts.bold, { size: 17 }); sheet.gap(10); return; }
  if (block.kind === "heading") { sheet.gap(10); sheet.need(40); sheet.line(`${block.number}. ${block.text}`, fonts.bold, { size: 12 }); sheet.gap(2); return; }
  if (block.kind === "bullet") { sheet.flow([{ text: "•", font: fonts.regular }, { text: block.text, font: fonts.regular }], { indent: 14, hanging: 10 }); sheet.gap(2); return; }
  if (block.kind === "clause") {
    const { lead, rest } = clauseLead(block.text);
    sheet.flow([{ text: `${block.number} ${lead}`.trim(), font: fonts.bold }, { text: rest, font: fonts.regular }]);
    sheet.gap(5);
    return;
  }
  sheet.line(block.text, fonts.regular);
  sheet.gap(5);
}

async function signatureImage(pdf: PDFDocument, png: string | null): Promise<PDFImage | null> {
  if (!png) return null;
  try {
    return await pdf.embedPng(Buffer.from(png.replace(/^data:image\/png;base64,/, ""), "base64"));
  } catch {
    return null;
  }
}

async function drawSignature(sheet: Sheet, pdf: PDFDocument, label: string, signature: ContractDocumentSignature | undefined): Promise<void> {
  const { fonts } = sheet;
  sheet.need(SIGNATURE_BOX.height + 64);
  sheet.line(label.toUpperCase(), fonts.bold, { size: 8, color: SOFT });
  sheet.gap(SIGNATURE_BOX.height);
  const image = signature ? await signatureImage(pdf, signature.png) : null;
  if (image) {
    const scale = Math.min(SIGNATURE_BOX.width / image.width, SIGNATURE_BOX.height / image.height);
    sheet.page.drawImage(image, { x: PAGE.margin, y: sheet.y + 3, width: image.width * scale, height: image.height * scale });
  } else if (signature) {
    sheet.page.drawText(pdfSafeText(signature.text || signature.name), { x: PAGE.margin + 4, y: sheet.y + 10, size: 24, font: fonts.script, color: INK });
  }
  sheet.page.drawLine({ start: { x: PAGE.margin, y: sheet.y }, end: { x: PAGE.margin + SIGNATURE_BOX.width + 60, y: sheet.y }, thickness: 0.7, color: INK });
  if (!signature) { sheet.line("Not yet signed", fonts.italic, { size: 9, color: SOFT }); sheet.gap(12); return; }
  sheet.line(signature.name, fonts.bold, { size: 10 });
  sheet.line(`${signature.email}  ·  Signed electronically ${formatSignedAt(signature.signedAt)}`, fonts.regular, { size: 8.5, color: SOFT });
  sheet.gap(14);
}

async function drawSignatures(sheet: Sheet, pdf: PDFDocument, doc: ContractDocument): Promise<void> {
  sheet.gap(12);
  sheet.rule();
  sheet.gap(4);
  sheet.line("Signatures", sheet.fonts.bold, { size: 12 });
  sheet.gap(6);
  const signed = (role: "client" | "photographer") => doc.signatures.find((signature) => signature.role === role);
  await drawSignature(sheet, pdf, PARTY_LABELS.client, signed("client"));
  if (doc.countersignRequired) await drawSignature(sheet, pdf, PARTY_LABELS.photographer, signed("photographer"));
}

function drawFact(sheet: Sheet, label: string, value: string, mono = false): void {
  const { fonts } = sheet;
  sheet.flow([{ text: `${label}:`, font: fonts.bold }, { text: value, font: mono ? fonts.mono : fonts.regular }], { size: 9, hanging: 12 });
}

function drawSigner(sheet: Sheet, signature: ContractDocumentSignature): void {
  sheet.gap(10);
  sheet.line(PARTY_LABELS[signature.role], sheet.fonts.bold, { size: 10.5 });
  drawFact(sheet, "Name", signature.name);
  drawFact(sheet, signature.role === "client" && signature.consentVersion === "2026-12-09" ? "Email, verified by a one-time code" : "Contract email", signature.email);
  if (signature.consentVersion === "2026-12-10-studio-auto") drawFact(sheet, "Authorization", "Automatic photographer signature authorized by the studio owner");
  if (signature.role === "client" && signature.consentVersion === "2026-12-10-direct-link") drawFact(sheet, "Access", "Private contract link; no separate email verification");
  drawFact(sheet, "Signed", `${formatSignedAt(signature.signedAt)} (${signature.signedAt})`);
  drawFact(sheet, "Signature", signature.method === "drawn" ? "Drawn by hand" : `Typed: ${signature.text}`);
  if (signature.role === "client") drawFact(sheet, "Electronic records consent", `Agreed (version ${signature.consentVersion})`);
  if (signature.ipAddress) drawFact(sheet, "IP address", signature.ipAddress);
  if (signature.userAgent) drawFact(sheet, "Browser", signature.userAgent);
}

function drawCertificate(sheet: Sheet, doc: ContractDocument, events: readonly ContractEventRow[]): void {
  const { fonts } = sheet;
  sheet.newPage();
  sheet.line("Signature certificate", fonts.bold, { size: 17 });
  sheet.gap(6);
  drawFact(sheet, "Document", `${doc.title}, contract #${doc.number}`);
  drawFact(sheet, "Document ID", doc.id, true);
  drawFact(sheet, "SHA-256 of the signed text", doc.sha256 ?? "", true);
  if (doc.sentAt) drawFact(sheet, "Sent", formatSignedAt(doc.sentAt));
  if (doc.completedAt) drawFact(sheet, "Completed", formatSignedAt(doc.completedAt));
  doc.signatures.forEach((signature) => drawSigner(sheet, signature));

  const trail = events.filter((event) => EVENT_LABELS[event.kind]).slice(-MAX_CERTIFICATE_EVENTS);
  if (trail.length) {
    sheet.gap(12);
    sheet.line("History", fonts.bold, { size: 10.5 });
    for (const event of trail) {
      const who = event.kind === "signed" ? ` (${String(event.detail.role ?? "")}: ${String(event.detail.signer_name ?? "")})` : "";
      sheet.line(`${formatSignedAt(event.created_at)}  ·  ${EVENT_LABELS[event.kind]}${who}`, fonts.regular, { size: 8.5, color: SOFT });
    }
  }
  sheet.gap(14);
  sheet.line(
    "Each signature above was recorded against the SHA-256 fingerprint shown, which is computed from the exact text of the agreement on the preceding pages. Any change to that text produces a different fingerprint.",
    fonts.italic, { size: 8.5, color: SOFT },
  );
}

/**
 * The PDF bytes for one contract. With no signature it is a reading copy;
 * once signed it carries the signatures and the certificate. `events` is the
 * contract's history, oldest first.
 */
export async function renderContractPdf(doc: ContractDocument, events: readonly ContractEventRow[] = []): Promise<Uint8Array> {
  const pdf = await PDFDocument.create();
  pdf.setTitle(pdfSafeText(`${doc.title} #${doc.number}`));
  pdf.setAuthor(pdfSafeText(doc.business.name));
  pdf.setCreator(pdfSafeText(doc.business.name));
  const [regular, bold, italic, script, mono] = await Promise.all([
    pdf.embedFont(StandardFonts.Helvetica), pdf.embedFont(StandardFonts.HelveticaBold), pdf.embedFont(StandardFonts.HelveticaOblique),
    pdf.embedFont(StandardFonts.TimesRomanItalic), pdf.embedFont(StandardFonts.Courier),
  ]);
  const footer = doc.sha256 ? `Contract #${doc.number}  ·  SHA-256 ${doc.sha256}` : `Contract #${doc.number}  ·  Draft`;
  const sheet = new Sheet(pdf, { regular, bold, italic, script, mono }, footer);
  drawHeader(sheet, doc);
  doc.blocks.forEach((block) => drawBlock(sheet, block));
  await drawSignatures(sheet, pdf, doc);
  if (doc.signatures.length) drawCertificate(sheet, doc, events);
  return pdf.save();
}

export function contractPdfFilename(doc: Pick<ContractDocument, "number" | "business" | "status">): string {
  const studio = doc.business.name.replace(/[^A-Za-z0-9]+/g, "") || "Contract";
  return `${studio}-Contract-${doc.number}${doc.status === "completed" ? "-signed" : ""}.pdf`;
}
