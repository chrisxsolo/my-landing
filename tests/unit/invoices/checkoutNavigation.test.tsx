// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { doc } from "./clientDocumentFixtures";
import type { InvoiceDocumentPayment } from "@/lib/invoices/document";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
const { InvoiceView } = await import("@/app/invoice/InvoiceView");
const payment = (remainingCents: number, status: InvoiceDocumentPayment["status"] = "unpaid"): InvoiceDocumentPayment => ({
  label: "Installment", amountCents: 25000, remainingCents, dueDate: "2027-03-12", status, statusLabel: status, receivedOn: null,
});
const view = (payments: InvoiceDocumentPayment[], outstandingCents = 50000) => render(<InvoiceView
  doc={doc({ payments, outstandingCents })} pdfHref="/pdf" previewNote={null} token="test"
  reports={{ pending: [], closed: null, canReport: true }} payMode="live" />);
const open = () => fireEvent.click(screen.getByRole("button", { name: "Pay invoice · $250.00" }));
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

describe("checkout navigation", () => {
  it("includes earlier unpaid installments when a later one is selected, then reports the selected total", () => {
    const fetch = vi.fn(); vi.stubGlobal("fetch", fetch);
    view([payment(25000), payment(25000)]); open();
    fireEvent.click(screen.getByRole("checkbox", { name: "Payment 2: Installment" }));
    expect((screen.getByRole("checkbox", { name: "Payment 1: Installment" }) as HTMLInputElement).checked).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: "Pay $500.00", exact: true }));
    expect(screen.getByText("Payment amount: $500.00")).toBeTruthy();
    fireEvent.click(within(screen.getByRole("group", { name: "Payment method" })).getByRole("radio", { name: "Zelle" }));
    fireEvent.click(screen.getByRole("button", { name: "I’ve sent my payment" }));
    expect((screen.getByLabelText("Amount you sent") as HTMLInputElement).value).toBe("500.00");
    expect(fetch).not.toHaveBeenCalled();
  });

  it("omits paid installments and only asks for the unpaid portion of a partial installment", () => {
    view([payment(0, "paid"), payment(10000, "partially_paid")], 10000); open();
    expect(screen.getAllByRole("checkbox")).toHaveLength(1);
    expect(screen.getByRole("button", { name: "Pay $100.00", exact: true })).toBeTruthy();
  });

  it("keeps an unanswered report and its retry key across back, close, and reopen", async () => {
    const requests: Record<string, unknown>[] = [];
    vi.stubGlobal("fetch", vi.fn(async (_url: string, init: RequestInit) => {
      requests.push(JSON.parse(String(init.body))); throw new TypeError("Connection lost");
    }));
    view([payment(25000), payment(25000)]); open();
    fireEvent.click(screen.getByRole("button", { name: "Pay $250.00", exact: true }));
    fireEvent.click(within(screen.getByRole("group", { name: "Payment method" })).getByRole("radio", { name: "Zelle" }));
    fireEvent.click(screen.getByRole("button", { name: "I’ve sent my payment" }));
    fireEvent.click(screen.getByRole("button", { name: "Notify studio" }));
    await waitFor(() => expect(screen.getByRole("alert")).toBeTruthy());
    fireEvent.click(screen.getByRole("button", { name: "Back · Invoice #2001" }));
    fireEvent.click(screen.getByRole("button", { name: "Back · Invoice #2001" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(document.body.style.overflow).not.toBe("hidden");
    open();
    fireEvent.click(screen.getByRole("button", { name: "Pay $250.00", exact: true }));
    fireEvent.click(screen.getByRole("button", { name: "Notify studio" }));
    await waitFor(() => expect(requests).toHaveLength(2));
    expect(requests[1].idempotency_key).toBe(requests[0].idempotency_key);
  });
});
