// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { ReminderReview } from "@/app/admin/bulk/ReminderReview";
const mocks = vi.hoisted(() => ({ fetch: vi.fn() }));
const items = [{ id: "one", label: "Invoice #1", to: "one@example.com", subject: "One reminder", message: "Hello One", html: "<p>Hello One</p>", text: "Hello One — session at Pier 7", lastSentAt: null, problems: [], reviewHash: "a".repeat(64) },
  { id: "two", label: "Invoice #2", to: "two@example.com", subject: "Two reminder", message: "Hello Two", html: "<p>Hello Two</p>", text: "Hello Two — session at City Hall", lastSentAt: new Date().toISOString(), problems: [], reviewHash: "b".repeat(64) }];
beforeEach(() => { mocks.fetch.mockReset(); vi.stubGlobal("fetch", mocks.fetch); mocks.fetch.mockResolvedValue({ ok: true, json: async () => ({ previews: items }) }); });
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });
function setup() {
  const selection = { selected: items, busy: false, setBusy: vi.fn(), remove: vi.fn(), has: () => true, toggle: vi.fn(), selectAll: vi.fn(), clear: vi.fn() };
  return render(<ReminderReview type="invoices" selection={selection} eligible={() => true} onChanged={vi.fn()} showToast={vi.fn()} />);
}
it("shows individual recipients and messages together without sending, excluding recent by default", async () => {
  setup(); fireEvent.click(screen.getByText("Review reminders (2)"));
  await screen.findByText("Invoice #1 · To: one@example.com");
  expect(screen.getByText("Hello One — session at Pier 7")).toBeTruthy();
  expect(screen.getByText("Hello One")).toBeTruthy(); expect(screen.getByText("Hello Two")).toBeTruthy();
  expect(screen.getByText("Send 1 reviewed reminders")).toBeTruthy();
  expect(mocks.fetch).toHaveBeenCalledTimes(1);
  expect(JSON.parse(mocks.fetch.mock.calls[0][1].body).action).toBe("preview");
  fireEvent.click(screen.getByLabelText("Include recent reminders deliberately"));
  expect(screen.getByText("Send 2 reviewed reminders")).toBeTruthy();
});
it("sends only reviewed eligible items using the exact hash and never auto-retries", async () => {
  setup(); fireEvent.click(screen.getByText("Review reminders (2)")); await screen.findByText("Send 1 reviewed reminders");
  mocks.fetch.mockResolvedValue({ ok: false, json: async () => ({ error: "Document changed" }) });
  const log = vi.spyOn(console, "error").mockImplementation(() => {});
  fireEvent.click(screen.getByText("Send 1 reviewed reminders"));
  await waitFor(() => expect(screen.getByText("Invoice #1: Document changed")).toBeTruthy());
  expect(mocks.fetch).toHaveBeenCalledTimes(2);
  expect(JSON.parse(mocks.fetch.mock.calls[1][1].body)).toMatchObject({ action: "send", id: "one", reviewHash: items[0].reviewHash, includeRecent: false });
  log.mockRestore();
});
