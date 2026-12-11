import { beforeEach, describe, expect, it, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import { NextRequest } from "next/server";
import { mintDocumentToken } from "@/lib/invoices/accessToken";
import { recoverClientDocument } from "@/lib/clientDocumentRecovery";
import { loadInvoiceRecord } from "@/lib/invoices/store";
import { deliverThroughGmail } from "@/lib/invoices/emailSend";
import { POST } from "@/app/api/client-document-recovery/route";
vi.mock("@/lib/invoices/store", () => ({ loadInvoiceRecord: vi.fn() }));
vi.mock("@/lib/contracts/store", () => ({ loadContractRecord: vi.fn() }));
vi.mock("@/lib/invoices/settings", () => ({ loadInvoiceSettings: vi.fn().mockResolvedValue({ business_name: "Test studio" }) }));
vi.mock("@/lib/invoices/emailSend", () => ({ gmailTokensFor: vi.fn().mockResolvedValue({ email: "studio@example.test" }), deliverThroughGmail: vi.fn().mockResolvedValue("synthetic-message") }));
const id = "11111111-1111-4111-8111-111111111111";
const invoice = { id, link_version: 1, client_email: "client@example.test", status: "sent", is_practice: false, link_expires_at: "2020-01-01T00:00:00Z" };
beforeEach(() => { vi.clearAllMocks(); process.env.CLIENT_LINK_SECRET = "test-recovery"; vi.mocked(loadInvoiceRecord).mockResolvedValue({ invoice } as never); });
describe("document recovery", () => {
  it("never renews a revoked token or token for another scope", async () => {
    const rpc = vi.fn(); const db = { rpc } as unknown as SupabaseClient;
    await recoverClientDocument(db, "invoice", mintDocumentToken("invoice", id, 0), "https://example.test");
    await recoverClientDocument(db, "invoice", mintDocumentToken("contract", id, 1), "https://example.test");
    expect(rpc).not.toHaveBeenCalled(); expect(deliverThroughGmail).not.toHaveBeenCalled();
  });
  it("only emails the stored address and returns no access token", async () => {
    const eq = vi.fn().mockResolvedValue({ error: null });
    const rpc = vi.fn().mockResolvedValue({ data: { id: "claim", version: 2, email: invoice.client_email }, error: null });
    const db = { rpc, from: () => ({ update: () => ({ eq }) }) } as unknown as SupabaseClient;
    expect(await recoverClientDocument(db, "invoice", mintDocumentToken("invoice", id, 1), "https://example.test")).toBeUndefined();
    expect(deliverThroughGmail).toHaveBeenCalledWith(expect.anything(), expect.anything(), expect.objectContaining({ to: invoice.client_email, text: expect.stringContaining(mintDocumentToken("invoice", id, 2)) }), "Test studio");
    expect(rpc).toHaveBeenCalledWith("renew_expired_client_document", { p_scope: "invoice", p_id: id, p_version: 1 });
  });
  it("does not send when another request already claimed renewal", async () => {
    const db = { rpc: vi.fn().mockResolvedValue({ data: null, error: null }) } as unknown as SupabaseClient;
    await recoverClientDocument(db, "invoice", mintDocumentToken("invoice", id, 1), "https://example.test");
    expect(deliverThroughGmail).not.toHaveBeenCalled();
  });
  it("holds a failed transport for manual review without issuing another link", async () => {
    vi.mocked(deliverThroughGmail).mockRejectedValueOnce(new Error("connection lost"));
    const update = vi.fn(() => ({ eq: vi.fn().mockResolvedValue({ error: null }) }));
    const db = { rpc: vi.fn().mockResolvedValue({ data: { id: "claim", version: 2, email: invoice.client_email }, error: null }), from: () => ({ update }) } as unknown as SupabaseClient;
    await expect(recoverClientDocument(db, "invoice", mintDocumentToken("invoice", id, 1), "https://example.test")).rejects.toThrow("connection lost");
    expect(update).toHaveBeenCalledWith({ status: "uncertain" });
    expect(deliverThroughGmail).toHaveBeenCalledTimes(1);
  });
  it("rejects cross-origin recovery before touching records", async () => {
    const response = await POST(new NextRequest("https://example.test/api/client-document-recovery", { method: "POST", headers: { origin: "https://evil.test" } }));
    expect(response.status).toBe(403); expect(loadInvoiceRecord).not.toHaveBeenCalled();
  });
});
