// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { BulkToolbar, SelectionCheckbox } from "@/app/admin/bulk/BulkToolbar";
import { useBulkSelection } from "@/app/admin/bulk/useBulkSelection";
import { InvoiceDashboard } from "@/app/admin/invoices/InvoiceDashboard";
import { ContractDashboard } from "@/app/admin/contracts/ContractDashboard";
import { GalleryDashboardCard } from "@/app/admin/galleries/GalleryDashboardCard";
import type { BulkAction } from "@/app/admin/bulk/runBulkAction";
import type { InvoiceSummary } from "@/lib/invoices/adminView";
import type { ContractSummary } from "@/lib/contracts/adminView";
import type { AdminGallery } from "@/lib/galleries/types";

afterEach(() => { cleanup(); vi.restoreAllMocks(); });
const rows = [{ id: "a", name: "Alice" }, { id: "b", name: "Ben" }];
type Row = typeof rows[number];
function Harness({ scope = "all", action, visible = rows, changed = vi.fn() }: {
  scope?: string; action: BulkAction<Row>; visible?: Row[]; changed?: () => void;
}) {
  const selection = useBulkSelection(visible, scope);
  return <>
    <BulkToolbar noun="records" visibleCount={visible.length} selection={selection} actions={[action]} label={row => row.name} onChanged={changed} showToast={vi.fn()} />
    {visible.map(row => <SelectionCheckbox key={row.id} label={`Select ${row.name}`} checked={selection.has(row.id)} onChange={() => selection.toggle(row.id)} />)}
  </>;
}
const action = (perform = vi.fn().mockResolvedValue({})): BulkAction<Row> => ({
  id: "delete", label: "Delete drafts", description: "Delete forever.", confirmation: "DELETE", danger: true,
  eligible: () => true, perform,
});

it("requires typed confirmation and keeps only failed records selected", async () => {
  const perform = vi.fn(async (row: Row) => { if (row.id === "b") throw new Error("This record was issued"); });
  vi.spyOn(console, "error").mockImplementation(() => {});
  const changed = vi.fn();
  render(<Harness action={action(perform)} changed={changed} />);
  fireEvent.click(screen.getByLabelText("Select all 2 visible records"));
  fireEvent.click(screen.getByRole("button", { name: "Delete drafts (2)" }));
  const dialog = screen.getByRole("dialog");
  const confirm = within(dialog).getByRole("button", { name: "Confirm delete drafts" });
  expect((confirm as HTMLButtonElement).disabled).toBe(true);
  fireEvent.change(within(dialog).getByLabelText("Type DELETE to confirm"), { target: { value: "DELETE" } });
  fireEvent.click(confirm);
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  expect(perform).toHaveBeenCalledTimes(2);
  expect(changed).toHaveBeenCalledOnce();
  expect((screen.getByLabelText("Select Alice") as HTMLInputElement).checked).toBe(false);
  expect((screen.getByLabelText("Select Ben") as HTMLInputElement).checked).toBe(true);
  expect(screen.getByText("Ben: This record was issued")).toBeTruthy();
});

it("clears selection on filter changes and does not revive it when returning", () => {
  const a = action();
  const view = render(<Harness action={a} />);
  fireEvent.click(screen.getByLabelText("Select Alice"));
  view.rerender(<Harness action={a} scope="search" visible={[rows[1]]} />);
  expect(screen.queryByText("1 selected")).toBeNull();
  view.rerender(<Harness action={a} scope="all" />);
  expect((screen.getByLabelText("Select Alice") as HTMLInputElement).checked).toBe(false);
});

it("selects only loaded records; loading more does not silently select them", () => {
  const a = action();
  const view = render(<Harness action={a} visible={[rows[0]]} />);
  fireEvent.click(screen.getByLabelText("Select all 1 visible records"));
  view.rerender(<Harness action={a} />);
  expect((screen.getByLabelText("Select Ben") as HTMLInputElement).checked).toBe(false);
  expect((screen.getByLabelText("Select all 2 visible records") as HTMLInputElement).indeterminate).toBe(true);
  expect(screen.getByText("1 selected")).toBeTruthy();
});

it("prevents duplicate submission while a batch is running and cannot dismiss it with Escape", async () => {
  let finish!: () => void;
  const perform = vi.fn(() => new Promise<void>(resolve => { finish = resolve; }));
  render(<Harness action={{ ...action(perform), confirmation: undefined }} visible={[rows[0]]} />);
  fireEvent.click(screen.getByLabelText("Select Alice"));
  fireEvent.click(screen.getByRole("button", { name: "Delete drafts (1)" }));
  const confirm = screen.getByRole("button", { name: "Confirm delete drafts" });
  fireEvent.click(confirm);
  fireEvent.click(confirm);
  fireEvent.keyDown(window, { key: "Escape" });
  expect(screen.getByRole("dialog")).toBeTruthy();
  expect(perform).toHaveBeenCalledOnce();
  const beforeUnload = new Event("beforeunload", { cancelable: true });
  window.dispatchEvent(beforeUnload);
  expect(beforeUnload.defaultPrevented).toBe(true);
  finish();
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
});

it("requires a useful void reason and previews skipped records", () => {
  render(<Harness action={{ ...action(), confirmation: undefined, requiresReason: true, eligible: row => row.id === "a" }} />);
  fireEvent.click(screen.getByLabelText("Select all 2 visible records"));
  fireEvent.click(screen.getByRole("button", { name: "Delete drafts (1)" }));
  expect(screen.getByText(/1 selected item\(s\) are not eligible/)).toBeTruthy();
  const confirm = screen.getByRole("button", { name: "Confirm delete drafts" }) as HTMLButtonElement;
  expect(confirm.disabled).toBe(true);
  fireEvent.change(screen.getByLabelText(/Reason/), { target: { value: "Duplicate record" } });
  expect(confirm.disabled).toBe(false);
});

const callbacks = { onOpen: vi.fn(), onNew: vi.fn(), onSettings: vi.fn(), onPractice: vi.fn(), onChanged: vi.fn(), showToast: vi.fn() };
it("invoice selection does not open the editor and search clears it", () => {
  const invoice = { id: "a", number: 12, status: "draft", clientName: "Alice", clientEmail: "alice@example.com", serviceLabel: "Graduation", totalCents: 0, paidCents: 0, outstandingCents: 0, overdueCents: 0, pendingReports: 0, createdAt: "2026-12-10", issueDate: "2026-12-10" } as InvoiceSummary;
  render(<InvoiceDashboard {...callbacks} invoices={[invoice]} metrics={{ outstandingCents: 0, overdueCents: 0, receivedThisMonthCents: 0, awaitingPayment: 0, overdue: 0, drafts: 1 }} exportUrl="/export" />);
  fireEvent.click(screen.getByLabelText("Select invoice #12 for Alice"));
  expect(callbacks.onOpen).not.toHaveBeenCalled();
  expect(screen.getByRole("button", { name: "Delete drafts / voided (1)" })).toBeTruthy();
  fireEvent.change(screen.getByLabelText("Search invoices"), { target: { value: "nobody" } });
  expect(screen.queryByText("1 selected")).toBeNull();
});

it("runs only the selected contract tool once, after an internal press loses focus", () => {
  const onSettings = vi.fn(), onTemplates = vi.fn(), onPractice = vi.fn();
  render(<ContractDashboard {...callbacks} onSettings={onSettings} onTemplates={onTemplates} onPractice={onPractice}
    contracts={[]} metrics={{ drafts: 0, awaiting: 0, needsCountersignature: 0, signed: 0 }} />);
  const trigger = screen.getByLabelText("Contracts tools");
  const menu = trigger.closest("details")!;
  for (const label of ["Contract settings", "Templates", "Practice contract"]) {
    fireEvent.click(trigger);
    const item = within(menu).getByRole("button", { name: label });
    fireEvent.pointerDown(item);
    fireEvent.blur(trigger, { relatedTarget: null });
    expect(menu.open).toBe(true);
    fireEvent.click(item);
    expect(menu.open).toBe(false);
  }
  for (const handler of [onSettings, onTemplates, onPractice]) expect(handler).toHaveBeenCalledOnce();
});

it("signed contracts cannot be selected for bulk deletion or voiding", () => {
  const contract = { id: "a", contract_number: 15, status: "signed", client_name: "Alice", created_at: "2026-12-10", signed_at: "2026-12-10", invoice_number: null, inquiry_id: null } as ContractSummary;
  render(<ContractDashboard {...callbacks} onTemplates={vi.fn()} contracts={[contract]} metrics={{ drafts: 0, awaiting: 0, needsCountersignature: 0, signed: 1 }} />);
  fireEvent.click(screen.getByLabelText("Select contract #15 for Alice"));
  expect((screen.getByRole("button", { name: "Void unsigned contracts (0)" }) as HTMLButtonElement).disabled).toBe(true);
  expect((screen.getByRole("button", { name: "Delete drafts / voided (0)" }) as HTMLButtonElement).disabled).toBe(true);
});

it("gallery selection is outside its editor link and keyboard accessible", () => {
  const select = vi.fn();
  render(<GalleryDashboardCard gallery={{ id: "a", title: "Graduation", status: "draft" } as AdminGallery} checkedAt={0} checked={false} disabled={false} onSelect={select} showToast={vi.fn()} />);
  const checkbox = screen.getByLabelText("Select gallery Graduation");
  expect(checkbox.closest("a")).toBeNull();
  fireEvent.click(checkbox);
  expect(select).toHaveBeenCalledOnce();
});
