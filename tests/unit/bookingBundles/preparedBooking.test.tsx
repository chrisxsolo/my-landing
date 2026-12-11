// @vitest-environment jsdom
import React from "react";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";
import { PreparedBooking, type Preparation } from "@/app/admin/booking-bundles/PreparedBooking";

const preparation: Preparation = { id: "synthetic", invoice_id: null, contract_id: null, gallery_id: null,
  client_name: "Synthetic Client", client_email: "synthetic@example.invalid", prep_subject: "Before your session", prep_message: "Bring your cap.",
  questions: [{ id: "q1", label: "Preferred location?", required: true }], answers: { q1: "Synthetic campus" }, submitted_at: "2026-12-10T12:00:00Z", revision: 2 };
afterEach(cleanup);
it("retains answers after linked records are removed without offering broken links", () => {
  render(<PreparedBooking preparation={preparation} />);
  expect(screen.getByText(/Some linked records were removed/)).toBeTruthy();
  expect(screen.getByText("Synthetic campus")).toBeTruthy();
  expect(screen.queryAllByRole("link")).toHaveLength(0);
});
it("keeps remaining document links usable after gallery removal", () => {
  render(<PreparedBooking preparation={{ ...preparation, invoice_id: "invoice", contract_id: "contract" }} />);
  expect(screen.getByRole("link", { name: "Invoice" }).getAttribute("href")).toContain("invoice=invoice");
  expect(screen.getByRole("link", { name: "Contract" })).toBeTruthy();
  expect(screen.getByRole("link", { name: "Download preparation email draft" })).toBeTruthy();
  expect(screen.queryByRole("link", { name: "Gallery" })).toBeNull();
});
