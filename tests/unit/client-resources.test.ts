import { beforeEach, expect, it, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
const mocks = vi.hoisted(() => ({
  invoices: vi.fn(),
  standing: vi.fn(),
  status: vi.fn(),
}));
vi.mock("@/lib/invoices/store", () => ({
  listInvoicesForInquiry: mocks.invoices,
}));
vi.mock("@/lib/invoices/adminView", () => ({ standingOf: mocks.standing }));
vi.mock("@/lib/contracts/status", () => ({
  contractDisplayStatus: mocks.status,
}));
import { loadClientResources } from "@/lib/clientResources";

function database(
  contracts: unknown[] = [],
  galleries: unknown[] = [],
  error: unknown = null,
) {
  const filters: string[] = [];
  const exclusions: unknown[] = [];
  const db = {
    from: (table: string) => {
      const query = {
        select: () => query,
        is: (...args: unknown[]) => { exclusions.push(args); return query; },
        or: (filter: string) => {
          filters.push(filter);
          return query;
        },
        neq: (...args: unknown[]) => {
          exclusions.push(args);
          return query;
        },
        order: async () => ({
          data: table === "contracts" ? contracts : galleries,
          error,
        }),
      };
      return query;
    },
  } as unknown as SupabaseClient;
  return { db, filters, exclusions };
}
beforeEach(() => {
  vi.clearAllMocks();
  mocks.invoices.mockResolvedValue([]);
  mocks.standing.mockReturnValue({ display: "paid" });
  mocks.status.mockReturnValue("signed");
});

it("loads only explicit booking and linked document IDs, with editor URLs and derived statuses", async () => {
  mocks.invoices.mockResolvedValue([
    {
      invoice: {
        id: "invoice-id",
        invoice_number: 24,
        client_session_id: "session-id",
        is_practice: false,
      },
    },
  ]);
  const { db, filters, exclusions } = database(
    [{ id: "contract-id", contract_number: 12 }],
    [
      {
        id: "gallery-id",
        title: "Graduation",
        status: "published",
        is_practice: true,
        expires_at: "2020-01-01",
      },
    ],
  );
  const result = await loadClientResources(db, 42, "2026-12-10");
  expect(mocks.invoices).toHaveBeenCalledWith(db, 42);
  expect(filters).toEqual([
    "inquiry_id.eq.42,invoice_id.in.(invoice-id)",
    "inquiry_id.eq.42,invoice_id.in.(invoice-id),contract_id.in.(contract-id),client_session_id.in.(session-id)",
  ]);
  expect(exclusions).toContainEqual(["status", "deleted"]);
  expect(exclusions).toContainEqual(["deleted_at", null]);
  expect(result.invoices[0]).toMatchObject({
    label: "Invoice #24",
    status: "paid",
    href: "/admin?tab=invoices&invoice=invoice-id",
  });
  expect(result.contracts[0]).toMatchObject({
    status: "signed",
    href: "/admin?tab=contracts&contract=contract-id",
  });
  expect(result.galleries[0]).toMatchObject({
    status: "expired",
    practice: true,
    href: "/admin/galleries/gallery-id",
  });
});
it("keeps a booking with no documents empty, without guessing by client email", async () => {
  const { db, filters } = database();
  expect(await loadClientResources(db, 7, "2026-12-10")).toEqual({
    invoices: [],
    contracts: [],
    galleries: [],
  });
  expect(filters).toEqual(["inquiry_id.eq.7", "inquiry_id.eq.7"]);
});
it("does not hide a database error behind an empty documents list", async () => {
  const error = new Error("Database unavailable");
  const { db } = database([], [], error);
  await expect(loadClientResources(db, 7, "2026-12-10")).rejects.toThrow(error);
});
