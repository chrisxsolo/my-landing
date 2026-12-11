// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { SessionReminderDialog } from "@/app/admin/session-reminders/SessionReminderDialog";
import { SessionReminderActions } from "@/app/admin/session-reminders/SessionReminderActions";
const mocks = vi.hoisted(() => ({ fetch: vi.fn(), list: vi.fn() }));
vi.mock("@/app/admin/invoices/invoicesApi", () => ({ invoicesApi: { list: mocks.list }, errorMessage: (e: Error) => e.message }));
const session = { id: 12, name: "Test Client", email: "test@example.com", session_date: "2026-12-12", booking_confirmed: true, status: "responded" };
beforeEach(() => {
  vi.stubGlobal("fetch", mocks.fetch); localStorage.clear();
  mocks.fetch.mockReset(); mocks.list.mockReset(); mocks.list.mockResolvedValue({ invoices: [] });
  mocks.fetch.mockResolvedValue({ ok: true, json: async () => ({ reminders: [{ id: "day-before", label: "Day before", subject: "Tomorrow", body: "Checking in ahead of tomorrow." }], client_name: session.name, client_email: session.email }) });
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });
it("opens the requested draft, preserves edited content, and only sends on click", async () => {
  render(<SessionReminderDialog session={session} initialType="day-before" onClose={vi.fn()} showToast={vi.fn()} />);
  await screen.findByDisplayValue("Tomorrow");
  expect(JSON.parse(mocks.fetch.mock.calls[0][1].body)).toEqual({ inquiry_id: 12, reminder_id: "day-before" });
  expect(mocks.fetch).toHaveBeenCalledTimes(1);
  fireEvent.change(screen.getByLabelText("Message"), { target: { value: "My edited reminder <script>bad</script>" } });
  fireEvent.click(screen.getByRole("button", { name: "Send via Gmail" }));
  await waitFor(() => expect(mocks.fetch).toHaveBeenCalledTimes(2));
  const sent = JSON.parse(mocks.fetch.mock.calls[1][1].body);
  expect(sent.body).toBe("My edited reminder <script>bad</script>");
  expect(sent.html).not.toContain("<script>");
  expect(sent.to).toBe(session.email);
});
it("shows due session actions immediately, including yesterday, without generating emails", () => {
  const open = vi.fn();
  render(<SessionReminderActions sessions={[session, { ...session, id: 13, name: "Yesterday", session_date: "2026-12-10" }, { ...session, id: 14, name: "Unconfirmed", booking_confirmed: false }]} now={new Date("2026-12-12T01:00:00Z")} onOpen={open} showToast={vi.fn()} />);
  fireEvent.click(screen.getByRole("button", { name: "Day before · Test Client" }));
  expect(open).toHaveBeenCalledWith(12, "day-before");
  expect(screen.getByRole("button", { name: "Day after · Yesterday" })).toBeTruthy();
  expect(screen.queryByText("Unconfirmed")).toBeNull();
  expect(mocks.fetch).not.toHaveBeenCalled();
});
it("restores an old saved check-in with corrected daytime wording", async () => {
  localStorage.setItem("reminders_12", JSON.stringify({ "day-before": { subject: "My subject", body: "Just wanted to reach out the night before your session tomorrow." } }));
  render(<SessionReminderDialog session={session} initialType="day-before" onClose={vi.fn()} showToast={vi.fn()} />);
  await screen.findByDisplayValue("My subject");
  expect(screen.getByLabelText("Message").textContent).toBe("Just wanted to reach out ahead of your session tomorrow.");
});
it("shows send errors inside the quick dialog and does not claim success", async () => {
  const log = vi.spyOn(console, "error").mockImplementation(() => {});
  render(<SessionReminderDialog session={session} initialType="day-before" onClose={vi.fn()} showToast={vi.fn()} />);
  await screen.findByDisplayValue("Tomorrow");
  mocks.fetch.mockResolvedValueOnce({ ok: false, json: async () => ({ error: "Gmail is disconnected" }) });
  fireEvent.click(screen.getByRole("button", { name: "Send via Gmail" }));
  await screen.findByText("Gmail is disconnected");
  expect(screen.queryByText("Sent via Gmail.")).toBeNull();
  log.mockRestore();
});
