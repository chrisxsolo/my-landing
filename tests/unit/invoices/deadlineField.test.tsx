// @vitest-environment jsdom
// The deadline picker: the calendar button offers 3, 4, 6, 7 and 14 days
// first, each with its date on the studio's calendar, then the calendar.
// Picking one changes the field it belongs to and nothing else; opening and
// closing the choices changes nothing at all.

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { DeadlineField } from "@/app/admin/invoices/DeadlineField";
import { InvoiceDatesAndNotes } from "@/app/admin/invoices/InvoiceFieldsForm";
import { InvoiceScheduleEditor } from "@/app/admin/invoices/InvoiceScheduleEditor";
import type { EditorForm } from "@/app/admin/invoices/editorState";
import type { InvoiceFieldsInput, InvoiceScheduleInput } from "@/lib/invoices/types";

// 23:30 on Wednesday 2026-12-09 in Los Angeles; already the 10th in UTC.
const LATE_EVENING = new Date("2026-12-10T07:30:00Z");

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(LATE_EVENING);
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

const open = (label: string) => {
  fireEvent.click(screen.getByRole("button", { name: `Quick dates for ${label}` }));
  return screen.getByRole("dialog", { name: `${label}: quick dates` });
};

function field(value: string | null = null, label = "Sign by") {
  const onChange = vi.fn();
  render(<DeadlineField label={label} value={value} onChange={onChange} />);
  return onChange;
}

describe("the quick choices", () => {
  it("lists 3, 4, 6, 7 and 14 days with their Los Angeles dates, then the calendar", () => {
    field();
    const choices = within(open("Sign by")).getAllByRole("button").map((button) => button.textContent);
    expect(choices).toEqual([
      "In 3 daysSat, Dec 12", "In 4 daysSun, Dec 13", "In 6 daysTue, Dec 15", "In 7 daysWed, Dec 16", "In 14 daysWed, Dec 23", "Set", "Choose a date…",
    ]);
  });

  it("shows the year once a date falls in another year", () => {
    vi.setSystemTime(new Date("2026-12-28T20:00:00Z"));
    field();
    expect(within(open("Sign by")).getByRole("button", { name: /In 7 days/ }).textContent).toBe("In 7 daysMon, Jan 4, 2027");
  });

  it.each([[3, "2026-12-12"], [4, "2026-12-13"], [6, "2026-12-15"], [7, "2026-12-16"], [14, "2026-12-23"]])("In %i days writes %s", (days, date) => {
    const onChange = field();
    fireEvent.click(within(open("Sign by")).getByRole("button", { name: new RegExp(`In ${days} days`) }));
    expect(onChange).toHaveBeenCalledExactlyOnceWith(date);
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Quick dates for Sign by" }));
  });

  it("works the date out when it is picked, not when the choices were opened", () => {
    const onChange = field();
    const dialog = open("Sign by");
    vi.setSystemTime(new Date("2026-12-10T08:00:05Z"));
    fireEvent.click(within(dialog).getByRole("button", { name: /In 3 days/ }));
    expect(onChange).toHaveBeenCalledExactlyOnceWith("2026-12-13");
  });

  it("moves the dates on when midnight passes while the choices are showing", () => {
    field();
    const dialog = open("Sign by");
    act(() => { vi.advanceTimersByTime(31 * 60 * 1000); });
    expect(within(dialog).getByRole("button", { name: /In 3 days/ }).textContent).toBe("In 3 daysSun, Dec 13");
  });

  it("does not report a change when the date picked is the one already there", () => {
    const onChange = field("2026-12-12");
    fireEvent.click(within(open("Sign by")).getByRole("button", { name: /In 3 days/ }));
    expect(onChange).not.toHaveBeenCalled();
  });
});

describe("a number of days typed by hand", () => {
  it("sets that many days from today", () => {
    const onChange = field();
    const dialog = open("Sign by");
    fireEvent.change(within(dialog).getByLabelText("Number of days from today"), { target: { value: "10" } });
    fireEvent.click(within(dialog).getByRole("button", { name: "Set" }));
    expect(onChange).toHaveBeenCalledExactlyOnceWith("2026-12-19");
  });

  it.each(["", "0", "-2", "1.5", "soon", "400"])("refuses %j", (text) => {
    const onChange = field();
    const dialog = open("Sign by");
    const days = within(dialog).getByLabelText("Number of days from today");
    fireEvent.change(days, { target: { value: text } });
    expect((within(dialog).getByRole("button", { name: "Set" }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.submit(days.closest("form") as HTMLFormElement);
    expect(onChange).not.toHaveBeenCalled();
  });
});

describe("the calendar and the field itself", () => {
  it("Choose a date… opens the browser's calendar on the field and changes nothing", () => {
    const showPicker = vi.fn();
    Object.defineProperty(HTMLInputElement.prototype, "showPicker", { configurable: true, value: showPicker });
    const onChange = field();
    fireEvent.click(within(open("Sign by")).getByRole("button", { name: "Choose a date…" }));
    expect(showPicker).toHaveBeenCalledOnce();
    expect(document.activeElement).toBe(screen.getByLabelText("Sign by"));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(onChange).not.toHaveBeenCalled();
    delete (HTMLInputElement.prototype as { showPicker?: unknown }).showPicker;
  });

  it("still puts the cursor in the field where the browser will not open a calendar", () => {
    Object.defineProperty(HTMLInputElement.prototype, "showPicker", { configurable: true, value: () => { throw new DOMException("no", "NotAllowedError"); } });
    field();
    fireEvent.click(within(open("Sign by")).getByRole("button", { name: "Choose a date…" }));
    expect(document.activeElement).toBe(screen.getByLabelText("Sign by"));
    delete (HTMLInputElement.prototype as { showPicker?: unknown }).showPicker;
  });

  it("takes a date typed into the field", () => {
    const onChange = field();
    fireEvent.change(screen.getByLabelText("Sign by"), { target: { value: "2027-01-05" } });
    expect(onChange).toHaveBeenCalledExactlyOnceWith("2027-01-05");
  });

  it("offers No deadline only when there is one to remove", () => {
    field(null);
    expect(within(open("Sign by")).queryByRole("button", { name: "No deadline" })).toBeNull();
    cleanup();
    const onChange = field("2026-12-20");
    fireEvent.click(within(open("Sign by")).getByRole("button", { name: "No deadline" }));
    expect(onChange).toHaveBeenCalledExactlyOnceWith(null);
  });

  it("clears when the field is emptied", () => {
    const onChange = field("2026-12-20");
    fireEvent.change(screen.getByLabelText("Sign by"), { target: { value: "" } });
    expect(onChange).toHaveBeenCalledExactlyOnceWith(null);
  });
});

describe("opening and closing", () => {
  it("says whether the choices are open and puts the focus on the first one", () => {
    field();
    const trigger = screen.getByRole("button", { name: "Quick dates for Sign by" });
    expect(trigger.getAttribute("aria-expanded")).toBe("false");
    const dialog = open("Sign by");
    expect(trigger.getAttribute("aria-expanded")).toBe("true");
    expect(trigger.getAttribute("aria-controls")).toBe(dialog.id);
    expect(document.activeElement).toBe(within(dialog).getByRole("button", { name: /In 3 days/ }));
  });

  it("moves through the choices with the arrow keys, Home and End", () => {
    field("2026-12-20");
    const dialog = open("Sign by");
    const focused = () => document.activeElement?.textContent || (document.activeElement as HTMLInputElement).getAttribute("aria-label");
    fireEvent.keyDown(document.activeElement as Element, { key: "ArrowDown" });
    expect(focused()).toMatch(/In 4 days/);
    fireEvent.keyDown(document.activeElement as Element, { key: "ArrowUp" });
    fireEvent.keyDown(document.activeElement as Element, { key: "ArrowUp" });
    expect(focused()).toBe("No deadline");
    fireEvent.keyDown(document.activeElement as Element, { key: "Home" });
    expect(focused()).toMatch(/In 3 days/);
    fireEvent.keyDown(document.activeElement as Element, { key: "End" });
    expect(focused()).toBe("No deadline");
    expect(dialog.contains(document.activeElement)).toBe(true);
  });

  it("walks down past the typed-days row to the calendar and back, and leaves Home and End to the caret while typing", () => {
    field("2026-12-20");
    open("Sign by");
    const down = () => fireEvent.keyDown(document.activeElement as Element, { key: "ArrowDown" });
    const seen: string[] = [];
    for (let step = 0; step < 7; step += 1) { down(); seen.push(document.activeElement?.textContent || (document.activeElement as HTMLInputElement).getAttribute("aria-label") || ""); }
    // The Set button is off until a number is typed, so the arrows step over it.
    expect(seen.map((text) => text.replace(/(Sun|Mon|Tue|Wed|Thu|Fri|Sat).*/, "").trim())).toEqual(["In 4 days", "In 6 days", "In 7 days", "In 14 days", "Number of days from today", "Choose a date…", "No deadline"]);
    const days = screen.getByLabelText("Number of days from today");
    act(() => days.focus());
    expect(fireEvent.keyDown(days, { key: "Home" })).toBe(true);
    expect(document.activeElement).toBe(days);
  });

  it("closes on Escape, a click elsewhere, focus moving away or a second click, changing nothing", () => {
    const onChange = field("2026-12-20");
    const trigger = screen.getByRole("button", { name: "Quick dates for Sign by" });

    fireEvent.keyDown(within(open("Sign by")).getByRole("button", { name: /In 3 days/ }), { key: "Escape" });
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(document.activeElement).toBe(trigger);

    open("Sign by");
    fireEvent.mouseDown(document.body);
    expect(screen.queryByRole("dialog")).toBeNull();

    open("Sign by");
    const elsewhere = document.body.appendChild(document.createElement("button"));
    act(() => elsewhere.focus());
    expect(screen.queryByRole("dialog")).toBeNull();
    elsewhere.remove();

    open("Sign by");
    fireEvent.click(trigger);
    expect(screen.queryByRole("dialog")).toBeNull();

    expect(onChange).not.toHaveBeenCalled();
  });
});

describe("each payment has its own deadline", () => {
  const schedule: InvoiceScheduleInput[] = [
    { kind: "retainer", label: "Initial retainer", amount_cents: 5000, due_date: "2026-12-11" },
    { kind: "balance", label: "Remaining balance", amount_cents: 5000, due_date: "2027-01-20" },
  ];
  const form = (): EditorForm => ({
    fields: { tax_rate_bps: 0, session_date: null, due_date: "2027-01-20" } as InvoiceFieldsInput,
    items: [{ kind: "custom", catalog_key: "", name: "Practice session", description: "", quantity: 1, unit_cents: 10000 }],
    schedule,
  });

  it.each([[1, 0], [2, 1]])("a quick date on Payment %i changes that row only", (number, index) => {
    const onChange = vi.fn();
    render(<InvoiceScheduleEditor form={form()} onChange={onChange} />);
    fireEvent.click(within(open(`Payment ${number} due date`)).getByRole("button", { name: /In 7 days/ }));
    expect(onChange).toHaveBeenCalledExactlyOnceWith(schedule.map((row, at) => (at === index ? { ...row, due_date: "2026-12-16" } : row)));
  });

  it("opening one row's choices closes nothing else and changes nothing", () => {
    const onChange = vi.fn();
    render(<InvoiceScheduleEditor form={form()} onChange={onChange} />);
    open("Payment 1 due date");
    fireEvent.mouseDown(screen.getByRole("button", { name: "Quick dates for Payment 2 due date" }));
    open("Payment 2 due date");
    expect(screen.getAllByRole("dialog")).toHaveLength(1);
    fireEvent.keyDown(document.activeElement as Element, { key: "Escape" });
    expect(onChange).not.toHaveBeenCalled();
  });

  it("No deadline on one row leaves the other row's date", () => {
    const onChange = vi.fn();
    render(<InvoiceScheduleEditor form={form()} onChange={onChange} />);
    fireEvent.click(within(open("Payment 2 due date")).getByRole("button", { name: "No deadline" }));
    expect(onChange).toHaveBeenCalledExactlyOnceWith([schedule[0], { ...schedule[1], due_date: null }]);
  });
});

describe("the final due date", () => {
  it("is the only thing a quick date changes: never the issue date", () => {
    const set = vi.fn();
    const fields = { issue_date: "2026-12-09", session_date: "2027-01-20", due_date: null, tax_rate_bps: 0, notes: "", internal_notes: "" } as InvoiceFieldsInput;
    render(<InvoiceDatesAndNotes fields={fields} set={set} />);
    fireEvent.click(within(open("Final due date")).getByRole("button", { name: /In 14 days/ }));
    expect(set).toHaveBeenCalledExactlyOnceWith({ due_date: "2026-12-23" });
    expect((screen.getByLabelText("Issue date") as HTMLInputElement).value).toBe("2026-12-09");
    expect(screen.queryByRole("button", { name: "Quick dates for Issue date" })).toBeNull();
  });
});

describe("a payment's share of the total", () => {
  const thirds: InvoiceScheduleInput[] = [14167, 14167, 14166].map((amount_cents, at) => ({ kind: "installment", label: `Payment ${at + 1}`, amount_cents, due_date: null }));
  const form = (): EditorForm => ({
    fields: { tax_rate_bps: 0, session_date: null, due_date: null } as InvoiceFieldsInput,
    items: [{ kind: "custom", catalog_key: "", name: "Session", description: "", quantity: 1, unit_cents: 42500 }],
    schedule: thirds,
  });
  const share = () => screen.getByLabelText("Payment 1 percent of total") as HTMLInputElement;

  it("sets the amount in whole cents and rebalances the final payment when a share is typed", () => {
    const onChange = vi.fn();
    render(<InvoiceScheduleEditor form={form()} onChange={onChange} />);
    expect(share().value).toBe("33.33");
    fireEvent.change(share(), { target: { value: "50" } });
    fireEvent.blur(share());
    expect(onChange).toHaveBeenCalledExactlyOnceWith(thirds.map((row, at) => ({ ...row, amount_cents: [21250, 14167, 7083][at] })));
  });

  it("changes nothing when the rounded share is typed back, or when it is not a share at all", () => {
    const onChange = vi.fn();
    render(<InvoiceScheduleEditor form={form()} onChange={onChange} />);
    for (const typed of ["33.33", "abc", "140", ""]) {
      fireEvent.change(share(), { target: { value: typed } });
      fireEvent.blur(share());
    }
    expect(onChange).not.toHaveBeenCalled();
    expect(share().value).toBe("33.33");
  });
});

describe("the invoice calendar", () => {
  it("focuses the selected date and closes with Escape without changing it", () => {
    const onChange = vi.fn();
    render(<DeadlineField calendar label="Final payment" value="2027-01-23" onChange={onChange} />);
    const dialog = open("Final payment");
    const selected = within(dialog).getByRole("button", { name: "2027-01-23" });
    expect(document.activeElement).toBe(selected);
    fireEvent.keyDown(selected, { key: "Escape" });
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(onChange).not.toHaveBeenCalled();
  });
  it("navigates months and writes only the selected date", () => {
    const onChange = vi.fn();
    render(<DeadlineField calendar label="Final payment" value="2027-01-23" onChange={onChange} />);
    const dialog = open("Final payment");
    fireEvent.click(within(dialog).getByRole("button", { name: "Next month" }));
    fireEvent.click(within(dialog).getByRole("button", { name: "2027-02-15" }));
    expect(onChange).toHaveBeenCalledExactlyOnceWith("2027-02-15");
    expect(screen.queryByRole("dialog")).toBeNull();
  });
});
