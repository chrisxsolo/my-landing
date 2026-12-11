// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { InvoiceView } from "@/app/invoice/InvoiceView";
import { doc } from "./clientDocumentFixtures";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
afterEach(cleanup);
const view = (pending = false, verificationUnavailable = false) => render(<InvoiceView doc={doc()} pdfHref="/pdf" previewNote={null} token="test" payMode="live" verificationUnavailable={verificationUnavailable}
  reports={{ pending: pending ? [{ method: "zelle", amountCents: 25000, reportedAt: "2027-03-10T20:00:00Z" }] : [], closed: null, canReport: true }} />);

it("shows the next amount, deadline, and balance visibly before checkout", () => {
  view();
  const due = screen.getByText("Due now · Initial retainer");
  expect(due.closest(".sr-only")).toBeNull();
  expect(screen.getByText("Balance after this payment")).toBeTruthy();
  expect(screen.getByRole("button", { name: "Pay Initial retainer · $250.00" }).textContent).toBe("Pay Initial retainer · $250.00");
  fireEvent.click(screen.getByRole("button", { name: "Pay Initial retainer · $250.00" }));
  fireEvent.click(screen.getByRole("button", { name: "Pay full balance · $500.00" }));
  expect(screen.getByText("Payment amount: $500.00")).toBeTruthy();
});

it("replaces the pay prompt while a transfer awaits verification", () => {
  view(true);
  expect(screen.queryByRole("button", { name: /Pay Initial retainer/ })).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Review reported payment" }));
  expect(screen.getByText(/Do not send this payment again/)).toBeTruthy();
  expect(screen.queryByText(/Send your payment in your own/)).toBeNull();
});

it("returns from full balance to the selected installment amount", () => {
  view();
  fireEvent.click(screen.getByRole("button", { name: "Pay Initial retainer · $250.00" }));
  fireEvent.click(screen.getByRole("button", { name: "Pay full balance · $500.00" }));
  fireEvent.click(screen.getByRole("button", { name: "Back · Invoice #2001" }));
  expect((screen.getByRole("checkbox") as HTMLInputElement).checked).toBe(true);
  expect(screen.getByRole("button", { name: "Pay $250.00" })).toBeTruthy();
});

it("withholds payment instructions until report verification is available", () => {
  view(false, true);
  expect(screen.queryByRole("button", { name: /Pay Initial retainer/ })).toBeNull();
  expect(screen.queryByRole("button", { name: "Review reported payment" })).toBeNull();
  expect(screen.getByRole("alert").textContent).toContain("Please wait before sending a payment");
  expect(screen.getByRole("button", { name: "Retry payment status" })).toBeTruthy();
  expect(screen.queryByText("pay@example.com")).toBeNull();
});
