// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { AssistantPanel, ConversationDraft, unreadByInquiry, useInboxAssistant, type AssistantStatus } from "@/app/admin/InboxAssistant";
import { EditorActivity } from "@/app/admin/EditorActivity";

afterEach(() => { cleanup(); vi.useRealTimers(); vi.unstubAllGlobals(); });

const item = {
  id: "job1", threadId: "abc", inquiryId: 501, state: "drafted", reason: null,
  draftUrl: "https://mail.google.com/mail/u/0/#drafts/abc",
  threadUrl: "https://mail.google.com/mail/u/0/#all/abc", canRetry: false, candidates: [],
};
const initial: AssistantStatus = {
  mode: "off", canPreview: true, canLive: false, health: "Paused", pending: 0,
  lastSync: null, watchExpires: null, spend: 4.12, warning: 4, budget: 5, items: [],
};

function Panel() {
  return <AssistantPanel assistant={useInboxAssistant(true)} />;
}

function respond(status: AssistantStatus) {
  const actions: unknown[] = [];
  vi.stubGlobal("fetch", async (_url: string, init?: RequestInit) => {
    if (!init?.body) return Response.json(status);
    actions.push(JSON.parse(String(init.body)));
    return Response.json({ ok: true });
  });
  return actions;
}

it("honors the server lock and only submits a preview after explicit action", async () => {
  const actions = respond(initial);
  render(<Panel />);
  fireEvent.click(await screen.findByText("Inbox assistant"));
  expect(screen.getByRole<HTMLButtonElement>("button", { name: "Live" }).disabled).toBe(true);
  expect(screen.getByText(/\$4.12/)).toBeTruthy();
  expect(actions).toEqual([]);
  fireEvent.click(screen.getByRole("button", { name: "Preview" }));
  await waitFor(() => expect(actions).toEqual([{ mode: "preview" }]));
});

it("requires confirmation before live processing and makes Off immediately available", async () => {
  const actions = respond({ ...initial, mode: "preview", canLive: true });
  render(<Panel />);
  fireEvent.click(await screen.findByText("Inbox assistant"));
  fireEvent.click(screen.getByRole("button", { name: "Live" }));
  expect(actions).toEqual([]);
  fireEvent.click(screen.getByRole("button", { name: "Enable live" }));
  await waitFor(() => expect(actions).toEqual([{ mode: "live" }]));
  await waitFor(() => expect(screen.getByRole<HTMLButtonElement>("button", { name: "Off" }).disabled).toBe(false));
  fireEvent.click(screen.getByRole("button", { name: "Off" }));
  await waitFor(() => expect(actions.at(-1)).toEqual({ mode: "off" }));
});

it("does not guess a booking or retry while the admin chooses a session", async () => {
  const actions = respond({
    ...initial, mode: "live", items: [{
      ...item, state: "review", draftUrl: null, inquiryId: null, reason: "Multiple sessions",
      candidates: [{ id: 20, name: "Summer" }, { id: 21, name: "Fall" }],
    }],
  });
  render(<Panel />);
  fireEvent.click(await screen.findByText("Inbox assistant"));
  screen.getByText("Multiple sessions");
  const link = screen.getByRole<HTMLButtonElement>("button", { name: "Link session" });
  expect(link.disabled).toBe(true);
  fireEvent.change(screen.getByRole("combobox"), { target: { value: "21" } });
  expect(actions).toEqual([]);
  fireEvent.click(link);
  await waitFor(() => expect(actions).toEqual([{ id: "job1", inquiryId: 21 }]));
});

it("keeps the manual draft intact and only links the selected inquiry's Gmail draft", async () => {
  const actions = respond({
    ...initial, items: [
      item, { ...item, id: "job2", inquiryId: 502, draftUrl: "https://mail.google.com/mail/u/0/#drafts/def" },
      { ...item, id: "job3", draftUrl: "https://mail.google.com.evil.invalid/mail/" },
    ],
  });
  localStorage.setItem("draft_501", "Still typing");
  render(<ConversationDraft inquiryId={501} />);
  const link = await screen.findByRole("link", { name: /Review draft in Gmail/ });
  expect(link.getAttribute("href")).toBe(item.draftUrl);
  expect(screen.getAllByRole("link")).toHaveLength(1);
  expect(localStorage.getItem("draft_501")).toBe("Still typing");
  expect(actions).toEqual([]);
});

it("holds a manual draft with identifiers only, renews while editing and releases on clear", async () => {
  vi.useFakeTimers();
  const actions = respond(initial);
  const { rerender } = render(<EditorActivity mode="off" inquiries={{ 501: "Local text" }} />);
  expect(actions).toEqual([]);
  rerender(<EditorActivity mode="live" inquiries={{ 501: "Local text" }} />);
  await vi.advanceTimersByTimeAsync(5);
  const expected = { editorId: expect.any(String), editing: true, inquiryId: 501 };
  expect(actions).toEqual([expected]);
  rerender(<EditorActivity mode="live" inquiries={{ 501: "Typing" }} />);
  await vi.advanceTimersByTimeAsync(120000);
  expect(actions).toEqual([expected, actions[0]]);
  rerender(<EditorActivity mode="live" inquiries={{ 501: "" }} />);
  await vi.advanceTimersByTimeAsync(1);
  expect(actions[2]).toEqual({ ...expected, editing: false });
});

it("protects a thread without transmitting the sender, contents or a guessed client ID", async () => {
  const actions = respond(initial);
  render(<EditorActivity mode="preview" threads={{ abc: "Not for upload" }} />);
  await waitFor(() => expect(actions).toEqual([{ editorId: expect.any(String), editing: true, threadId: "abc" }]));
});

it("requires an explicit retry and reports a rejection", async () => {
  const status = { ...initial, mode: "live", items: [{ ...item, state: "review", draftUrl: null, canRetry: true }] };
  const actions: unknown[] = [];
  vi.stubGlobal("fetch", async (_url: string, init?: RequestInit) => {
    if (!init?.body) return Response.json(status);
    actions.push(JSON.parse(String(init.body)));
    return Response.json({ error: "Retry already in progress." }, { status: 409 });
  });
  render(<Panel />);
  fireEvent.click(await screen.findByText("Inbox assistant"));
  expect(actions).toEqual([]);
  fireEvent.click(screen.getByRole("button", { name: "Retry" }));
  await screen.findByText("Retry already in progress.");
  expect(actions).toEqual([{ id: "job1", retry: true }]);
});

it("only highlights one inquiry with the correct sender and a unique thread link", () => {
  const first = { id: 501, email: "customer@example.test", gmail_thread_ids: ["abc"] };
  const other = { ...first, id: 502, gmail_thread_ids: ["def"] };
  const thread = {
    threadId: "abc", messageId: "m1", fromEmail: first.email, fromName: "Synthetic", subject: "Parking",
    snippet: "", timestamp: 400, messageCount: 1, isUnread: true,
  };
  expect([...unreadByInquiry([first, other], [thread]).keys()]).toEqual([501]);
  expect(unreadByInquiry([first, { ...other, gmail_thread_ids: ["abc"] }], [thread]).size).toBe(0);
  expect(unreadByInquiry([first], [{ ...thread, fromEmail: "other@example.test" }]).size).toBe(0);
  expect(unreadByInquiry([other], [thread]).size).toBe(0);
});
