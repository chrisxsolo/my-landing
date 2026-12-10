import { beforeAll, describe, expect, it } from "vitest";
import { resetDb, service, anon } from "./helpers";
import { context, EVIDENCE, STUDIO, issued, load, signature, failure } from "./contractFixtures";
import { signViaPrivateLink } from "@/lib/contracts/signing";
import { saveContractSettings } from "@/lib/contracts/settings";
import { rotateContractLink, voidContract } from "@/lib/contracts/store";
import { CONTRACT_SIGNATURES_TABLE, CONTRACT_VERIFICATIONS_TABLE } from "@/lib/contracts/constants";
beforeAll(async () => { resetDb(); process.env.CLIENT_LINK_SECRET = "direct-signing-test-secret"; await saveContractSettings(service, STUDIO); });
const sign = (record: Awaited<ReturnType<typeof issued>>) => signViaPrivateLink(context, record, signature(record, "unused"), EVIDENCE);
describe("direct private-link signing", () => {
  it("records both signatures atomically without a verification and distinguishes automatic studio evidence", async () => {
    const record = await issued();
    expect(await sign(record)).toMatchObject({ completed: true });
    const current = await load(record.contract.id);
    expect(current.signatures).toHaveLength(2);
    expect(current.contract.completed_at).toBeTruthy();
    const studio = current.signatures.find(s => s.role === "photographer")!;
    expect(studio.signature_text).toBe(STUDIO.photographer_name);
    expect(studio.ip_address).toBe(""); expect(studio.user_agent).toBe("");
    expect(studio.intent_text).toContain("automatically");
    const { data } = await service.from(CONTRACT_VERIFICATIONS_TABLE).select("id").eq("contract_id", record.contract.id);
    expect(data).toEqual([]);
  });
  it("rejects a link rotated after the page loaded, and a void contract", async () => {
    const record = await issued(); await rotateContractLink(service, record.contract.id);
    expect(await failure(sign(record))).toBe("contract_link_changed");
    const other = await issued(); await voidContract(service, other.contract.id, "test");
    expect(await failure(sign(other))).toBe("contract_not_open");
  });
  it("rejects a changed document fingerprint", async () => {
    const record = await issued();
    expect(await failure(signViaPrivateLink(context, record, { ...signature(record, "unused"), document_sha256: "a".repeat(64) }, EVIDENCE))).toBe("contract_document_changed");
  });
  it("allows only one concurrent submission", async () => {
    const record = await issued(); const results = await Promise.allSettled([sign(record), sign(record)]);
    expect(results.filter(r => r.status === "fulfilled")).toHaveLength(1);
    expect((await load(record.contract.id)).signatures).toHaveLength(2);
  });
  it("rolls back client signing when the photographer identity is missing", async () => {
    const record = await issued(); await saveContractSettings(service, { ...STUDIO, photographer_name: "" });
    try {
      expect(await failure(sign(record))).toBe("contract_missing_photographer_name");
      expect((await load(record.contract.id)).signatures).toHaveLength(0);
    } finally { await saveContractSettings(service, STUDIO); }
  });
  it("keeps signatures inaccessible to anonymous callers", async () => {
    const { data } = await anon.from(CONTRACT_SIGNATURES_TABLE).select("*"); expect(data ?? []).toEqual([]);
    const { error } = await anon.rpc("sign_contract_by_link", { p_contract_id: "33333333-3333-4333-8333-333333333333", p_link_version: 1, p_signature: {} });
    expect(error).toBeTruthy();
  });
});

it("emails the connected photographer once even with client confirmations disabled, and retries a failed delivery", async () => {
  const { sendPhotographerSignedCopy } = await import("@/lib/contracts/signedNotification");
  const record = await issued(); await sign(record);
  const calls: string[] = []; let failing = true;
  const emailContext = { ...context, origin: "https://www.soloxsnaps.com", gmail: {
    tokens: async () => ({ access_token: "fake", refresh_token: null, expiry_date: Date.now()+60000, email: "owner@example.com" }),
    fetch: (async (_url: unknown, init?: RequestInit) => {
      if (failing) return new Response("failure", { status: 503 });
      calls.push(Buffer.from(JSON.parse(String(init?.body)).raw, "base64url").toString("utf8"));
      return new Response(JSON.stringify({ id: "fake-delivery" }), { status: 200 });
    }) as typeof fetch,
  } };
  await expect(sendPhotographerSignedCopy(emailContext, record.contract.id)).rejects.toThrow();
  failing = false;
  await sendPhotographerSignedCopy(emailContext, record.contract.id);
  await sendPhotographerSignedCopy(emailContext, record.contract.id);
  expect(calls).toHaveLength(1); expect(calls[0]).toContain("To: owner@example.com");
  expect(calls[0]).not.toContain("To: ana@example.com");
});

it("retries a queued signed-copy delivery through the production worker", async () => {
  const { runContractSignedCopyWorker } = await import("@/lib/contracts/signedNotification");
  const record = await issued(); await sign(record);
  let sent = 0;
  const workerContext = { ...context, origin: "https://www.soloxsnaps.com", gmail: {
    tokens: async () => ({ access_token: "fake", refresh_token: null, expiry_date: Date.now()+60000, email: "owner@example.com" }),
    fetch: (async () => { sent++; return new Response(JSON.stringify({ id: "worker-delivery" }), { status: 200 }); }) as typeof fetch,
  } };
  await service.from("contract_signature_notifications").update({ next_attempt_at: new Date(Date.now() - 60_000).toISOString() }).eq("contract_id", record.contract.id);
  const result = await runContractSignedCopyWorker(workerContext);
  expect(result.sent).toBeGreaterThan(0); expect(sent).toBeGreaterThan(0);
  const { data } = await service.from("contract_signature_notifications").select("delivered_at").eq("contract_id",record.contract.id).single();
  expect(data?.delivered_at).toBeTruthy();
});

it("holds an uncertain Gmail acceptance instead of automatically sending a duplicate", async () => {
  const { sendPhotographerSignedCopy } = await import("@/lib/contracts/signedNotification");
  const record = await issued(); await sign(record); let accepted = 0;
  const emailContext = { ...context, origin: "https://www.soloxsnaps.com", gmail: {
    tokens: async () => ({ access_token: "fake", refresh_token: null, expiry_date: Date.now()+60000, email: "owner@example.com" }),
    fetch: (async () => { accepted++; throw new TypeError("Connection reset after acceptance"); }) as typeof fetch,
  } };
  await expect(sendPhotographerSignedCopy(emailContext, record.contract.id)).rejects.toThrow();
  await expect(sendPhotographerSignedCopy(emailContext, record.contract.id)).rejects.toThrow();
  expect(accepted).toBe(1);
});
