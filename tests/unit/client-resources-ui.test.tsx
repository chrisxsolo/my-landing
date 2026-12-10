// @vitest-environment jsdom
import React from "react";
import { afterEach, expect, it, vi } from "vitest";
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import ClientResources from "@/app/admin/ClientResources";
const fetchMock = vi.fn();
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  fetchMock.mockReset();
});
const documents = {
  invoices: [
    {
      id: "invoice",
      label: "Invoice #12",
      status: "paid",
      href: "/admin?tab=invoices&invoice=invoice",
      practice: false,
    },
  ],
  contracts: [
    {
      id: "contract",
      label: "Contract #7",
      status: "signed",
      href: "/admin?tab=contracts&contract=contract",
      practice: false,
    },
  ],
  galleries: [
    {
      id: "gallery",
      label: "Chris Graduation",
      status: "published",
      href: "/admin/galleries/gallery",
      practice: false,
    },
  ],
};
it("shows the client's documents and their direct links", async () => {
  vi.stubGlobal(
    "fetch",
    fetchMock.mockResolvedValue({ ok: true, json: async () => documents }),
  );
  render(<ClientResources inquiryId={42} showToast={vi.fn()} />);
  expect(
    (
      await screen.findByRole("link", { name: /Invoice #12.*paid/ })
    ).getAttribute("href"),
  ).toBe(documents.invoices[0].href);
  expect(
    screen
      .getByRole("link", { name: /Contract #7.*signed/ })
      .getAttribute("href"),
  ).toBe(documents.contracts[0].href);
  expect(
    screen.getByRole("link", { name: /Chris Graduation/ }).getAttribute("href"),
  ).toBe("/admin/galleries/gallery");
  expect(
    screen
      .getByRole("link", { name: "Open client galleries →" })
      .getAttribute("href"),
  ).toBe("/admin/galleries?inquiry=42");
});
it("ignores a stale request when the selected client changes", async () => {
  let resolveFirst!: (value: unknown) => void;
  vi.stubGlobal(
    "fetch",
    fetchMock
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            resolveFirst = resolve;
          }),
      )
      .mockResolvedValue({
        ok: true,
        json: async () => ({ invoices: [], contracts: [], galleries: [] }),
      }),
  );
  const view = render(<ClientResources inquiryId={1} showToast={vi.fn()} />);
  view.rerender(<ClientResources inquiryId={2} showToast={vi.fn()} />);
  await screen.findByText("No invoices linked yet.");
  resolveFirst({ ok: true, json: async () => documents });
  await waitFor(() => expect(screen.queryByText("Invoice #12")).toBeNull());
});
it("offers retry and a toast on failure, then refreshes after recovery", async () => {
  const toast = vi.fn();
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.stubGlobal(
    "fetch",
    fetchMock
      .mockResolvedValueOnce({
        ok: false,
        json: async () => ({ error: "Please retry." }),
      })
      .mockResolvedValue({ ok: true, json: async () => documents }),
  );
  render(<ClientResources inquiryId={42} showToast={toast} />);
  await screen.findByRole("alert");
  expect(toast).toHaveBeenCalledWith("Please retry.", false);
  fireEvent.click(screen.getByRole("button", { name: "Retry" }));
  await screen.findByRole("link", { name: /Invoice #12/ });
  fireEvent.focus(window);
  await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(3));
});
