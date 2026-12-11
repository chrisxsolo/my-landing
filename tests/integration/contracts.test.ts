// Native contracts against a real Postgres: what is frozen once a contract
// is sent, what can never be changed afterwards, and who can reach it are
// rules of the database, and are tested here. Synthetic clients only.

import { beforeAll, describe, expect, it } from "vitest";
import { CLIENT, PHOTOGRAPHER, STUDIO, TODAY, VARIABLES, clientSigns, draft, failure, fields, issued, load } from "./contractFixtures";
import { anon, resetDb, service } from "./helpers";
import { contractLinkPath, resolveContractLink } from "@/lib/contracts/clientLink";
import { CONTRACTS_TABLE, CONTRACT_EVENTS_TABLE, CONTRACT_PDF_BUCKET, CONTRACT_SIGNATURES_TABLE, CONTRACT_VERIFICATIONS_TABLE } from "@/lib/contracts/constants";
import { createReplacementContract } from "@/lib/contracts/create";
import { sha256Hex } from "@/lib/contracts/integrity";
import { issueDraftContract } from "@/lib/contracts/issue";
import { loadContractSettings, saveContractSettings } from "@/lib/contracts/settings";
import { STARTER_TEMPLATE_BODY, STARTER_TEMPLATE_NAME } from "@/lib/contracts/starterTemplate";
import { deleteContractDocument, loadContractEvents, loadContractRecord, recordContractView, rotateContractLink, saveContract } from "@/lib/contracts/store";
import { createTemplate, listTemplateVersions, listTemplates, setTemplateArchived, templateForService, updateTemplate } from "@/lib/contracts/templates";
import type { ContractRecord } from "@/lib/contracts/types";

beforeAll(async () => {
  resetDb();
  process.env.CLIENT_LINK_SECRET = "integration-test-secret";
  await saveContractSettings(service, STUDIO);
});

describe("settings and templates", () => {
  it("start with confirmations and reminders off", async () => {
    expect(await loadContractSettings(service)).toMatchObject({ confirmation_emails_enabled: false, reminders_enabled: false });
  });

  it("seed the photographer's own agreement once, and keep the earlier wording of an edit", async () => {
    const [starter] = await listTemplates(service);
    expect(starter).toMatchObject({ name: STARTER_TEMPLATE_NAME, body: STARTER_TEMPLATE_BODY, version: 1, countersign_required: true });
    expect(await listTemplates(service)).toHaveLength(1);

    const copy = await createTemplate(service, { name: "Synthetic template", service_keys: ["engagement"], body: "Title\n\n1. One\n1.1 First. Words.", countersign_required: false });
    const edited = await updateTemplate(service, copy.id, 1, { name: "Synthetic template", service_keys: ["engagement"], body: "Title\n\n1. One\n1.1 First. Other words.", countersign_required: false });
    expect(edited.version).toBe(2);
    expect((await listTemplateVersions(service, copy.id)).map((version) => [version.version, version.body.includes("Other")])).toEqual([[1, false]]);
    expect((await listTemplates(service)).find((template) => template.id === copy.id)?.body).toContain("Other words");
    expect(await failure(updateTemplate(service, copy.id, 1, { name: "Stale", service_keys: [], body: "x", countersign_required: false }))).toBe("contract_template_conflict");

    const all = await listTemplates(service);
    expect(templateForService(all, "engagement")?.id).toBe(copy.id);
    await setTemplateArchived(service, copy.id, true);
    expect(templateForService(await listTemplates(service), "engagement")?.id).toBe(starter.id);
  });
});

describe("drafts", () => {
  it("are numbered, saved by revision, and deletable", async () => {
    const record = await draft();
    expect(record.contract).toMatchObject({ status: "draft", revision: 1, document_text: null, document_sha256: null });
    expect(record.contract.contract_number).toBeGreaterThanOrEqual(3001);
    const again = await saveContract(service, record.contract.id, 1, fields({ client_name: "Ana S. Synthetic" }));
    expect(again.revision).toBe(2);
    expect(await failure(saveContract(service, record.contract.id, 1, fields()))).toBe("contract_conflict");
    await deleteContractDocument(service, record.contract.id);
    expect(await loadContractRecord(service, record.contract.id)).toBeNull();
  });

  it("open only for the signed-in photographer", async () => {
    const record = await draft();
    const token = contractLinkPath(record.contract).split("/").pop() as string;
    expect((await resolveContractLink(service, token, CLIENT)).access).toBe("denied");
    expect(await resolveContractLink(service, token, PHOTOGRAPHER)).toMatchObject({ access: "granted", preview: true });
  });
});

describe("issuing", () => {
  it("freezes the text with the fingerprint both sides compute", async () => {
    const record = await issued();
    const { contract } = record;
    expect(contract.status).toBe("sent");
    expect(contract.document_sha256).toBe(sha256Hex(contract.document_text as string));
    expect(contract.document_text).toContain("governed by the laws of Santa Clara County");
    expect(contract.document_text).toContain("Ana Synthetic");
    expect(contract.document_text).not.toMatch(/\[[A-Z][A-Z0-9_]*\]/);
    expect(contract.document_text).toContain("[5 days]");
    expect((await loadContractEvents(service, contract.id)).map((event) => event.kind)).toContain("issued");
  });

  it("is refused while a field is empty, a review item is open or the text is missing", async () => {
    const noCounty = Object.fromEntries(Object.entries(VARIABLES).filter(([key]) => key !== "COUNTY"));
    expect(await failure(issueDraftContract(service, await draft({ variables: noCounty }), STUDIO, TODAY))).toBe("contract_blocked");
    expect(await failure(issueDraftContract(service, await draft({ review_reasons: ["The time is not confirmed."] }), STUDIO, TODAY))).toBe("contract_blocked");
    expect(await failure(issueDraftContract(service, await draft(), { ...STUDIO, photographer_name: "" }, TODAY))).toBe("contract_blocked");
  });

  it("is refused by the database itself, whatever the application sent", async () => {
    const issue = (record: ContractRecord, text: string) => service.rpc("issue_contract", { p_id: record.contract.id, p_expected_revision: 1, p_document_text: text, p_link_days: 365, p_actor: "test" });
    const filler = "Words of the agreement. ".repeat(20);
    expect((await issue(await draft(), `${filler} in [COUNTY]`)).error?.message).toContain("contract_unfilled_fields");
    expect((await issue(await draft(), "Too short")).error?.message).toContain("contract_no_text");
    expect((await issue(await draft({ review_reasons: ["Open"] }), filler)).error?.message).toContain("contract_needs_review");
    expect((await issue(await draft({ client_email: "nope" }), filler)).error?.message).toContain("contract_missing_client_email");
  });

  it("locks the terms: nothing about an issued contract can be rewritten", async () => {
    const record = await issued();
    const id = record.contract.id;
    expect(await failure(saveContract(service, id, record.contract.revision, fields({ client_name: "Someone Else" })))).toBe("contract_terms_locked");
    for (const change of [
      { document_text: "Different terms." }, { document_sha256: "0".repeat(64) }, { client_email: "attacker@example.com" }, { client_name: "X Y" },
      { contract_number: 1 }, { countersign_required: false }, { status: "draft" }, { body: "x" }, { variables: {} }, { sent_at: null },
    ]) {
      const { error } = await service.from(CONTRACTS_TABLE).update(change).eq("id", id);
      expect(error?.message, JSON.stringify(change)).toContain("contract_terms_locked");
    }
    const { error } = await service.from(CONTRACTS_TABLE).delete().eq("id", id);
    expect(error?.message).toContain("contract_issued_cannot_be_deleted");
    expect((await load(id)).contract.document_sha256).toBe(record.contract.document_sha256);
  });
});

describe("the record", () => {
  it("keeps signatures and history append-only, even for the service role", async () => {
    const record = await issued();
    await clientSigns(record);
    const id = record.contract.id;
    const edits = await Promise.all([
      service.from(CONTRACT_SIGNATURES_TABLE).update({ signer_name: "Someone Else" }).eq("contract_id", id).select("id"),
      service.from(CONTRACT_SIGNATURES_TABLE).delete().eq("contract_id", id).select("id"),
      service.from(CONTRACT_EVENTS_TABLE).update({ kind: "nothing_happened" }).eq("contract_id", id).select("id"),
      service.from(CONTRACT_EVENTS_TABLE).delete().eq("contract_id", id).select("id"),
    ]);
    for (const edit of edits) expect(edit.error, JSON.stringify(edit.data)).not.toBeNull();
    const after = await load(id);
    expect(after.signatures[0].signer_name).toBe("Ana Synthetic");
    for (const change of [{ client_signed_at: null }, { client_signed_at: new Date().toISOString() }, { completed_at: new Date().toISOString() }]) {
      expect((await service.from(CONTRACTS_TABLE).update(change).eq("id", id)).error, JSON.stringify(change)).not.toBeNull();
    }
    expect((await service.from(CONTRACTS_TABLE).delete().eq("id", id)).error).not.toBeNull();
  });

  it("is closed to the public key entirely", async () => {
    const record = await issued();
    for (const table of [CONTRACTS_TABLE, CONTRACT_SIGNATURES_TABLE, CONTRACT_EVENTS_TABLE, CONTRACT_VERIFICATIONS_TABLE, "contract_templates", "contract_settings", "contract_emails"]) {
      const read = await anon.from(table).select("*").limit(1);
      expect(read.data ?? [], table).toEqual([]);
    }
    expect((await anon.rpc("sign_contract", { p_contract_id: record.contract.id })).error).not.toBeNull();
    expect((await anon.rpc("issue_contract", { p_id: record.contract.id, p_expected_revision: 1, p_document_text: "x", p_link_days: 1, p_actor: "anon" })).error).not.toBeNull();
    expect((await anon.storage.from(CONTRACT_PDF_BUCKET).list()).data ?? []).toEqual([]);
  });

  it("counts a client's views without changing anything else", async () => {
    const record = await issued();
    await recordContractView(service, record.contract.id, "203.0.113.7");
    await recordContractView(service, record.contract.id, "203.0.113.7");
    const viewed = (await load(record.contract.id)).contract;
    expect(viewed.view_count).toBe(2);
    expect(viewed.first_viewed_at).not.toBeNull();
    expect(viewed.client_signed_at).toBeNull();
    expect(viewed.document_sha256).toBe(record.contract.document_sha256);
  });
});

describe("links", () => {
  it("open one contract only, and stop working when replaced", async () => {
    const [first, second] = [await issued(), await issued()];
    const token = contractLinkPath(first.contract).split("/").pop() as string;
    const opened = await resolveContractLink(service, token, CLIENT);
    expect(opened.access === "granted" && opened.record.contract.id).toBe(first.contract.id);
    // The same signature moved onto another contract's id opens nothing.
    const secondToken = contractLinkPath(second.contract).split("/").pop() as string;
    const forged = `${secondToken.slice(0, secondToken.length - 20)}${token.slice(-20)}`;
    expect((await resolveContractLink(service, forged, CLIENT)).access).toBe("denied");

    await rotateContractLink(service, first.contract.id);
    expect((await resolveContractLink(service, token, CLIENT)).access).toBe("denied");
    const fresh = contractLinkPath((await load(first.contract.id)).contract).split("/").pop() as string;
    expect((await resolveContractLink(service, fresh, CLIENT)).access).toBe("granted");
    expect((await resolveContractLink(service, fresh, CLIENT, new Date("2099-01-01"))).access).toBe("expired");
  });
});

describe("amendments", () => {
  it("replace a contract with a new version and keep the original as it was signed", async () => {
    const original = await issued({ countersign_required: false });
    await clientSigns(original);
    const signedOriginal = await load(original.contract.id);
    const replacement = await createReplacementContract(service, signedOriginal);
    const next = await load(replacement.id);
    expect(next.contract).toMatchObject({ status: "draft", supersedes_id: original.contract.id, client_email: "ana@example.com" });
    // Until the new version is sent, the original stands.
    expect((await load(original.contract.id)).contract.superseded_by_id).toBeNull();

    await issueDraftContract(service, next, STUDIO, TODAY);
    const kept = await load(original.contract.id);
    expect(kept.contract.superseded_by_id).toBe(replacement.id);
    expect(kept.contract.document_text).toBe(signedOriginal.contract.document_text);
    expect(kept.contract.document_sha256).toBe(signedOriginal.contract.document_sha256);
    expect(kept.signatures).toHaveLength(1);
    expect(kept.contract.completed_at).toBe(signedOriginal.contract.completed_at);
  });
});

