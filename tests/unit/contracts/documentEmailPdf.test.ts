// What a client is shown and sent: one document that the page, the PDF and
// the emails are drawn from. Nothing internal reaches it, nothing a person
// typed becomes markup, and the codes and grants are stored only as hashes.

import { beforeAll, describe, expect, it } from "vitest";
import { PDFDocument } from "pdf-lib";
import { CODE_DIGITS, SIGNING_INTENT_TEXT, esignConsentText } from "@/lib/contracts/constants";
import { buildContractDocument, formatSignedAt } from "@/lib/contracts/document";
import { buildCodeEmail, buildContractEmail, contractEmailDraft } from "@/lib/contracts/email";
import { newSigningCode, newSigningGrant, sha256Hex, signingCodeHash, signingGrantHash } from "@/lib/contracts/integrity";
import { contractPdfFilename, renderContractPdf } from "@/lib/contracts/pdf";
import { clientSignSchema, countersignSchema } from "@/lib/contracts/types";
import { maskEmail } from "@/lib/contracts/verification";
import { CONTRACT_ID, record, SETTINGS, signatureRow, TODAY } from "./fixtures";

const BUSINESS = { name: "SoloXSnaps", contactEmail: "studio@example.com" };
const TEXT = "Portrait Photography Services Agreement\n\n1. Engagement\n1.1 Services. The Photographer agrees to photograph Ana Synthetic.\n* 60-minute session";
const SHA = sha256Hex(TEXT);
const sent = { status: "sent" as const, sent_at: "2027-03-10T18:00:00Z", document_text: TEXT, document_sha256: SHA };

beforeAll(() => { process.env.CLIENT_LINK_SECRET = "unit-test-secret"; });

describe("the client's document", () => {
  it("is the frozen text and its fingerprint once issued", () => {
    const doc = buildContractDocument(record(sent), SETTINGS, BUSINESS, TODAY);
    expect(doc).toMatchObject({ number: 3001, text: TEXT, sha256: SHA, status: "awaiting_signature", draft: false, title: "Portrait Photography Services Agreement" });
    expect(doc.client).toEqual({ name: "Ana Synthetic", firstName: "Ana", email: "ana@example.com" });
  });

  it("carries nothing internal", () => {
    const doc = buildContractDocument(record({ ...sent, review_reasons: ["INTERNAL-REVIEW-NOTE"], void_reason: "INTERNAL-VOID-REASON", decline_reason: "x" }), SETTINGS, BUSINESS, TODAY);
    const flat = JSON.stringify(doc);
    expect(flat).not.toContain("INTERNAL-");
    expect(flat).not.toContain("review_reasons");
    expect(Object.keys(doc)).not.toContain("variables");
  });

  it("writes a signing time in the studio's time zone, to the second", () => {
    expect(formatSignedAt("2027-03-11T19:04:05Z")).toBe("March 11, 2027 at 11:04:05 AM PST");
  });
});

describe("contract emails", () => {
  const doc = buildContractDocument(record(sent), SETTINGS, BUSINESS, TODAY);

  it("draft the four messages from the document", () => {
    expect(contractEmailDraft(doc, "contract").subject).toBe("Your photography agreement with SoloXSnaps");
    expect(contractEmailDraft(doc, "contract").message).toContain("Hi Ana,");
    expect(contractEmailDraft(doc, "reminder").subject).toMatch(/^Reminder:/);
    expect(contractEmailDraft(doc, "signed").message).toContain("once SoloXSnaps has signed as well");
    expect(contractEmailDraft({ ...doc, status: "completed" }, "signed").message).toContain("the agreement is complete");
    expect(contractEmailDraft(doc, "completed").subject).toBe("Your signed agreement with SoloXSnaps");
  });

  it("name the session once, even when its type is already called a session", () => {
    const withType = (type: string) => contractEmailDraft({ ...doc, session: { ...doc.session, type } }, "contract").message;
    expect(withType("Graduation")).toContain("for your graduation session.");
    expect(withType("Practice session")).toContain("for your practice session.");
    expect(withType("Practice session")).not.toMatch(/session session/i);
  });

  it("link to the private page and carry a plain-text copy", () => {
    const email = buildContractEmail(doc, contractEmailDraft(doc, "contract"), "ana@example.com", "https://www.soloxsnaps.com/contract/tok");
    expect(email.html).toContain('href="https://www.soloxsnaps.com/contract/tok"');
    expect(email.html).toContain("Review &amp; Sign Contract");
    expect(email.text).toContain("Review & Sign Contract: https://www.soloxsnaps.com/contract/tok");
    expect(email.text).toContain("Contract: #3001");
  });

  it("do not carry the agreement's terms or money", () => {
    const email = buildContractEmail(doc, contractEmailDraft(doc, "contract"), "ana@example.com", "https://x.test/contract/tok");
    expect(email.html).not.toContain("The Photographer agrees");
    expect(email.html).not.toContain("$");
  });

  it("escape everything a person typed", () => {
    const hostile = { ...doc, business: { name: "Solo<script>X", contactEmail: "studio@example.com" }, session: { ...doc.session, location: "<b>Pier</b>" } };
    const email = buildContractEmail(hostile, { kind: "contract", subject: "s", message: "Hi <img src=x onerror=alert(1)>\n\nBye & thanks" }, "ana@example.com", "https://x.test/contract/abc\"><script>");
    expect(email.html).not.toContain("<script>");
    expect(email.html).not.toContain("<img src=x");
    expect(email.html).not.toContain("<b>Pier</b>");
    expect(email.html).toContain("Bye &amp; thanks");
  });

  it("send a code email that says nothing about the contract", () => {
    const email = buildCodeEmail("SoloXSnaps", "048213", "ana@example.com");
    expect(email.subject).toBe("048213 is your code to sign with SoloXSnaps");
    expect(email.html).toContain("048213");
    expect(email.html).not.toContain("/contract/");
    expect(email.text).toContain("nothing is signed without it");
  });
});

describe("codes, grants and fingerprints", () => {
  it("hash text the way Postgres does", () => {
    expect(sha256Hex("abc")).toBe("ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
    expect(sha256Hex("é")).toBe(sha256Hex(new TextEncoder().encode("é")));
  });

  it("make codes of digits only, bound to one contract and keyed with a secret", () => {
    const codes = Array.from({ length: 50 }, newSigningCode);
    expect(codes.every((code) => new RegExp(`^\\d{${CODE_DIGITS}}$`).test(code))).toBe(true);
    const hash = signingCodeHash(CONTRACT_ID, "123456");
    expect(hash).toMatch(/^[0-9a-f]{64}$/);
    expect(hash).not.toBe(sha256Hex(`${CONTRACT_ID}:123456`));
    expect(signingCodeHash("55555555-5555-4555-8555-555555555555", "123456")).not.toBe(hash);
    expect(signingCodeHash(CONTRACT_ID.toUpperCase(), " 123456 ")).toBe(hash);
  });

  it("make grants that are long, random and stored only as a hash", () => {
    const first = newSigningGrant();
    expect(first.grant.length).toBeGreaterThanOrEqual(43);
    expect(first.hash).toBe(signingGrantHash(first.grant));
    expect(newSigningGrant().grant).not.toBe(first.grant);
  });

  it("show only a hint of the address a code goes to", () => {
    expect(maskEmail("ana.synthetic@example.com")).toBe("a•••@example.com");
    expect(maskEmail("")).toBe("your email address");
  });
});

describe("what a signer must submit", () => {
  const base = { signer_name: "Ana Synthetic", method: "typed", signature_text: "Ana Synthetic", document_sha256: SHA, grant: "g".repeat(43), consent: true, intent: true };

  it("accepts a typed or a drawn signature", () => {
    expect(clientSignSchema.safeParse(base).success).toBe(true);
    expect(clientSignSchema.safeParse({ ...base, method: "drawn", signature_text: "", signature_png: "data:image/png;base64,iVBORw0KGgo=" }).success).toBe(true);
  });

  it.each([
    ["no consent to electronic records", { consent: false }],
    ["no stated intent", { intent: false }],
    ["no name", { signer_name: "A" }],
    ["no signature", { signature_text: "" }],
    ["a drawn signature that is not a PNG", { method: "drawn", signature_png: "data:image/svg+xml;base64,PHN2Zz4=" }],
    ["no fingerprint of the text shown", { document_sha256: "nope" }],
    ["no grant", { grant: "" }],
  ])("refuses %s", (_name, over) => {
    expect(clientSignSchema.safeParse({ ...base, ...over }).success).toBe(false);
  });

  it("asks the photographer for intent too", () => {
    const mark = Object.fromEntries(Object.entries(base).filter(([key]) => key !== "grant" && key !== "consent"));
    expect(countersignSchema.safeParse(mark).success).toBe(true);
    expect(countersignSchema.safeParse({ ...mark, intent: false }).success).toBe(false);
  });

  it("discloses what is recorded before anyone signs", () => {
    const consent = esignConsentText("SoloXSnaps");
    for (const phrase of ["paper copy at no charge", "IP address", "browser type", "Decline", "download and print"]) expect(consent, phrase).toContain(phrase);
    expect(SIGNING_INTENT_TEXT).toContain("I intend to sign");
  });
});

describe("the PDF", () => {
  const signed = record(
    { ...sent, client_signed_at: "2027-03-11T19:04:05Z", photographer_signed_at: "2027-03-11T20:00:00Z", completed_at: "2027-03-11T20:00:00Z" },
    [signatureRow({ document_sha256: SHA }), signatureRow({ id: "66666666-6666-4666-8666-666666666666", role: "photographer", signer_name: "Synthetic Photographer", signer_email: "studio@example.com", signature_text: "Synthetic Photographer", signed_at: "2027-03-11T20:00:00Z", document_sha256: SHA })],
  );

  it("renders a reading copy before anyone signs", async () => {
    const doc = buildContractDocument(record(sent), SETTINGS, BUSINESS, TODAY);
    const pdf = await PDFDocument.load(await renderContractPdf(doc));
    expect(pdf.getPageCount()).toBe(1);
    expect(pdf.getTitle()).toBe("Portrait Photography Services Agreement #3001");
    expect(contractPdfFilename(doc)).toBe("SoloXSnaps-Contract-3001.pdf");
  });

  it("adds the signature certificate once signed", async () => {
    const doc = buildContractDocument(signed, SETTINGS, BUSINESS, TODAY);
    const events = [{ id: 1, contract_id: CONTRACT_ID, kind: "issued", actor: "admin", detail: {}, created_at: "2027-03-10T18:00:00Z" }];
    const pdf = await PDFDocument.load(await renderContractPdf(doc, events));
    expect(pdf.getPageCount()).toBeGreaterThanOrEqual(2);
    expect(contractPdfFilename(doc)).toBe("SoloXSnaps-Contract-3001-signed.pdf");
  });

  it("survives text the standard fonts cannot draw", async () => {
    const odd = record({ ...sent, document_text: "Agreement ✨\n\n1. Términos — “quoted” 日本語\n1.1 Café. Niño → done." });
    await expect(renderContractPdf(buildContractDocument(odd, SETTINGS, BUSINESS, TODAY))).resolves.toBeInstanceOf(Uint8Array);
  });
});
