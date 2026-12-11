import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { POST as signClient } from "@/app/api/contract/[token]/sign/route";
import { POST as countersign } from "@/app/api/admin/contracts/[id]/sign/route";
import { ContractError } from "@/lib/contracts/errors";
import { mintDocumentToken } from "@/lib/invoices/accessToken";
import { CONTRACT_ID, record, SETTINGS } from "./fixtures";

const mocks = vi.hoisted(() => ({
  load: vi.fn(), sign: vi.fn(), pdf: vi.fn(), confirmation: vi.fn(), studioCopy: vi.fn(),
}));
vi.mock("@/lib/supabaseServer", () => ({ createSupabaseServerClient: () => ({}) }));
vi.mock("@/lib/contracts/store", () => ({ loadContractRecord: mocks.load }));
vi.mock("@/lib/contracts/settings", () => ({ loadContractSettings: async () => SETTINGS }));
vi.mock("@/lib/contracts/issue", () => ({ loadBranding: async () => ({ name: "Studio", contactEmail: "studio@example.com" }) }));
vi.mock("@/lib/contracts/signing", () => ({ signViaPrivateLink: mocks.sign, countersignContract: mocks.sign }));
vi.mock("@/lib/contracts/finalPdf", () => ({ completedContractPdf: mocks.pdf }));
vi.mock("@/lib/contracts/emailSend", () => ({ sendAutomaticConfirmation: mocks.confirmation }));
vi.mock("@/lib/contracts/signedNotification", () => ({ sendPhotographerSignedCopy: mocks.studioCopy }));

const beforeSigning = record({ status: "sent", document_text: "Frozen agreement", document_sha256: "a".repeat(64), link_expires_at: "2099-01-01T00:00:00Z" });
const afterSigning = record({ ...beforeSigning.contract, completed_at: "2026-12-10T20:00:00Z" });
const signature = { signer_name: "Ana Synthetic", method: "typed", signature_text: "Ana Synthetic", document_sha256: "a".repeat(64), consent: true, intent: true };

beforeEach(() => {
  vi.resetAllMocks();
  process.env.ADMIN_SESSION_SECRET = "signing-response-admin";
  process.env.CLIENT_LINK_SECRET = "signing-response-link";
  mocks.load.mockResolvedValueOnce(beforeSigning).mockResolvedValue(afterSigning);
  mocks.sign.mockResolvedValue({ id: CONTRACT_ID, completed: true });
  mocks.pdf.mockResolvedValue(new Uint8Array());
  mocks.confirmation.mockResolvedValue(undefined);
  mocks.studioCopy.mockResolvedValue(undefined);
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => vi.restoreAllMocks());

async function submit(role: "client" | "photographer") {
  const req = new NextRequest("https://www.soloxsnaps.com/api/sign", {
    method: "POST", body: JSON.stringify(signature),
    headers: role === "photographer" ? { cookie: "admin_session=signing-response-admin" } : {},
  });
  return role === "client"
    ? signClient(req, { params: Promise.resolve({ token: mintDocumentToken("contract", CONTRACT_ID, 1) }) })
    : countersign(req, { params: Promise.resolve({ id: CONTRACT_ID }) });
}

describe.each(["client", "photographer"] as const)("%s signing response", (role) => {
  it("reports the committed signature when reloading its completed record fails", async () => {
    mocks.load.mockReset().mockResolvedValueOnce(beforeSigning).mockRejectedValue(new Error("temporary read failure"));
    const response = await submit(role);
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ ok: true, completed: true });
    expect(mocks.pdf).not.toHaveBeenCalled();
    expect(mocks.confirmation).toHaveBeenCalledOnce();
    expect(console.error).toHaveBeenCalled();
  });

  it("reports the committed signature when storing the PDF fails", async () => {
    mocks.pdf.mockRejectedValue(new Error("temporary storage failure"));
    const response = await submit(role);
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ ok: true, completed: true });
    expect(mocks.confirmation).toHaveBeenCalledOnce();
  });

  it("still refuses a signature rejected by the signing transaction", async () => {
    mocks.sign.mockRejectedValue(new ContractError("contract_not_open", 409, "This contract is not open for signing."));
    const response = await submit(role);
    expect(response.status).toBe(409);
    expect(await response.json()).toMatchObject({ code: "contract_not_open" });
    expect(mocks.pdf).not.toHaveBeenCalled();
    expect(mocks.confirmation).not.toHaveBeenCalled();
    expect(mocks.studioCopy).not.toHaveBeenCalled();
  });
});
