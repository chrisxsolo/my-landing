import { beforeEach, describe, expect, it, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import { previewContractEmail, sendContractEmail } from "@/lib/contracts/emailSend";
import type { ContractEmailRow } from "@/lib/contracts/types";
import { CONTRACT_ID, record, SETTINGS, TODAY } from "./fixtures";

const mocks = vi.hoisted(() => ({ emails: vi.fn() }));
vi.mock("@/lib/contracts/store", () => ({ loadContractEmails: mocks.emails }));
vi.mock("@/lib/contracts/settings", () => ({ loadContractSettings: async () => SETTINGS }));
vi.mock("@/lib/contracts/issue", () => ({ loadBranding: async () => ({ name: "Studio", contactEmail: "studio@example.com" }) }));

const context = { db: {} as SupabaseClient, today: TODAY, origin: "https://www.soloxsnaps.com" };
const sentAt = "2027-03-11T20:00:00Z";
const email = (key: string): ContractEmailRow => ({
  id: "test-email", contract_id: CONTRACT_ID, kind: "completed", idempotency_key: key,
  to_email: "studio@example.com", subject: "Completed contract", status: "sent", error: null,
  created_at: sentAt, sent_at: sentAt,
});
beforeEach(() => {
  process.env.CLIENT_LINK_SECRET = "contract-email-history";
  vi.resetAllMocks();
});

describe("client completed-copy resend history", () => {
  it.each([false, true])("does not count the studio notification as a client email (practice=%s)", async (practice) => {
    const completed = record({ status: "sent", is_practice: practice, client_email: "studio@example.com", client_signed_at: sentAt, completed_at: sentAt });
    mocks.emails.mockResolvedValue([email(`auto-studio-completed-${CONTRACT_ID}`)]);
    expect((await previewContractEmail(context, completed, "completed")).lastSentAt).toBeNull();
  });

  it("still warns before resending an actual client copy", async () => {
    const completed = record({ status: "sent", client_signed_at: sentAt, completed_at: sentAt });
    mocks.emails.mockResolvedValue([email(`auto-studio-completed-${CONTRACT_ID}`), email(`auto-completed-${CONTRACT_ID}`)]);
    expect((await previewContractEmail(context, completed, "completed")).lastSentAt).toBe(sentAt);
    expect(await sendContractEmail(context, completed, {
      kind: "completed", idempotency_key: "new-send", subject: "Completed contract", message: "Your copy", confirm_resend: false,
    })).toEqual({ outcome: "confirm_resend", lastSentAt: sentAt, to: completed.contract.client_email });
  });
});
