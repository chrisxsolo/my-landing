// "Practice as client": the signed-in photographer rehearsing a practice
// contract as its client, against a real Postgres. The request only asks; the
// server decides from the admin session and the database's practice flag, so a
// real contract can never be signed this way. Synthetic addresses only.

import { execFileSync } from "node:child_process";
import { beforeAll, describe, expect, it } from "vitest";
import { NextRequest } from "next/server";
import { CLIENT, PHOTOGRAPHER, STUDIO, TODAY, issued, load } from "./contractFixtures";
import { resetDb, service } from "./helpers";

process.env.NEXT_PUBLIC_SUPABASE_URL = process.env.SUPABASE_TEST_URL ?? "http://127.0.0.1:54321";
process.env.SUPABASE_SERVICE_ROLE_KEY = process.env.SUPABASE_TEST_SERVICE_KEY ?? "";

import * as declineRoute from "@/app/api/contract/[token]/decline/route";
import * as pdfRoute from "@/app/api/contract/[token]/pdf/route";
import * as signRoute from "@/app/api/contract/[token]/sign/route";
import * as verifyRoute from "@/app/api/contract/[token]/verify/route";
import * as viewedRoute from "@/app/api/contract/[token]/viewed/route";
import { contractLinkPath, resolveContractLink, type ContractViewer } from "@/lib/contracts/clientLink";
import { CLIENT_REHEARSAL_PARAM, CLIENT_REHEARSAL_VALUE, CONTRACTS_TABLE, CONTRACT_TEMPLATES_TABLE, CONTRACT_VERIFICATIONS_TABLE, asksToRehearse, rehearsalQuery } from "@/lib/contracts/constants";
import { issueDraftContract } from "@/lib/contracts/issue";
import { saveContractSettings } from "@/lib/contracts/settings";
import { STARTER_TEMPLATE_BODY, STARTER_TEMPLATE_NAME } from "@/lib/contracts/starterTemplate";
import type { ContractRecord, DirectClientSignInput } from "@/lib/contracts/types";
import { startPracticeContract } from "@/lib/practice/documents";

const OWNER = "owner@example.com";
const SECRET = "integration-admin-session";
const REHEARSING: ContractViewer = { photographer: true, rehearse: true };
/** Someone with only the link who adds the rehearsal request to it. */
const STRANGER_ASKING: ContractViewer = { photographer: false, rehearse: true };

function localDb(sql: string) {
  const url = process.env.SUPABASE_TEST_DB_URL ?? "";
  if (!/@(127\.0\.0\.1|localhost)[:/]/.test(url)) throw new Error("this only ever runs against the local test database");
  execFileSync("psql", [url, "-q", "-v", "ON_ERROR_STOP=1", "-c", sql], { stdio: "pipe" });
}

beforeAll(async () => {
  resetDb();
  localDb(`insert into public.gmail_credentials (id, access_token, expiry_date, email) values (1, 'test-token', 0, '${OWNER}') on conflict (id) do update set email = excluded.email`);
  process.env.CLIENT_LINK_SECRET = "integration-test-secret";
  process.env.ADMIN_SESSION_SECRET = SECRET;
  await saveContractSettings(service, STUDIO);
  const { error } = await service.from(CONTRACT_TEMPLATES_TABLE).insert({ name: STARTER_TEMPLATE_NAME, body: STARTER_TEMPLATE_BODY, service_keys: [], countersign_required: true });
  if (error) throw error;
});

async function practiceDraft(): Promise<ContractRecord> {
  return load((await startPracticeContract(service, TODAY, OWNER, true)).id);
}

async function practiceIssued(): Promise<ContractRecord> {
  const draft = await practiceDraft();
  await issueDraftContract(service, draft, STUDIO, TODAY);
  return load(draft.contract.id);
}

const tokenOf = (record: ContractRecord) => contractLinkPath(record.contract).split("/").pop() as string;

let address = 0;
/** `query` stands in for a hand-built link: it replaces the rehearsal request the page would send. */
type Who = { admin?: boolean; rehearse?: boolean; query?: string };
/** A request to a public contract route, from its own address so one test's tries never slow another's. */
function request(method: "GET" | "POST", who: Who, body: unknown = {}): NextRequest {
  address += 1;
  return new NextRequest(`http://localhost/api/contract/x${who.query ?? rehearsalQuery(who.rehearse === true)}`, {
    method, body: method === "GET" ? undefined : JSON.stringify(body),
    headers: { "content-type": "application/json", "x-forwarded-for": `198.51.100.${address}`, ...(who.admin ? { cookie: `admin_session=${SECRET}` } : {}) },
  });
}
const at = (record: ContractRecord) => ({ params: Promise.resolve({ token: tokenOf(record) }) });
const directSignature = (record: ContractRecord): DirectClientSignInput => ({
  signer_name: record.contract.client_name, method: "typed", signature_text: record.contract.client_name, signature_png: null,
  document_sha256: record.contract.document_sha256 as string, consent: true, intent: true,
});
const sign = (record: ContractRecord, who: Who) => signRoute.POST(request("POST", who, directSignature(record)), at(record));

/** True when a route refused because it was the photographer's preview asking, and for no other reason. */
async function refusedAsPreview(answer: Promise<Response>): Promise<boolean> {
  const response = await answer;
  return response.status === 403 && (await response.json() as { code?: string }).code === "contract_preview";
}

describe("what a contract link opens", () => {
  it("stays the photographer's preview on a practice contract until they ask to practise as the client", async () => {
    const record = await practiceIssued();
    expect(await resolveContractLink(service, tokenOf(record), PHOTOGRAPHER)).toMatchObject({ access: "granted", preview: true, rehearsal: false, canRehearse: true });
    expect(await resolveContractLink(service, tokenOf(record), REHEARSING)).toMatchObject({ access: "granted", preview: false, rehearsal: true, canRehearse: true });
  });

  it("never lets the photographer act as the client of a real contract, whatever the link asks for", async () => {
    const record = await issued();
    expect(await resolveContractLink(service, tokenOf(record), REHEARSING)).toMatchObject({ access: "granted", preview: true, rehearsal: false, canRehearse: false });
  });

  it("gives someone holding only the link the ordinary client page, with or without the request", async () => {
    for (const record of [await practiceIssued(), await issued()]) {
      for (const viewer of [CLIENT, STRANGER_ASKING]) {
        expect(await resolveContractLink(service, tokenOf(record), viewer)).toMatchObject({ access: "granted", preview: false, rehearsal: false, canRehearse: false });
      }
    }
  });

  it("keeps a practice draft a preview that only the photographer can open", async () => {
    const draft = await practiceDraft();
    expect(await resolveContractLink(service, tokenOf(draft), REHEARSING)).toMatchObject({ access: "granted", preview: true, rehearsal: false, canRehearse: false });
    expect((await resolveContractLink(service, tokenOf(draft), STRANGER_ASKING)).access).toBe("denied");
  });

  it("holds a rehearsal to the client's link expiry, which the preview alone is spared", async () => {
    const record = await practiceIssued();
    const later = new Date("2099-01-01");
    expect((await resolveContractLink(service, tokenOf(record), PHOTOGRAPHER, later)).access).toBe("granted");
    expect(await resolveContractLink(service, tokenOf(record), REHEARSING, later)).toEqual({ access: "expired", rehearsal: true });
    expect(await resolveContractLink(service, tokenOf(record), CLIENT, later)).toEqual({ access: "expired", rehearsal: false });
  });

  it("takes the rehearsal request only as the one exact value, given once", () => {
    expect(rehearsalQuery(true)).toBe(`?${CLIENT_REHEARSAL_PARAM}=${CLIENT_REHEARSAL_VALUE}`);
    expect(rehearsalQuery(false)).toBe("");
    expect(asksToRehearse(CLIENT_REHEARSAL_VALUE)).toBe(true);
    expect(asksToRehearse([CLIENT_REHEARSAL_VALUE])).toBe(true);
    for (const other of [undefined, null, "", "1", "true", "Client", "client ", [], [CLIENT_REHEARSAL_VALUE, CLIENT_REHEARSAL_VALUE], [CLIENT_REHEARSAL_VALUE, "x"]]) {
      expect(asksToRehearse(other), JSON.stringify(other)).toBe(false);
    }
  });
});

describe("the signed-in photographer on a practice contract's routes", () => {
  it("is refused every client step from the preview, and told how to practise", async () => {
    const record = await practiceIssued();
    const refused = await sign(record, { admin: true });
    expect(refused.status).toBe(403);
    expect(await refused.json()).toMatchObject({ code: "contract_preview", error: expect.stringContaining("Practice as client") });
    expect(await refusedAsPreview(declineRoute.POST(request("POST", { admin: true }, { reason: "" }), at(record)))).toBe(true);
    expect((await load(record.contract.id)).contract).toMatchObject({ status: "sent", client_signed_at: null });
  });

  it("signs and automatically countersigns once practising as the client, without an email code", async () => {
    const record = await practiceIssued();
    const who = { admin: true, rehearse: true };
    const signed = await sign(record, who);
    expect(signed.status).toBe(200);
    expect(await signed.json()).toEqual({ ok: true, completed: true });
    expect((await sign(record, who)).status).toBe(409);
    const after = await load(record.contract.id);
    expect(after.contract.client_signed_at).not.toBeNull();
    expect(after.contract.completed_at).not.toBeNull();
    expect(after.contract.is_practice).toBe(true);
    expect(after.signatures.map((item) => item.role).sort()).toEqual(["client", "photographer"]);
    const verification = await service.from(CONTRACT_VERIFICATIONS_TABLE).select("id").eq("contract_id", record.contract.id);
    expect(verification.error).toBeNull();
    expect(verification.data).toEqual([]);
  });

  it("can practise declining, and the contract then takes no signature", async () => {
    const record = await practiceIssued();
    const who = { admin: true, rehearse: true };
    expect((await declineRoute.POST(request("POST", who, { reason: "Practising" }), at(record))).status).toBe(200);
    expect((await load(record.contract.id)).contract.status).toBe("declined");
    expect((await sign(record, who)).status).toBe(409);
    expect((await load(record.contract.id)).signatures).toEqual([]);
  });

  it("stays the preview when the rehearsal request is repeated or misspelt on a hand-built link", async () => {
    const record = await practiceIssued();
    for (const query of ["?practice=client&practice=client", "?practice=client&practice=x", "?practice=Client", "?practice=1", "?practise=client"]) {
      expect(await refusedAsPreview(sign(record, { admin: true, query })), query).toBe(true);
      await viewedRoute.POST(request("POST", { admin: true, query }), at(record));
    }
    expect((await load(record.contract.id)).contract.view_count).toBe(0);
  });

  it("counts a view only while practising as the client", async () => {
    const record = await practiceIssued();
    await viewedRoute.POST(request("POST", { admin: true }), at(record));
    expect((await load(record.contract.id)).contract.view_count).toBe(0);
    await viewedRoute.POST(request("POST", { admin: true, rehearse: true }), at(record));
    expect((await load(record.contract.id)).contract.view_count).toBe(1);
  });

  it("is held to the link's expiry while practising, on every route", async () => {
    const record = await practiceIssued();
    const expired = await service.from(CONTRACTS_TABLE).update({ link_expires_at: new Date(Date.now() - 60_000).toISOString() }).eq("id", record.contract.id);
    if (expired.error) throw expired.error;
    const who = { admin: true, rehearse: true };
    expect((await verifyRoute.POST(request("POST", who, { action: "request" }), at(record))).status).toBe(410);
    expect((await sign(record, who)).status).toBe(410);
    expect((await declineRoute.POST(request("POST", who, { reason: "" }), at(record))).status).toBe(410);
    expect((await pdfRoute.GET(request("GET", who), at(record))).status).toBe(410);
    // The preview itself still opens for the photographer.
    expect((await pdfRoute.GET(request("GET", { admin: true }), at(record))).status).toBe(200);
  });
});

describe("a real contract's routes", () => {
  it("refuse the signed-in photographer every client step, even with the rehearsal request forged onto the link", async () => {
    const record = await issued();
    const who = { admin: true, rehearse: true };
    const refused = await sign(record, who);
    expect(refused.status).toBe(403);
    expect(await refused.json()).toMatchObject({ code: "contract_preview", error: expect.not.stringContaining("Practice as client") });
    expect(await refusedAsPreview(declineRoute.POST(request("POST", who, { reason: "" }), at(record)))).toBe(true);
    await viewedRoute.POST(request("POST", who), at(record));
    expect((await load(record.contract.id)).contract).toMatchObject({ status: "sent", client_signed_at: null, view_count: 0, first_viewed_at: null });
  });

  it("still take the client's own signature and view, and ignore the rehearsal request from anyone else", async () => {
    for (const who of [{}, { rehearse: true }]) {
      const record = await issued();
      await viewedRoute.POST(request("POST", who), at(record));
      expect((await load(record.contract.id)).contract.view_count).toBe(1);
      const response = await sign(record, who);
      expect(response.status).toBe(200);
      expect(await response.json()).toEqual({ ok: true, completed: true });
      expect((await load(record.contract.id)).signatures).toHaveLength(2);
    }
  });

  it("retires verification without creating an email challenge or signature", async () => {
    const record = await issued();
    const response = await verifyRoute.POST(request("POST", {}, { action: "request" }), at(record));
    expect(response.status).toBe(410);
    expect(await response.json()).toEqual({ error: "Email codes are no longer needed. Reload the contract to sign directly." });
    expect((await load(record.contract.id)).signatures).toEqual([]);
    const verification = await service.from(CONTRACT_VERIFICATIONS_TABLE).select("id").eq("contract_id", record.contract.id);
    expect(verification.error).toBeNull();
    expect(verification.data).toEqual([]);
  });
});
