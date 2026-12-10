// @vitest-environment jsdom
import { useState } from "react";
import { afterEach, expect, it } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { InvoiceScheduleEditor } from "@/app/admin/invoices/InvoiceScheduleEditor";
import { blankInvoice } from "@/lib/invoices/fromDraft";
import { withFields, withItems } from "@/app/admin/invoices/editorState";

const initial = () => withFields(withItems(blankInvoice("2026-12-10"), [{ kind: "custom", catalog_key: "", name: "Session", description: "", quantity: 1, unit_cents: 53000 }]), { session_date: "2027-01-23" });
function Harness() {
  const [form, setForm] = useState(initial);
  return <InvoiceScheduleEditor form={form} onChange={schedule => setForm(current => ({ ...current, schedule }))} onFinalDate={due_date => setForm(current => withFields(current, { due_date }))} />;
}
afterEach(cleanup);
it("switches from two payments to one and back with correct amounts and dates", () => {
  render(<Harness />);
  const toggle = screen.getByRole("switch", { name: "Payment Schedule" });
  expect(toggle.getAttribute("aria-checked")).toBe("true");
  fireEvent.click(toggle);
  expect((screen.getByLabelText("Payment 1 amount") as HTMLInputElement).value).toBe("530.00");
  expect((screen.getByLabelText("Payment 1 due date") as HTMLInputElement).value).toBe("2027-01-23");
  fireEvent.click(toggle);
  expect((screen.getByLabelText("Payment 1 due date") as HTMLInputElement).value).toBe("2026-12-17");
  expect((screen.getByLabelText("Payment 2 amount") as HTMLInputElement).value).toBe("265.00");
});
it("adds and removes installments without leaving the schedule short", () => {
  render(<Harness />);
  fireEvent.click(screen.getByRole("button", { name: /Add another payment/ }));
  expect((screen.getByLabelText("Payment 2 amount") as HTMLInputElement).value).toBe("132.50");
  expect((screen.getByLabelText("Payment 3 amount") as HTMLInputElement).value).toBe("132.50");
  fireEvent.click(screen.getByRole("button", { name: "Remove Payment 2" }));
  expect((screen.getByLabelText("Payment 2 amount") as HTMLInputElement).value).toBe("265.00");
});
it("keeps the final deadline when the last of three payments is removed", () => {
  render(<Harness />);
  fireEvent.click(screen.getByRole("button", { name: /Add another payment/ }));
  fireEvent.click(screen.getByRole("button", { name: "Remove Payment 3" }));
  expect((screen.getByLabelText("Payment 2 due date") as HTMLInputElement).value).toBe("2027-01-23");
});
