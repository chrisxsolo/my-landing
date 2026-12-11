// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { ContractView } from "@/app/contract/ContractView";
import { buildContractDocument } from "@/lib/contracts/document";
import { record, SETTINGS, TODAY } from "./fixtures";

afterEach(cleanup);

it("opens the signing form and moves focus to it with one action", () => {
  const scroll = vi.fn();
  HTMLElement.prototype.scrollIntoView = scroll;
  const doc = buildContractDocument(record(), SETTINGS, { name: "Studio", contactEmail: "studio@example.com" }, TODAY);
  render(<ContractView doc={doc} pdfHref="/pdf" photographerNote={null}><label>Your signature<input aria-label="Your signature" /></label></ContractView>);
  fireEvent.click(screen.getByRole("button", { name: "Sign contract" }));
  expect(document.querySelector("details[open]")).toBeTruthy();
  expect(document.activeElement).toBe(screen.getByLabelText("Your signature"));
  expect(scroll).toHaveBeenCalled();
});

it("shows the session facts and shared studio banner without changing agreement text", () => {
  const doc = buildContractDocument(record({ status: "sent", document_text: "Frozen agreement", document_sha256: "a".repeat(64) }), SETTINGS,
    { name: "Studio", contactEmail: "studio@example.com", bannerImageUrl: "https://example.com/banner.jpg" }, TODAY);
  render(<ContractView doc={doc} pdfHref="/pdf" photographerNote={null} journey={<p>Next: review your invoice</p>} />);
  expect(screen.getByRole("region", { name: "Your session" }).textContent).toContain("May 16, 2027");
  expect(screen.getByRole("region", { name: "Your session" }).textContent).toContain("$425.00");
  expect(screen.getByRole("region", { name: "Your session" }).textContent).toContain("40 edited images");
  expect(document.querySelector(".doc-hero img")?.getAttribute("src")).toBe("https://example.com/banner.jpg");
  expect(screen.getByText("Frozen agreement")).toBeTruthy();
  expect(doc.text).toBe("Frozen agreement");
  expect(screen.getByText("Next: review your invoice")).toBeTruthy();
});
