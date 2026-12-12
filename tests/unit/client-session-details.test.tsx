// @vitest-environment jsdom
import React from "react";
import { afterEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import ClientSessionDetails from "@/app/admin/ClientSessionDetails";
import ClientTimeline, { documentSent } from "@/app/admin/ClientTimeline";
import ProgressPanel from "@/app/admin/conversation/[id]/ProgressPanel";
import type { AdminInquiry } from "@/lib/adminInquiries";

afterEach(() => { cleanup(); vi.unstubAllGlobals(); });
vi.mock("@/lib/supabase", () => ({ supabase: { auth: { getSession: async () => ({ data: {} }) } } }));
vi.mock("@/lib/adminInquiries", () => ({ updateAdminInquiry: async () => {} }));

it("checks delivery before displaying a sent contract in the conversation progress panel", async () => {
  vi.stubGlobal("fetch", async () => Response.json({ sessions: [] }));
  const issuedAt = "2027-05-20T20:00:00Z";
  const inquiry = { id: 8, email: "alex@example.org", created_at: issuedAt,
    contract_sent_at: issuedAt, invoice_sent_at: null } as AdminInquiry;
  const resources = { invoices: [], galleries: [],
    contracts: [{ id: "doc", issuedAt, label: "Contract", status: "delivery unverified", href: "#", practice: false }] };
  render(<ProgressPanel inquiry={inquiry} resources={resources} showToast={vi.fn()} onInquiryUpdate={vi.fn()} />);
  await screen.findByLabelText("Contract sent: Mark as done");
});

it("does not allow unverified sent dates to be overwritten during loading", () => {
  render(<ClientTimeline inq={{ id: 7, created_at: "2027-05-20T20:00:00Z", reply_sent_at: null,
    invoice_sent_at: null, contract_sent_at: null, deposit_paid_at: null, booking_confirmed: null,
    session_date: null, gallery_delivered_at: null }} onUpdate={vi.fn()} documentsPending />);
  expect(screen.getByRole("button", { name: /Invoice sent/ }).hasAttribute("disabled")).toBe(true);
});

it("recording a deposit does not silently mark unrelated messages as sent", async () => {
  const onUpdate = vi.fn();
  render(<ClientTimeline inq={{ id: 42, created_at: "2027-05-20T20:00:00Z", reply_sent_at: null,
    invoice_sent_at: null, contract_sent_at: null, deposit_paid_at: null, booking_confirmed: null,
    session_date: null, gallery_delivered_at: null }} onUpdate={onUpdate} />);
  fireEvent.click(screen.getByLabelText("Deposit paid: Mark as done"));
  await waitFor(() => expect(onUpdate).toHaveBeenCalled());
  expect(onUpdate.mock.calls[0][0]).toEqual({ deposit_paid_at: expect.any(String) });
});

it("keeps manual sends but suppresses dates stamped before delivery", () => {
  const issuedAt = "2027-06-01T20:00:00Z";
  const sentAt = "2027-06-02T20:00:00Z";
  const existing = "2027-05-20T20:00:00Z";
  expect(documentSent(issuedAt, [{ issuedAt }])).toBeNull();
  expect(documentSent(issuedAt, [{ issuedAt, sentAt }])).toBe(sentAt);
  expect(documentSent(existing, [{ issuedAt }])).toBe(existing);
  render(<ClientTimeline inq={{ id: 42, created_at: existing, reply_sent_at: null, invoice_sent_at: issuedAt,
    contract_sent_at: issuedAt, deposit_paid_at: null, booking_confirmed: null, session_date: null, gallery_delivered_at: null }}
    onUpdate={vi.fn()} invoiceSent={sentAt} contractSent={null} />);
  screen.getByLabelText("Invoice sent: Jun 2, 2027");
  screen.getByLabelText("Contract sent: Mark as done");
});
const inquiry = { session_date: "2026-04-20", session_type: "Portrait", preferred_time: "4:00–4:30 PM", location: "Park" };
const portal = { sessionDate: "2026-04-21T01:00:00Z", sessionType: "Portrait", location: "Gardens", meetingPoint: "Gate" };

it("preserves ranges, uses Pacific time and avoids mismatched portal sessions", () => {
  const { rerender } = render(<ClientSessionDetails inquiry={inquiry} portal={null} repeatClient={false} />);
  screen.getByText("Mon, Apr 20, 2026");
  screen.getByText("4:00–4:30 PM");
  rerender(<ClientSessionDetails inquiry={{ ...inquiry, preferred_time: null }} portal={portal} repeatClient />);
  screen.getByText("6:00 PM");
  screen.getByText("Gardens · Gate");
  rerender(<ClientSessionDetails inquiry={{ ...inquiry, session_date: null }} portal={portal} repeatClient />);
  screen.getByText("To confirm");
  screen.getByText("Park");
});

it("uses signed terms and flags a conflicting saved day without mixing schedules", () => {
  const signed = { date: inquiry.session_date, time: "3–4 PM", location: "Beach" };
  const props = { inquiry, portal: null, repeatClient: false };
  const { rerender } = render(<ClientSessionDetails {...props} signed={signed} />);
  screen.getByText("Beach");
  screen.getByText("3–4 PM");
  rerender(<ClientSessionDetails {...props} signed={{ ...signed, date: "2026-04-21" }} />);
  screen.getByText("Signed contract date differs");
  screen.getByText("Park");
});

it("counts only evidenced sends on a paid inquiry, with Pacific dates", () => {
  const sent = "2026-04-04T01:00:00Z";
  const props = { inq: { id: 42, created_at: sent, reply_sent_at: sent, invoice_sent_at: null,
    contract_sent_at: null, deposit_paid_at: sent, booking_confirmed: true,
    session_date: null, gallery_delivered_at: null }, onUpdate: vi.fn() };
  const { rerender } = render(<ClientTimeline {...props} />);
  screen.getByText("43%");
  rerender(<ClientTimeline {...props} invoiceSent={sent} />);
  screen.getByLabelText("Invoice sent: Apr 3, 2026");
  screen.getByLabelText("Contract sent: Mark as done");
  rerender(<ClientTimeline {...props} contractSent={sent} />);
  screen.getByLabelText("Contract sent: Apr 3, 2026");
  screen.getByLabelText("Invoice sent: Mark as done");
  rerender(<ClientTimeline {...props} invoiceSent={sent} contractSent={sent} />);
  screen.getByText("71%");
});
