// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { DocumentQuickActions } from "@/app/admin/bulk/DocumentQuickActions";
const mocks = vi.hoisted(() => ({ detail: vi.fn() }));
vi.mock("@/app/admin/invoices/invoicesApi", () => ({ invoicesApi: { detail: mocks.detail, pdfUrl: () => "/invoice.pdf" } }));
vi.mock("@/app/admin/contracts/contractsApi", () => ({ contractsApi: { detail: mocks.detail, pdfUrl: () => "/contract.pdf" } }));
afterEach(() => { cleanup(); vi.restoreAllMocks(); });
it.each(["invoices", "contracts"] as const)("refuses a current expired %s link even if its dashboard row looked active", async type => {
  const clipboard = vi.fn(); Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText: clipboard } });
  const document = { status: "sent", link_expires_at: "2020-01-01T00:00:00Z" };
  mocks.detail.mockResolvedValue({ linkPath: "/private-token", ...(type === "invoices" ? { record: { invoice: document } } : { contract: document }) });
  const toast = vi.fn(); vi.spyOn(console, "error").mockImplementation(() => {});
  render(<DocumentQuickActions type={type} id="id" email="client@example.com" canCopy disabled={false} showToast={toast} />);
  fireEvent.click(screen.getByText("Copy client link"));
  await waitFor(() => expect(toast).toHaveBeenCalledWith(expect.stringContaining("expiry"), false));
  expect(clipboard).not.toHaveBeenCalled();
});
