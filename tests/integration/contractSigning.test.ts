// Signing a native contract against a real Postgres: the emailed code, the
// one-time grant, each party's signature, the stored copy and the emails
// around them. Synthetic clients only; Gmail is faked.

import { beforeAll, describe, expect, it } from "vitest";
import { randomUUID } from "node:crypto";
import { BUSINESS, EVIDENCE, STUDIO, TODAY, clientSigns, context, countersign, draft, failure, grantFor, issued, knownCode, load, signature } from "./contractFixtures";
import { resetDb, service } from "./helpers";
import { CONTRACTS_TABLE, CONTRACT_PDF_BUCKET, CONTRACT_VERIFICATIONS_TABLE } from "@/lib/contracts/constants";
import { buildContractDocument } from "@/lib/contracts/document";
import { sendAutomaticConfirmation, sendContractEmail, type ContractEmailContext } from "@/lib/contracts/emailSend";
import { completedContractPdf } from "@/lib/contracts/finalPdf";
import { sha256Hex } from "@/lib/contracts/integrity";
import { saveContractSettings } from "@/lib/contracts/settings";
import { signAsClient } from "@/lib/contracts/signing";
import { declineContract, loadContractEmails, loadContractEvents, voidContract } from "@/lib/contracts/store";
import { confirmVerification, startVerification } from "@/lib/contracts/verification";

beforeAll(async () => {
  resetDb();
  process.env.CLIENT_LINK_SECRET = "integration-test-secret";
  await saveContractSettings(service, STUDIO);
});

describe("verifying the signer's email", () => {
  it("counts wrong codes, locks after five, and never accepts another contract's code", async () => {
    const [first, second] = [await issued(), await issued()];
    await knownCode(first.contract.id, "111111");
    await knownCode(second.contract.id, "222222");
    expect(await failure(confirmVerification(service, first, "222222", TODAY))).toBe("contract_code_wrong");
    for (let attempt = 0; attempt < 4; attempt += 1) await failure(confirmVerification(service, first, "000000", TODAY));
    // Five wrong tries: the right code no longer works.
    expect(await failure(confirmVerification(service, first, "111111", TODAY))).toBe("contract_code_locked");
    expect((await confirmVerification(service, second, "222222", TODAY)).grant.length).toBeGreaterThan(40);
  });

  it("refuses an expired code and a code used twice", async () => {
    const record = await issued();
    await knownCode(record.contract.id, "333333", { expires_at: new Date(Date.now() - 1000).toISOString() });
    expect(await failure(confirmVerification(service, record, "333333", TODAY))).toBe("contract_code_expired");
    await knownCode(record.contract.id, "444444");
    await confirmVerification(service, record, "444444", TODAY);
    expect(await failure(confirmVerification(service, record, "444444", TODAY))).not.toBe("no error");
  });

  it("stores only hashes of the code and the grant", async () => {
    const record = await issued();
    const grant = await grantFor(record);
    const { data } = await service.from(CONTRACT_VERIFICATIONS_TABLE).select("*").eq("contract_id", record.contract.id);
    const stored = JSON.stringify(data);
    expect(stored).not.toContain("246810");
    expect(stored).not.toContain(grant);
    expect(stored).toContain(sha256Hex(grant));
  });

  it("emails the code only to the address on the contract, and limits how many", async () => {
    const record = await issued({ client_email: "studio@example.com" });
    const sentTo: string[] = [];
    const email: ContractEmailContext = {
      db: service, today: TODAY, origin: "http://localhost:3000",
      gmail: {
        tokens: async () => ({ access_token: "t", refresh_token: "r", expiry: Date.now() + 60_000, email: "studio@example.com" }) as never,
        fetch: (async (_url: unknown, init?: RequestInit) => {
          sentTo.push(Buffer.from(JSON.parse(String(init?.body)).raw, "base64url").toString("utf8").match(/^To: (.*)$/m)?.[1] ?? "");
          return new Response(JSON.stringify({ id: "gmail-code" }), { status: 200 });
        }) as typeof fetch,
      },
    };
    expect(await startVerification(email, record)).toEqual({ sentTo: "s•••@example.com" });
    expect(sentTo).toEqual(["studio@example.com"]);
    for (let extra = 0; extra < 4; extra += 1) await startVerification(email, record);
    expect(await failure(startVerification(email, record))).toBe("contract_code_limit");
    expect(sentTo).toHaveLength(5);
  });

  it("does not email a client from a site that is not live", async () => {
    const record = await issued();
    const email: ContractEmailContext = {
      db: service, today: TODAY, origin: "http://localhost:3000",
      gmail: { tokens: async () => ({ access_token: "t", refresh_token: "r", expiry: Date.now() + 60_000, email: "studio@example.com" }) as never, fetch: (async () => { throw new Error("must not send"); }) as typeof fetch },
    };
    expect(await failure(startVerification(email, record))).toBe("contract_code_not_sent");
    expect(await loadContractEmails(service, record.contract.id)).toEqual([]);
  });
});

describe("signing", () => {
  it("needs a verified email: no grant, a made-up grant and another contract's grant are all refused", async () => {
    const [record, other] = [await issued(), await issued()];
    expect(await failure(signAsClient(context, record, signature(record, "x".repeat(43)), EVIDENCE))).toBe("contract_not_verified");
    const othersGrant = await grantFor(other);
    expect(await failure(signAsClient(context, record, signature(record, othersGrant), EVIDENCE))).toBe("contract_not_verified");
    expect((await load(record.contract.id)).signatures).toEqual([]);
  });

  it("records who signed, what they saw and what they agreed to", async () => {
    const record = await issued();
    expect(await clientSigns(record)).toMatchObject({ completed: false });
    const signed = await load(record.contract.id);
    expect(signed.contract.client_signed_at).not.toBeNull();
    expect(signed.contract.completed_at).toBeNull();
    expect(signed.signatures).toHaveLength(1);
    expect(signed.signatures[0]).toMatchObject({
      role: "client", signer_name: "Ana Synthetic", signer_email: "ana@example.com", method: "typed", signature_text: "Ana Synthetic",
      document_sha256: record.contract.document_sha256, consent_version: "2026-12-09", ip_address: "203.0.113.7", user_agent: "IntegrationTest/1.0",
    });
    expect(signed.signatures[0].consent_text).toContain("electronic records");
    expect(signed.signatures[0].intent_text).toContain("I intend to sign");
    expect((await loadContractEvents(service, record.contract.id)).map((event) => event.kind)).toEqual(expect.arrayContaining(["email_verified", "signed"]));
  });

  it("refuses a signature for any text but the frozen one", async () => {
    const record = await issued();
    const grant = await grantFor(record);
    expect(await failure(signAsClient(context, record, signature(record, grant, { document_sha256: "f".repeat(64) }), EVIDENCE))).toBe("contract_document_changed");
    // The grant was not spent on the refused attempt.
    expect(await signAsClient(context, record, signature(record, grant), EVIDENCE)).toMatchObject({ completed: false });
  });

  it("refuses a second signature and a replayed grant, even when two arrive together", async () => {
    const record = await issued();
    const grant = await grantFor(record);
    const results = await Promise.allSettled([
      signAsClient(context, record, signature(record, grant), EVIDENCE), signAsClient(context, record, signature(record, grant), EVIDENCE),
    ]);
    expect(results.filter((result) => result.status === "fulfilled")).toHaveLength(1);
    expect((await load(record.contract.id)).signatures).toHaveLength(1);
    const fresh = await load(record.contract.id);
    expect(await failure(signAsClient(context, fresh, signature(fresh, grant), EVIDENCE))).toBe("contract_not_open");
    const direct = await service.rpc("sign_contract", {
      p_contract_id: record.contract.id, p_role: "client", p_signer_name: "Ana Synthetic", p_method: "typed", p_signature_text: "Ana", p_signature_png: null,
      p_document_sha256: record.contract.document_sha256, p_consent_version: "v", p_consent_text: "c", p_intent_text: "i", p_grant_hash: sha256Hex(grant),
      p_signer_email: null, p_ip: "203.0.113.7", p_user_agent: "x",
    });
    expect(direct.error?.message).toContain("contract_already_signed");
  });

  it("accepts a drawn signature only when it is a real, small PNG", async () => {
    const record = await issued();
    const png = `data:image/png;base64,${Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(40)]).toString("base64")}`;
    const fake = `data:image/png;base64,${Buffer.from("<svg onload=alert(1)>").toString("base64")}`;
    const grant = await grantFor(record);
    expect(await failure(signAsClient(context, record, signature(record, grant, { method: "drawn", signature_text: "", signature_png: fake }), EVIDENCE))).toBe("contract_signature_unreadable");
    await signAsClient(context, record, signature(record, grant, { method: "drawn", signature_text: "", signature_png: png }), EVIDENCE);
    expect((await load(record.contract.id)).signatures[0]).toMatchObject({ method: "drawn", signature_png: png, signature_text: "" });
  });

  it("never applies the photographer's signature by itself, and takes it only after the client's", async () => {
    const record = await issued();
    expect(await failure(countersign(record))).toBe("contract_not_open");
    await clientSigns(record);
    const waiting = await load(record.contract.id);
    expect(waiting.contract.photographer_signed_at).toBeNull();
    expect(waiting.contract.completed_at).toBeNull();
    expect(await countersign(waiting)).toMatchObject({ completed: true });
    const done = await load(record.contract.id);
    expect(done.contract.completed_at).not.toBeNull();
    expect(done.signatures.map((entry) => [entry.role, entry.signer_email])).toEqual([["client", "ana@example.com"], ["photographer", "studio@example.com"]]);
    expect(await failure(countersign(done))).toBe("contract_not_open");
  });

  it("completes on the client's signature when no countersignature is asked for", async () => {
    const record = await issued({ countersign_required: false });
    expect(await clientSigns(record)).toMatchObject({ completed: true });
    const done = await load(record.contract.id);
    expect(await failure(countersign(done))).toBe("contract_not_open");
    const direct = await service.rpc("sign_contract", {
      p_contract_id: record.contract.id, p_role: "photographer", p_signer_name: "Synthetic Photographer", p_method: "typed", p_signature_text: "SP", p_signature_png: null,
      p_document_sha256: record.contract.document_sha256, p_consent_version: "v", p_consent_text: "c", p_intent_text: "i", p_grant_hash: null,
      p_signer_email: "studio@example.com", p_ip: "x", p_user_agent: "x",
    });
    expect(direct.error?.message).toContain("contract_no_countersignature");
  });

  it("is closed once the contract is declined, void, replaced or past its sign-by date", async () => {
    const declined = await issued();
    const declinedGrant = await grantFor(declined);
    await declineContract(service, declined.contract.id, "Changed my mind", "203.0.113.7");
    expect((await load(declined.contract.id)).contract).toMatchObject({ status: "declined", decline_reason: "Changed my mind" });
    expect(await failure(signAsClient(context, await load(declined.contract.id), signature(declined, declinedGrant), EVIDENCE))).toBe("contract_not_open");

    const voided = await issued();
    const voidedGrant = await grantFor(voided);
    expect(await failure(voidContract(service, voided.contract.id, " "))).toBe("contract_void_needs_reason");
    await voidContract(service, voided.contract.id, "Sent in error");
    expect(await failure(signAsClient(context, await load(voided.contract.id), signature(voided, voidedGrant), EVIDENCE))).toBe("contract_not_open");
    expect(await failure(confirmVerification(service, await load(voided.contract.id), "246810", TODAY))).toBe("contract_not_open");

    const late = await issued({ sign_by: TODAY });
    const lateGrant = await grantFor(late);
    expect(await failure(signAsClient({ ...context, today: "2099-01-01" }, late, signature(late, lateGrant), EVIDENCE))).toBe("contract_not_open");
  });

  it("cannot be declined after it is signed", async () => {
    const record = await issued();
    await clientSigns(record);
    expect(await failure(declineContract(service, record.contract.id, "", "203.0.113.7"))).toBe("contract_not_open");
  });
});

describe("the completed copy", () => {
  it("is stored once, with a fingerprint, and served only while it still matches", async () => {
    const record = await issued({ countersign_required: false });
    await clientSigns(record);
    const done = await load(record.contract.id);
    const pdfContext = { db: service, today: TODAY, settings: STUDIO, business: { name: BUSINESS, contactEmail: "studio@example.com" } };
    const bytes = await completedContractPdf(pdfContext, done);
    const stored = (await load(record.contract.id)).contract;
    expect(stored.final_pdf_sha256).toBe(sha256Hex(bytes));
    expect(stored.final_pdf_path).toContain(record.contract.id);
    expect(Buffer.from(await completedContractPdf(pdfContext, await load(record.contract.id))).equals(Buffer.from(bytes))).toBe(true);

    // The recorded fingerprint cannot be rewritten, and a swapped file is refused.
    expect((await service.from(CONTRACTS_TABLE).update({ final_pdf_sha256: "0".repeat(64) }).eq("id", record.contract.id)).error).not.toBeNull();
    await service.storage.from(CONTRACT_PDF_BUCKET).update(stored.final_pdf_path as string, Buffer.from("%PDF-1.4 tampered"), { contentType: "application/pdf", upsert: true });
    expect(await failure(completedContractPdf(pdfContext, await load(record.contract.id)))).toBe("contract_pdf_integrity");
    expect((await loadContractEvents(service, record.contract.id)).map((event) => event.kind)).toContain("pdf_integrity_failed");
  });

  it("is refused before the contract is fully signed", async () => {
    const record = await issued();
    const pdfContext = { db: service, today: TODAY, settings: STUDIO, business: { name: BUSINESS, contactEmail: "" } };
    expect(await failure(completedContractPdf(pdfContext, record))).toBe("contract_not_completed");
  });
});

describe("emails", () => {
  const gmail = (calls: { to: string; subject: string }[]) => ({
    tokens: async () => ({ access_token: "t", refresh_token: "r", expiry: Date.now() + 60_000, email: "studio@example.com" }) as never,
    fetch: (async (_url: unknown, init?: RequestInit) => {
      const raw = Buffer.from(JSON.parse(String(init?.body)).raw, "base64url").toString("utf8");
      calls.push({ to: raw.match(/^To: (.*)$/m)?.[1] ?? "", subject: raw.match(/^Subject: (.*)$/m)?.[1] ?? "" });
      return new Response(JSON.stringify({ id: `gmail-${calls.length}` }), { status: 200 });
    }) as typeof fetch,
  });
  const message = (kind: "contract" | "reminder" | "signed" | "completed", key = randomUUID()) => ({ kind, idempotency_key: key, subject: "Your photography agreement", message: "Hi Ana,\n\nPlease sign.", confirm_resend: false });

  it("send the contract once per request, issuing the draft first", async () => {
    const calls: { to: string; subject: string }[] = [];
    const email: ContractEmailContext = { db: service, today: TODAY, origin: "http://localhost:3000", gmail: gmail(calls) };
    const record = await draft({ client_email: "studio@example.com" });
    const first = message("contract");
    expect(await sendContractEmail(email, record, first)).toEqual({ outcome: "sent", to: "studio@example.com" });
    expect((await load(record.contract.id)).contract.status).toBe("sent");
    expect(await sendContractEmail(email, await load(record.contract.id), first)).toMatchObject({ outcome: "already_sent" });
    expect(await sendContractEmail(email, await load(record.contract.id), message("contract"))).toMatchObject({ outcome: "confirm_resend" });
    expect(calls).toHaveLength(1);
    expect(await failure(sendContractEmail(email, await load(record.contract.id), message("reminder")))).toBe("contract_blocked");
    expect(await failure(sendContractEmail(email, await load(record.contract.id), message("completed")))).toBe("contract_blocked");
  });

  it("never email a client from a site that is not live, and do not issue the draft either", async () => {
    const calls: { to: string; subject: string }[] = [];
    const email: ContractEmailContext = { db: service, today: TODAY, origin: "http://localhost:3000", gmail: gmail(calls) };
    const record = await draft();
    expect(await failure(sendContractEmail(email, record, message("contract")))).toBe("invoice_email_not_live");
    expect(calls).toEqual([]);
    expect((await load(record.contract.id)).contract.status).toBe("draft");
  });

  it("send a signature confirmation by themselves only when that is switched on", async () => {
    const calls: { to: string; subject: string }[] = [];
    const email: ContractEmailContext = { db: service, today: TODAY, origin: "http://localhost:3000", gmail: gmail(calls) };
    const record = await issued({ client_email: "studio@example.com", countersign_required: false });
    await signAsClient(context, record, signature(record, (await confirmVerification(service, record, await knownCode(record.contract.id, "135790", { email: "studio@example.com" }), TODAY)).grant, { signer_name: "Studio Synthetic" }), EVIDENCE);
    await sendAutomaticConfirmation(email, record.contract.id, "completed");
    expect(calls).toEqual([]);
    await saveContractSettings(service, { ...STUDIO, confirmation_emails_enabled: true });
    await sendAutomaticConfirmation(email, record.contract.id, "completed");
    await sendAutomaticConfirmation(email, record.contract.id, "completed");
    await saveContractSettings(service, STUDIO);
    expect(calls).toHaveLength(1);
    expect(calls[0].to).toBe("studio@example.com");
  });
});

describe("the client's document", () => {
  it("shows the signatures and nothing internal", async () => {
    const record = await issued();
    await clientSigns(record);
    const doc = buildContractDocument(await load(record.contract.id), STUDIO, { name: BUSINESS, contactEmail: "studio@example.com" }, TODAY);
    expect(doc.status).toBe("signature_received");
    expect(doc.signatures.map((entry) => entry.role)).toEqual(["client"]);
    expect(JSON.stringify(doc)).not.toMatch(/grant_hash|code_hash|review_reasons|verification/);
  });
});
