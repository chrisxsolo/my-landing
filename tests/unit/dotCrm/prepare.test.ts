import { createHash } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { beforeEach, expect, it, vi } from "vitest";
import { prepareCrmDrafts } from "@/lib/dotCrm/prepare";
import { booking, inquiry, studio, template } from "./fixtures";
const mocks = vi.hoisted(() => ({ load: vi.fn(), template: vi.fn(), settings: vi.fn(), saved: vi.fn() }));
vi.mock("@/lib/dotCrm/read", () => ({ CRM_REQUESTS_TABLE: "dot_crm_draft_requests", checked: (result: { data: unknown }) => result.data, loadBooking: mocks.load, savedDraftDetails: mocks.saved }));
vi.mock("@/lib/contracts/templates", () => ({ loadTemplate: mocks.template }));
vi.mock("@/lib/contracts/settings", () => ({ loadContractSettings: mocks.settings }));
function database(previous: unknown = null, error: unknown = null) {
  const single = vi.fn().mockResolvedValue({ data: previous, error: null });
  const rpc = vi.fn().mockResolvedValue({ data: { invoice_id: "invoice", contract_id: "contract", reused: false }, error });
  return { client: { from: () => ({ select: () => ({ eq: () => ({ maybeSingle: single }) }) }), rpc } as unknown as SupabaseClient, rpc };
}
beforeEach(() => { vi.clearAllMocks(); mocks.load.mockResolvedValue(inquiry); mocks.template.mockResolvedValue(template); mocks.settings.mockResolvedValue(studio); mocks.saved.mockResolvedValue({ review_required: true }); });
it("checks recipient before any write", async () => {
  const { client, rpc } = database(); mocks.load.mockResolvedValue({ ...inquiry, email: "other@example.invalid" });
  await expect(prepareCrmDrafts(client, "request", booking, "2027-04-25")).rejects.toMatchObject({ code: "crm_booking_mismatch" });
  expect(rpc).not.toHaveBeenCalled();
});
it("uses a single atomic operation then reads the saved records back", async () => {
  const { client, rpc } = database();
  await prepareCrmDrafts(client, "request", booking, "2027-04-25");
  expect(rpc).toHaveBeenCalledTimes(1);
  expect(rpc.mock.calls[0][0]).toBe("prepare_dot_booking_drafts");
  expect(mocks.saved).toHaveBeenCalledWith(client, "invoice", "contract", "2027-04-25");
});
it("replays the same request without creating documents or reloading a changed template", async () => {
  const { client, rpc } = database({ request_hash: createHash("sha256").update(JSON.stringify(booking)).digest("hex"), invoice_id: "invoice", contract_id: "contract" });
  expect(await prepareCrmDrafts(client, "request", booking, "2027-04-26")).toMatchObject({ reused: true });
  expect(rpc).not.toHaveBeenCalled(); expect(mocks.template).not.toHaveBeenCalled();
});
it("rejects an idempotency key reused with different details", async () => {
  const { client, rpc } = database({ request_hash: "different", invoice_id: "invoice", contract_id: "contract" });
  await expect(prepareCrmDrafts(client, "request", booking, "2027-04-25")).rejects.toMatchObject({ code: "crm_request_conflict" });
  expect(rpc).not.toHaveBeenCalled();
});
it("blocks new requests for managed bookings before drafting, preserving idempotent reads",async()=>{
  vi.stubEnv("CRM_ORCHESTRATION_ENABLED","true");
  const {client,rpc}=database();
  const from = client.from;
  const spy = vi.spyOn(client,"from").mockImplementationOnce(from)
    .mockImplementationOnce(database({id:"managed"}).client.from);
  try {
    await expect(prepareCrmDrafts(client,"request",booking,"2027-04-25")).rejects.toMatchObject({code:"crm_managed_booking"});
    expect(rpc).not.toHaveBeenCalled();
  } finally { spy.mockRestore(); vi.unstubAllEnvs(); }
});
