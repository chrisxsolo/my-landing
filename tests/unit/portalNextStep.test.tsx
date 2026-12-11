// @vitest-environment jsdom
import React from "react";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import PortalNextStep from "@/app/components/portal-next-step";
import { toClientSessionDTO } from "@/lib/clientSessions";
import { selectPortalNextStep } from "@/lib/portalNextStep";
import { sessionRow } from "./portalDocuments/fixtures";

const session = toClientSessionDTO(sessionRow());
const contract = { status: "Awaiting your signature", href: "/contract/client", action: "Review & sign", nextStep: "sign_contract" as const };
const invoice = { status: "Unpaid", href: "/invoice/client", action: "View invoice", nextStep: "pay_balance" as const };
const documents = { contract, invoice, galleryHref: "/gallery/client" };
afterEach(cleanup);

describe("portal next step", () => {
  it("prioritizes signing, payment and a published gallery in order", () => {
    expect(selectPortalNextStep([{ ...session, documents }])?.kind).toBe("sign_contract");
    expect(selectPortalNextStep([{ ...session, documents: { ...documents, contract: null } }])?.kind).toBe("pay_balance");
    expect(selectPortalNextStep([{ ...session, documents: { ...documents, contract: null, invoice: null } }])?.kind).toBe("view_gallery");
  });

  it("surfaces an older session's signing action with the correct document and session context", () => {
    const older = { ...session, id: "older", sessionType: "Family", documents };
    render(<PortalNextStep sessions={[session, older]} />);
    expect(screen.getByRole("heading", { name: "Sign your contract" })).toBeTruthy();
    expect(screen.getByRole("link", { name: "Sign your contract" }).getAttribute("href")).toBe(contract.href);
    expect(screen.getByText(/Family ·/)).toBeTruthy();
  });

  it("does not ask for another payment while verification is pending", () => {
    render(<PortalNextStep sessions={[{ ...session, documents: {
      contract: null, galleryHref: null, invoice: { ...invoice, nextStep: "payment_pending" },
    } }]} />);
    expect(screen.getByRole("heading", { name: "Payment awaiting verification" })).toBeTruthy();
    expect(screen.queryByRole("link", { name: "Pay your remaining balance" })).toBeNull();
    expect(screen.getByRole("link", { name: "View payment details" }).getAttribute("href")).toBe(invoice.href);
  });

  it("uses gallery readiness while a payment is being verified", () => {
    expect(selectPortalNextStep([{ ...session, documents: {
      ...documents, contract: null, invoice: { ...invoice, nextStep: "payment_pending" },
    } }])?.kind).toBe("view_gallery");
  });

  it("does not infer actions from manual statuses, stale links or missing readiness metadata", () => {
    expect(selectPortalNextStep([{ ...session, contractStatus: "Awaiting your signature", invoiceStatus: "Unpaid", galleryUrl: "/gallery/unverified" }])).toBeNull();
    expect(selectPortalNextStep([{ ...session, documents: {
      contract: { ...contract, href: null }, invoice: { ...invoice, nextStep: null }, galleryHref: null,
    } }])).toBeNull();
    const { container } = render(<PortalNextStep sessions={[session]} />);
    expect(container.innerHTML).toBe("");
  });
});
