// @vitest-environment jsdom
import React from "react";
import { afterEach, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import ClientSessionDetails from "@/app/admin/ClientSessionDetails";
import ClientTimeline from "@/app/admin/ClientTimeline";

afterEach(cleanup);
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
