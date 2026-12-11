// Which session a native document lands on, and what the portal says about it.
import { describe, expect, it } from "vitest";
import type { InvoiceStanding } from "@/lib/invoices/status";
import { sessionForDocument, type MatchInquiry, type MatchSession } from "@/lib/portalDocuments/match";
import { contractTile, galleryHref, invoiceTile } from "@/lib/portalDocuments/present";
import { contractRow } from "../contracts/fixtures";
import { ANA, NOW, OTHER_SESSION_ID, SESSION_ID } from "./fixtures";

const TODAY = "2027-03-10";
const now = NOW.getTime();

const grad: MatchSession = { id: SESSION_ID, client_email: ANA, session_type: "Graduation", session_date: "2027-05-16" };
const family: MatchSession = { id: OTHER_SESSION_ID, client_email: ANA, session_type: "Family", session_date: "2027-09-01" };
const gradInquiry: MatchInquiry = { id: 501, session_type: "Graduation", session_date: "2027-05-16", date_in_mind: null };

describe("sessionForDocument", () => {
  it("puts a document on the client's only session", () => {
    expect(sessionForDocument([grad], [], { inquiry_id: 501 })?.id).toBe(SESSION_ID);
    expect(sessionForDocument([grad], [], {})?.id).toBe(SESSION_ID);
  });

  it("follows the session a document names, and nothing else", () => {
    expect(sessionForDocument([grad, family], [gradInquiry], { client_session_id: OTHER_SESSION_ID, inquiry_id: 501 })?.id).toBe(OTHER_SESSION_ID);
    expect(sessionForDocument([grad], [], { client_session_id: OTHER_SESSION_ID })).toBeNull();
  });

  it("uses the booking's type and date when the client has several sessions", () => {
    expect(sessionForDocument([grad, family], [gradInquiry], { inquiry_id: 501 })?.id).toBe(SESSION_ID);
  });

  it("places nothing when several sessions could own the document", () => {
    expect(sessionForDocument([grad, family], [gradInquiry], {})).toBeNull();
    expect(sessionForDocument([grad, family], [], { inquiry_id: 501 })).toBeNull();
    expect(sessionForDocument([], [gradInquiry], { inquiry_id: 501 })).toBeNull();
  });
});

const standing = (over: Partial<InvoiceStanding>): InvoiceStanding => ({
  paidCents: 0, outstandingCents: 42500, creditCents: 0, installments: [], next: null, settlement: "payment_due",
  dueNowCents: 21250, display: "sent", client: "unpaid", overdueCents: 0, ...over,
});
const open = { link_expires_at: "2028-01-01T00:00:00Z" };

describe("invoiceTile", () => {
  it("shows the client's own wording and a link to their invoice", () => {
    expect(invoiceTile([{ standing: standing({}), invoice: open, path: "/invoice/abc" }], now))
      .toEqual({ status: "Unpaid", href: "/invoice/abc", action: "View invoice", nextStep: null });
  });

  it("only calls an invoice paid when it is settled", () => {
    const paid = standing({ paidCents: 42500, outstandingCents: 0, settlement: "settled", display: "paid", client: "paid" });
    expect(invoiceTile([{ standing: paid, invoice: open, path: "/invoice/abc" }], now)?.status).toBe("Paid");
    const partial = standing({ paidCents: 21250, outstandingCents: 21250, display: "partially_paid", client: "partially_paid" });
    expect(invoiceTile([{ standing: partial, invoice: open, path: "/invoice/abc" }], now)?.status).toBe("Partially paid");
    const zero = standing({ outstandingCents: 0, settlement: "nothing_due" });
    expect(invoiceTile([{ standing: zero, invoice: open, path: "/invoice/abc" }], now)?.status).toBe("No payment due");
  });

  it("prefers the invoice that still has a balance", () => {
    const paid = standing({ outstandingCents: 0, settlement: "settled", client: "paid" });
    const tile = invoiceTile([
      { standing: paid, invoice: open, path: "/invoice/newest" },
      { standing: standing({}), invoice: open, path: "/invoice/owing" },
    ], now);
    expect(tile).toMatchObject({ status: "Unpaid", href: "/invoice/owing" });
  });

  it("keeps the status but drops a link that has expired", () => {
    const tile = invoiceTile([{ standing: standing({}), invoice: { link_expires_at: "2027-01-01T00:00:00Z" }, path: "/invoice/abc" }], now);
    expect(tile).toMatchObject({ status: "Unpaid", href: null });
  });

  it("only offers payment with a payable schedule and a confirmed absence of pending reports", () => {
    const candidate = { standing: standing({}), invoice: open, path: "/invoice/abc", pendingPayment: false, paymentMethodsReady: true };
    expect(invoiceTile([candidate], now)?.nextStep).toBe("pay_balance");
    expect(invoiceTile([{ ...candidate, paymentMethodsReady: false }], now)?.nextStep).toBeNull();
    expect(invoiceTile([{ ...candidate, pendingPayment: true }], now)?.nextStep).toBe("payment_pending");
    expect(invoiceTile([{ ...candidate, pendingPayment: null }], now)?.nextStep).toBeNull();
    for (const settlement of ["settled", "nothing_due", "schedule_missing"] as const) {
      expect(invoiceTile([{ ...candidate, standing: standing({ settlement }) }], now)?.nextStep).toBeNull();
    }
    expect(invoiceTile([{ ...candidate, invoice: { link_expires_at: "2020-01-01" } }], now)?.nextStep).toBeNull();
    expect(invoiceTile([{ ...candidate, standing: standing({ display: "draft" }) }], now)).toBeNull();
  });

  it("does not let a newer inaccessible or unpayable invoice hide an older payable invoice", () => {
    const payable = { standing: standing({}), invoice: open, path: "/invoice/payable", pendingPayment: false, paymentMethodsReady: true };
    const blocked = [
      { ...payable, invoice: { link_expires_at: "2020-01-01" } },
      { ...payable, standing: standing({ settlement: "schedule_missing" }) },
      { ...payable, pendingPayment: null },
      { ...payable, standing: standing({ settlement: "void", display: "void" }) },
    ];
    for (const candidate of blocked) {
      expect(invoiceTile([{ ...candidate, path: "/invoice/newer" }, payable], now))
        .toMatchObject({ href: "/invoice/payable", nextStep: "pay_balance" });
    }
    expect(invoiceTile([payable, { ...payable, path: "/invoice/older" }], now)?.href).toBe("/invoice/payable");
  });

  it("shows nothing when there is no issued invoice", () => {
    expect(invoiceTile([], now)).toBeNull();
  });
});

describe("contractTile", () => {
  const sent = contractRow({ status: "sent", sent_at: "2027-03-10T18:00:00Z" });

  it("asks for a signature until the client has signed", () => {
    expect(contractTile([{ contract: sent, path: "/contract/abc" }], TODAY, now))
      .toEqual({ status: "Awaiting your signature", action: "Review & sign", href: "/contract/abc", nextStep: "sign_contract" });
  });

  it("reads as signed once every signature is in", () => {
    const partly = contractRow({ status: "sent", client_signed_at: "2027-03-10T19:00:00Z" });
    expect(contractTile([{ contract: partly, path: "/contract/abc" }], TODAY, now)?.status).toBe("Signed by you");
    const done = contractRow({ status: "sent", client_signed_at: "2027-03-10T19:00:00Z", completed_at: "2027-03-10T20:00:00Z" });
    expect(contractTile([{ contract: done, path: "/contract/abc" }], TODAY, now))
      .toMatchObject({ status: "Signed", action: "View contract" });
  });

  it("never asks to sign a draft, already signed, expired or inaccessible contract", () => {
    expect(contractTile([{ contract: contractRow({ status: "draft" }), path: "/contract/a" }], TODAY, now)).toBeNull();
    for (const changes of [
      { client_signed_at: "2027-03-10T19:00:00Z" },
      { sign_by: "2027-01-01" },
      { link_expires_at: "2027-01-01T00:00:00Z" },
    ]) {
      expect(contractTile([{ contract: { ...sent, ...changes }, path: "/contract/a" }], TODAY, now)?.nextStep).toBeNull();
    }
  });

  it("prefers an older signable contract over newer completed or expired contracts", () => {
    const signable = { contract: sent, path: "/contract/signable" };
    for (const change of [
      { completed_at: "2027-03-10T19:00:00Z" },
      { sign_by: "2027-01-01" },
      { link_expires_at: "2027-01-01T00:00:00Z" },
      { superseded_by_id: "replacement-id" },
    ]) {
      expect(contractTile([{ contract: { ...sent, ...change }, path: "/contract/newer" }, signable], TODAY, now))
        .toMatchObject({ href: "/contract/signable", nextStep: "sign_contract" });
    }
    expect(contractTile([signable, { ...signable, path: "/contract/older" }], TODAY, now)?.href).toBe("/contract/signable");
  });

  it("skips a contract that was declined, voided or replaced", () => {
    const declined = contractRow({ status: "declined" });
    const replaced = contractRow({ status: "sent", superseded_by_id: "99999999-9999-4999-8999-999999999999" });
    expect(contractTile([{ contract: declined, path: "/contract/a" }, { contract: replaced, path: "/contract/b" }], TODAY, now)).toBeNull();
    expect(contractTile([{ contract: declined, path: "/contract/a" }, { contract: sent, path: "/contract/c" }], TODAY, now)?.href).toBe("/contract/c");
  });
});

describe("galleryHref", () => {
  const gallery = { slug: "ana-grad", status: "published" as const, expires_at: null, is_practice: false };

  it("links the published gallery", () => {
    expect(galleryHref([gallery], now)).toBe("/gallery/ana-grad");
  });

  it("never links a draft, expired or practice gallery", () => {
    expect(galleryHref([{ ...gallery, status: "draft" }], now)).toBeNull();
    expect(galleryHref([{ ...gallery, expires_at: "2027-01-01T00:00:00Z" }], now)).toBeNull();
    expect(galleryHref([{ ...gallery, is_practice: true }], now)).toBeNull();
  });
});
