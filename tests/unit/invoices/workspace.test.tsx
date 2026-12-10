// @vitest-environment jsdom
import { afterEach, expect, it } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { InvoiceWorkspace } from "@/app/admin/invoices/InvoiceWorkspace";
import { Dialog } from "@/app/admin/invoices/ui";
afterEach(cleanup);
it("escapes the admin dark wrapper and restores page scrolling on exit", () => {
  const { unmount } = render(<div className="admx"><InvoiceWorkspace><h1>Invoice editor</h1></InvoiceWorkspace></div>);
  expect(screen.getByRole("heading", { name: "Invoice editor" }).closest(".admx")).toBeNull();
  expect(document.body.style.overflow).toBe("hidden");
  unmount();
  expect(document.body.style.overflow).toBe("");
});
it("carries the white theme into dialogs rendered on the body", () => {
  render(<InvoiceWorkspace><Dialog title="Email invoice" onClose={() => {}}>Review</Dialog></InvoiceWorkspace>);
  expect(screen.getByRole("dialog").closest('[data-invoice-theme="light"]')).not.toBeNull();
});
