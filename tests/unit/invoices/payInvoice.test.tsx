// @vitest-environment jsdom
// The client's invoice page: what it says for each state of an invoice, and
// the Pay invoice → "I've sent my payment" → Notify studio flow. The one
// request that files a report is replaced by a double; nothing leaves the test.

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import type { InvoiceDocument } from "@/lib/invoices/document";
import type { PublicPaymentReports } from "@/lib/invoices/paymentReports";

const refresh = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh }) }));

const { InvoiceView } = await import("@/app/invoice/InvoiceView");

const TOKEN = "t".repeat(44);
const NONE: PublicPaymentReports = { pending: [], closed: null, canReport: true };
const ZELLE = { method: "zelle" as const, label: "Zelle", recipientName: "Synthetic Studio Owner", handle: "pay@example.com", link: null, qrUrl: null };
const VENMO = { method: "venmo" as const, label: "Venmo", recipientName: "Synthetic Studio Owner", handle: "@synthetic-studio", link: "https://venmo.com/u/synthetic-studio", qrUrl: null };

const doc = (over: Partial<InvoiceDocument> = {}): InvoiceDocument => ({
  number: 2001, status: "unpaid", statusLabel: "Unpaid", preview: false, practice: false,
  business: { name: "SoloXSnaps", contactEmail: "studio@example.com", contactPhone: "", bannerImageUrl: "" },
  client: { name: "Ana Synthetic", firstName: "Ana" }, issueDate: "2027-03-10", dueDate: "2027-06-12",
  session: { service: "Engagement photography", date: "2027-06-12", time: "", location: "Pier 7" },
  lines: [{ name: "Engagement Session", description: "", quantity: 1, unitCents: 50000, amountCents: 50000, discount: false }],
  subtotalCents: 50000, discountCents: 0, taxCents: 0, totalCents: 50000, paidCents: 0, outstandingCents: 50000, payments: [],
  settlement: "payment_due", next: { label: "Initial retainer", amountCents: 25000, dueDate: "2027-03-12" }, notes: "",
  instructions: { methods: [ZELLE, VENMO], note: "Payments are verified by hand.", reference: "Include invoice #2001 in your payment note." },
  ...over,
});

interface ViewOptions { reports?: PublicPaymentReports; payMode?: "live" | "draft_preview" | "photographer_preview" | "reports_off" | "practice" }
const view = (document: InvoiceDocument, { reports = NONE, payMode = "live" }: ViewOptions = {}) =>
  render(<InvoiceView doc={document} pdfHref="/pdf" previewNote={null} token={TOKEN} reports={reports} payMode={payMode} />);

type Answer = { status: number; body: unknown } | "network";
let answers: Answer[] = [];
const requests: { url: string; method: string; body: Record<string, unknown> }[] = [];
const created = (reports: PublicPaymentReports = { pending: [{ method: "zelle", amountCents: 25000, reportedAt: "2027-03-10T20:00:00Z" }], closed: null, canReport: true }): Answer =>
  ({ status: 201, body: { outcome: "created", reports } });

beforeEach(() => {
  answers = [];
  requests.length = 0;
  refresh.mockClear();
  vi.stubGlobal("fetch", vi.fn(async (url: string, init: RequestInit) => {
    requests.push({ url, method: String(init.method), body: JSON.parse(String(init.body)) });
    const answer = answers.shift() ?? created();
    if (answer === "network") throw new TypeError("Failed to fetch");
    return new Response(JSON.stringify(answer.body), { status: answer.status });
  }));
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

const openPanel = () => fireEvent.click(screen.getByRole("button", { name: "Pay invoice · $250.00" }));
const startReport = () => { openPanel(); fireEvent.click(screen.getByRole("button", { name: "I’ve sent my payment" })); };
const notify = () => fireEvent.click(screen.getByRole("button", { name: "Notify studio" }));

describe("what the page says for each state of an invoice", () => {
  it("shows a draft with no schedule its real balance and why it cannot be paid yet, never 'Paid in full'", () => {
    view(doc({ preview: true, settlement: "schedule_missing", next: null }), { payMode: "draft_preview" });
    expect(screen.getAllByText("$500.00").length).toBeGreaterThan(0);
    expect(screen.getByText(/payment schedule not set/i)).toBeTruthy();
    expect(screen.getByText(/This draft has no payment schedule yet/)).toBeTruthy();
    expect((screen.getByRole("button", { name: "Pay invoice (preview only)" }) as HTMLButtonElement).disabled).toBe(true);
    expect(screen.queryByText(/paid in full/i)).toBeNull();
    expect(screen.queryByText(/received\./i)).toBeNull();
  });

  it("tells a client the truth about an issued invoice whose schedule is broken, and asks them to contact the studio", () => {
    view(doc({ settlement: "schedule_missing", next: null, paidCents: 10000, outstandingCents: 40000, status: "partially_paid", statusLabel: "Partially paid" }));
    expect(screen.getAllByText("$400.00").length).toBeGreaterThan(0);
    expect(screen.getByText(/Please contact SoloXSnaps before you send a payment/)).toBeTruthy();
    expect(screen.queryByRole("button", { name: /pay invoice/i })).toBeNull();
    expect(screen.queryByText(/paid in full/i)).toBeNull();
  });

  it("says 'Paid in full' only when the invoice is settled, with nothing to press", () => {
    view(doc({ settlement: "settled", next: null, status: "paid", statusLabel: "Paid", paidCents: 50000, outstandingCents: 0 }));
    expect(screen.getByText("Paid in full")).toBeTruthy();
    expect(screen.queryByRole("button", { name: /pay invoice|sent my payment/i })).toBeNull();
  });

  it("uses 'No payment due' for a zero total and 'cancelled' for a void invoice", () => {
    view(doc({ settlement: "nothing_due", next: null, totalCents: 0, subtotalCents: 0, outstandingCents: 0, statusLabel: "No payment due" }));
    expect(screen.getAllByText("No payment due").length).toBeGreaterThan(0);
    expect(screen.queryByText(/paid in full/i)).toBeNull();
    cleanup();
    view(doc({ settlement: "void", next: null, status: "void", statusLabel: "Void" }));
    expect(screen.getByText(/This invoice was cancelled/)).toBeTruthy();
    expect(screen.queryByText("Balance")).toBeNull();
    expect(screen.queryByRole("button", { name: /pay invoice/i })).toBeNull();
  });

  it("puts the amount on the Pay invoice button, and the remainder there after the first half is paid", () => {
    view(doc());
    expect(screen.getByRole("button", { name: "Pay invoice · $250.00" }).getAttribute("aria-expanded")).toBe("false");
    cleanup();
    view(doc({ status: "partially_paid", statusLabel: "Partially paid", paidCents: 25000, outstandingCents: 25000, next: { label: "Remaining balance", amountCents: 25000, dueDate: "2027-06-12" } }));
    expect(screen.getByText(/Due now · Remaining balance/)).toBeTruthy();
    expect(screen.getByRole("button", { name: "Pay invoice · $250.00" })).toBeTruthy();
  });

  it("offers contact instead of a button when no payment method is set up", () => {
    view(doc({ instructions: { methods: [], note: "", reference: "" } }));
    expect(screen.queryByRole("button", { name: /pay invoice/i })).toBeNull();
    expect(screen.getByText(/contact the studio if you need them now/)).toBeTruthy();
  });
});

describe("paying", () => {
  it("opens the studio's details and lets the client choose a method with real radio buttons", () => {
    view(doc());
    openPanel();
    expect(screen.getByRole("button", { name: "Pay invoice · $250.00" }).getAttribute("aria-expanded")).toBe("true");
    expect(document.activeElement?.textContent).toBe("How to pay");
    expect(screen.queryByRole("tablist")).toBeNull();
    const group = screen.getByRole("group", { name: "Payment method" });
    const [zelle, venmo] = within(group).getAllByRole("radio") as HTMLInputElement[];
    expect([zelle.checked, venmo.checked]).toEqual([true, false]);
    expect(screen.getByText("pay@example.com")).toBeTruthy();
    expect(screen.getByText(/Zelle has no payment link/)).toBeTruthy();
    fireEvent.click(venmo);
    expect(venmo.checked).toBe(true);
    expect(screen.getByText("@synthetic-studio")).toBeTruthy();
    expect(screen.getByRole("link", { name: /Open Venmo/ }).getAttribute("href")).toBe("https://venmo.com/u/synthetic-studio");
    expect(screen.getByText("Invoice #2001")).toBeTruthy();
  });

  it("reports nothing when the client opens the panel, picks a method, copies a detail or opens Venmo", async () => {
    const writeText = vi.fn(async () => undefined);
    Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText } });
    view(doc());
    openPanel();
    fireEvent.click(within(screen.getByRole("group", { name: "Payment method" })).getAllByRole("radio")[1]);
    fireEvent.click(screen.getByRole("button", { name: "Copy amount" }));
    await waitFor(() => expect(screen.getByText("Amount copied.")).toBeTruthy());
    expect(writeText).toHaveBeenCalledWith("250.00");
    fireEvent.click(screen.getByRole("link", { name: /Open Venmo/ }));
    expect(fetch).not.toHaveBeenCalled();
  });

  it("says so when copying fails, and leaves the text there to select", async () => {
    Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText: async () => { throw new Error("denied"); } } });
    view(doc());
    openPanel();
    fireEvent.click(screen.getByRole("button", { name: "Copy Zelle email or phone" }));
    await waitFor(() => expect(screen.getByText(/Could not copy on this device/)).toBeTruthy());
    expect(screen.getByText("pay@example.com")).toBeTruthy();
  });

  it.each(["draft_preview", "photographer_preview"] as const)("keeps every action off in a %s", (payMode) => {
    view(doc({ preview: payMode === "draft_preview" }), { payMode });
    openPanel();
    fireEvent.click(within(screen.getByRole("group", { name: "Payment method" })).getAllByRole("radio")[1]);
    expect(screen.queryByRole("link", { name: /Open Venmo/ })).toBeNull();
    expect(screen.getByText("Open Venmo (off in preview)")).toBeTruthy();
    const start = screen.getByRole("button", { name: "I’ve sent my payment" });
    expect(start.getAttribute("aria-disabled")).toBe("true");
    expect(document.getElementById(start.getAttribute("aria-describedby") ?? "")?.textContent).toBeTruthy();
    fireEvent.click(start);
    expect(screen.queryByRole("button", { name: "Notify studio" })).toBeNull();
    expect(fetch).not.toHaveBeenCalled();
  });

  it("shows instructions without the report step when reports are switched off", () => {
    view(doc(), { payMode: "reports_off" });
    openPanel();
    expect(screen.getByText("pay@example.com")).toBeTruthy();
    expect(screen.queryByRole("button", { name: /sent my payment/ })).toBeNull();
  });
});

describe("reporting a payment", () => {
  it("asks for a review first, then files one report and says it is awaiting verification", async () => {
    view(doc());
    startReport();
    expect(fetch).not.toHaveBeenCalled();
    expect((screen.getByLabelText("Amount you sent") as HTMLInputElement).value).toBe("250.00");
    expect(screen.getByText("Only submit after you have sent the payment. This notifies the studio; your invoice updates after the payment is verified.")).toBeTruthy();
    fireEvent.change(screen.getByLabelText("Name on the payment (optional)"), { target: { value: " Ana S " } });
    notify();
    await waitFor(() => expect(screen.getAllByText("Payment reported — awaiting verification.").length).toBe(1));
    expect(screen.getByText("Your report has been saved. The studio will verify the payment and update your invoice.")).toBeTruthy();
    expect(requests).toHaveLength(1);
    expect(requests[0]).toMatchObject({ url: `/api/invoice/${TOKEN}/payment-reports`, method: "POST", body: { method: "zelle", amount: "250.00", payer_name: "Ana S", reference: "", separate_transfer: false } });
    expect(requests[0].body.idempotency_key).toMatch(/^[0-9a-f-]{36}$/);
    // What was reported, apart from the balance, which has not moved.
    expect(screen.getByText("$250.00 by Zelle")).toBeTruthy();
    expect(screen.getByText("Balance, not yet verified").nextElementSibling?.textContent).toBe("$500.00");
    expect(screen.queryByText(/paid in full/i)).toBeNull();
    expect(screen.queryByText(/email(ed)? (was )?(sent|delivered)/i)).toBeNull();
    await waitFor(() => expect(document.activeElement?.getAttribute("role")).toBe("status"));
    expect(refresh).toHaveBeenCalled();
  });

  it("sends once however fast the button is pressed", async () => {
    view(doc());
    startReport();
    const button = screen.getByRole("button", { name: "Notify studio" });
    fireEvent.click(button);
    fireEvent.click(button);
    fireEvent.submit(button.closest("form") as HTMLFormElement);
    await waitFor(() => expect(screen.getByText("Payment reported — awaiting verification.")).toBeTruthy());
    expect(requests).toHaveLength(1);
  });

  it("keeps the same key when the outcome is unknown, and a new key only for a later, separate payment", async () => {
    answers = ["network", { status: 500, body: { error: "x" } }, created()];
    view(doc());
    startReport();
    notify();
    await waitFor(() => expect(screen.getByRole("alert").textContent).toContain("sending it twice will not report it twice"));
    await waitFor(() => expect(document.activeElement).toBe(screen.getByRole("alert")));
    notify();
    await waitFor(() => expect(requests).toHaveLength(2));
    await waitFor(() => expect(screen.getByRole("button", { name: "Notify studio" })).toBeTruthy());
    notify();
    await waitFor(() => expect(screen.getByText("Payment reported — awaiting verification.")).toBeTruthy());
    const keys = requests.map((request) => request.body.idempotency_key);
    expect(new Set(keys).size).toBe(1);

    fireEvent.click(screen.getByRole("button", { name: "Report a separate payment" }));
    notify();
    await waitFor(() => expect(requests).toHaveLength(4));
    expect(requests[3].body.idempotency_key).not.toBe(keys[0]);
    expect(requests[3].body.separate_transfer).toBe(true);
  });

  it("never reuses an unanswered attempt's key for a separate payment", async () => {
    // The first answer is lost although the server saved the report; the client cancels, comes back and reports a second transfer.
    const pending = { pending: [{ method: "zelle" as const, amountCents: 25000, reportedAt: "2027-03-10T20:00:00Z" }], closed: null, canReport: true };
    answers = ["network", "network"];
    const { rerender } = view(doc());
    startReport();
    notify();
    await waitFor(() => expect(screen.getByRole("alert")).toBeTruthy());
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    // Trying the same payment again keeps its key, so it cannot be reported twice.
    fireEvent.click(screen.getByRole("button", { name: "I’ve sent my payment" }));
    notify();
    await waitFor(() => expect(requests).toHaveLength(2));
    await waitFor(() => expect(screen.getByRole("alert")).toBeTruthy());
    expect(requests[1].body.idempotency_key).toBe(requests[0].body.idempotency_key);
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));

    rerender(<InvoiceView doc={doc()} pdfHref="/api/invoice/x/pdf" previewNote={null} token={TOKEN} reports={pending} payMode="live" />);
    fireEvent.click(screen.getByRole("button", { name: "Report a separate payment" }));
    notify();
    await waitFor(() => expect(requests).toHaveLength(3));
    expect(requests[2].body.idempotency_key).not.toBe(requests[0].body.idempotency_key);
    expect(requests[2].body.separate_transfer).toBe(true);
  });

  it("says plainly that nothing was sent when the server refuses for too many attempts", async () => {
    answers = [{ status: 429, body: { error: "Too many reports for this invoice today. Contact the studio." } }];
    view(doc());
    startReport();
    notify();
    await waitFor(() => expect(screen.getByRole("alert").textContent).toContain("Too many reports"));
    expect(screen.getByRole("alert").textContent).toContain("Your report was not sent");
    expect(screen.getByRole("alert").textContent).not.toContain("Not confirmed yet");
  });

  it("checks the amount before anything is sent", async () => {
    view(doc());
    startReport();
    for (const [typed, message] of [["", /Enter the amount you sent in dollars and cents/], ["0", /Enter the amount you sent\./], ["500.01", /more than the \$500\.00 balance/], ["12.345", /dollars and cents/]] as const) {
      fireEvent.change(screen.getByLabelText("Amount you sent"), { target: { value: typed } });
      notify();
      await waitFor(() => expect(screen.getByText(message)).toBeTruthy());
      expect(screen.getByLabelText("Amount you sent").getAttribute("aria-invalid")).toBe("true");
      await waitFor(() => expect(document.activeElement).toBe(screen.getByLabelText("Amount you sent")));
    }
    expect(fetch).not.toHaveBeenCalled();
    fireEvent.change(screen.getByLabelText("Amount you sent"), { target: { value: "100" } });
    notify();
    await waitFor(() => expect(requests).toHaveLength(1));
    expect(requests[0].body.amount).toBe("100");
  });

  it("shows the server's refusal and lets the client leave without being stuck", async () => {
    answers = [{ status: 409, body: { code: "payment_report_nothing_owed", error: "Nothing is owed on this invoice." } }];
    view(doc());
    startReport();
    notify();
    await waitFor(() => expect(screen.getByRole("alert").textContent).toContain("Nothing is owed on this invoice."));
    await waitFor(() => expect(document.activeElement).toBe(screen.getByRole("alert")));
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    await waitFor(() => expect(document.activeElement).toBe(screen.getByRole("button", { name: "I’ve sent my payment" })));
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("takes the keyboard into the form when it opens, and keeps the send button focusable while it sends", async () => {
    view(doc());
    startReport();
    await waitFor(() => expect(document.activeElement).toBe(screen.getByLabelText("Amount you sent")));
    const send = screen.getByRole("button", { name: "Notify studio" }) as HTMLButtonElement;
    notify();
    expect(send.disabled).toBe(false);
    await waitFor(() => expect(screen.getByText("Payment reported — awaiting verification.")).toBeTruthy());
    await waitFor(() => expect(document.activeElement?.getAttribute("role")).toBe("status"));
  });

  it("names the method instead of asking when the studio takes only one", () => {
    view(doc({ instructions: { methods: [ZELLE], note: "", reference: "" } }));
    startReport();
    expect(screen.queryByRole("group", { name: "How you paid" })).toBeNull();
    expect(screen.getByText("Paid by", { exact: false }).textContent).toBe("Paid by Zelle");
  });

  it("holds an accidental repeat until the client says it is a separate transfer", async () => {
    const pending = { pending: [{ method: "zelle" as const, amountCents: 25000, reportedAt: "2027-03-10T20:00:00Z" }], closed: null, canReport: true };
    answers = [{ status: 200, body: { outcome: "duplicate_pending", reports: pending } }, created({ ...pending, pending: [...pending.pending, ...pending.pending] })];
    view(doc());
    startReport();
    notify();
    await waitFor(() => expect(screen.getByText("You already reported this payment.")).toBeTruthy());
    expect(screen.queryByText("Payment reported — awaiting verification.")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "This is a separate payment: notify studio" }));
    await waitFor(() => expect(screen.getByText("Payment reported — awaiting verification.")).toBeTruthy());
    expect(requests.map((request) => request.body.separate_transfer)).toEqual([false, true]);
    expect(requests[1].body.idempotency_key).toBe(requests[0].body.idempotency_key);
  });
});

describe("after a reload", () => {
  const waiting: PublicPaymentReports = { pending: [{ method: "venmo", amountCents: 25000, reportedAt: "2027-03-10T20:00:00Z" }], closed: null, canReport: true };

  it("still shows what was reported, apart from the balance, and only an explicit action reports again", () => {
    view(doc(), { reports: waiting });
    expect(screen.getByText("Payment reported — awaiting verification")).toBeTruthy();
    expect(screen.getByText("$250.00 by Venmo, reported March 10, 2027")).toBeTruthy();
    expect(screen.getByText(/your invoice still shows \$500\.00 owing/)).toBeTruthy();
    openPanel();
    expect(screen.queryByRole("button", { name: "I’ve sent my payment" })).toBeNull();
    expect(screen.getByRole("button", { name: "Report a separate payment" })).toBeTruthy();
    expect(fetch).not.toHaveBeenCalled();
  });

  it("stops offering more once the invoice holds as many open reports as it may, and says when one was closed", () => {
    view(doc(), { reports: { ...waiting, canReport: false } });
    openPanel();
    expect(screen.queryByRole("button", { name: /Report a separate payment|sent my payment/ })).toBeNull();
    expect(screen.getByText(/waiting to be verified. If something looks wrong, contact SoloXSnaps/)).toBeTruthy();
    cleanup();
    view(doc(), { reports: { pending: [], closed: waiting.pending[0], canReport: true } });
    expect(screen.getByText(/closed your report of \$250\.00 by Venmo/)).toBeTruthy();
  });
});

describe("a practice invoice", () => {
  const practice = doc({ practice: true, instructions: { methods: [{ ...VENMO, handle: "@practice-only", recipientName: "Practice only" }], note: "Practice only. Do not send money.", reference: "" } });

  it("says it is practice, shows no payment link and offers no report, even with a link in the data", () => {
    view(practice, { payMode: "practice", reports: { pending: [], closed: null, canReport: false } });
    expect(screen.getByRole("note").textContent).toContain("This is not a real booking and no money is owed.");
    fireEvent.click(screen.getByRole("button", { name: /Pay invoice/ }));
    expect(screen.getByText(/the details below are placeholders\. Do not send money\./)).toBeTruthy();
    expect(screen.getByText(/A practice invoice takes no reports/)).toBeTruthy();
    expect(screen.queryByRole("button", { name: /sent my payment/ })).toBeNull();
    expect(screen.queryByText(/waiting to be verified/)).toBeNull();
    expect(document.querySelector('a[href*="venmo.com"]')).toBeNull();
  });
});
