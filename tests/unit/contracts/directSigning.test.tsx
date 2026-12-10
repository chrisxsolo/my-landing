// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { esignConsentText, SIGNING_INTENT_TEXT } from "@/lib/contracts/constants";
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
const { SigningPanel } = await import("@/app/contract/SigningPanel");
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });
it("adopts the client's name and signs with consent, without sending a code or submitting on open", async () => {
  const fetch = vi.fn(async () => new Response(JSON.stringify({ ok: true, completed: true }), { status: 200 }));
  vi.stubGlobal("fetch", fetch);
  render(<SigningPanel link={{ token: "private-link", rehearsal: false }} documentSha256={"a".repeat(64)} clientName="Ana Synthetic" consentText={esignConsentText("Studio")} intentText={SIGNING_INTENT_TEXT} />);
  expect(fetch).not.toHaveBeenCalled();
  expect(screen.queryByText(/confirm.*email/i)).toBeNull();
  expect(screen.getByDisplayValue("Ana Synthetic")).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Sign contract" }));
  await waitFor(() => expect(fetch).toHaveBeenCalledTimes(1));
  const [url, request] = fetch.mock.calls[0] as unknown as [string, RequestInit];
  expect(url).toBe("/api/contract/private-link/sign");
  expect(JSON.parse(String(request.body))).toMatchObject({ signer_name: "Ana Synthetic", signature_text: "Ana Synthetic", consent: true, intent: true });
  expect(JSON.parse(String(request.body))).not.toHaveProperty("grant");
});
it("never claims that the contract email was verified", () => {
  expect(esignConsentText("Studio")).not.toContain("verified email");
});
