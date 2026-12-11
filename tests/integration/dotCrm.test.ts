import { randomUUID } from "node:crypto";
import { execFileSync } from "node:child_process";
import { afterAll, beforeAll, expect, it } from "vitest";
import { service } from "./helpers";
import { prepareCrmDrafts } from "@/lib/dotCrm/prepare";
import { booking, template } from "../unit/dotCrm/fixtures";

const inquiries: number[] = [];
let templateId: string;
beforeAll(async () => {
  const url = new URL(process.env.SUPABASE_TEST_URL ?? "http://127.0.0.1:54321");
  if (!["localhost", "127.0.0.1"].includes(url.hostname)) throw new Error("CRM integration tests require a local database.");
  const result = await service.from("contract_templates").insert({ name: template.name, body: template.body, countersign_required: true }).select("id").single();
  if (result.error) throw result.error;
  templateId = result.data.id;
});
afterAll(async () => {
  if (!templateId) return;
  // Audit rows intentionally have no service_role DELETE grant. Only the local test owner cleans them.
  const dbUrl = process.env.SUPABASE_TEST_DB_URL ?? "postgresql://postgres:postgres@127.0.0.1:54322/postgres";
  if (!["localhost", "127.0.0.1"].includes(new URL(dbUrl).hostname)) throw new Error("Cleanup requires a local database.");
  const ids = inquiries.map((id) => { if (!Number.isSafeInteger(id)) throw new Error("Invalid test inquiry ID"); return id; }).join(",") || "0";
  if (!/^[a-f0-9-]{36}$/.test(templateId)) throw new Error("Invalid test template ID");
  execFileSync("psql", [dbUrl, "-X", "-v", "ON_ERROR_STOP=1", "-c", `begin;
    delete from public.contracts where inquiry_id in (${ids});
    delete from public.invoices where inquiry_id in (${ids});
    delete from public.dot_crm_draft_requests where inquiry_id in (${ids});
    delete from public.inquiries where id in (${ids});
    delete from public.contract_templates where id='${templateId}'; commit;`], { stdio: "pipe" });
});
async function input() {
  const result = await service.from("inquiries").insert({ name: "Synthetic Dot Concurrent", email: booking.client_email, message: "Synthetic local concurrency test" }).select("id").single();
  if (result.error) throw result.error;
  inquiries.push(result.data.id);
  return { ...booking, inquiry_id: result.data.id, template_id: templateId };
}
it("concurrent retries return the same pair of drafts", async () => {
  const details = await input();
  const key = randomUUID();
  const [a, b] = await Promise.all([prepareCrmDrafts(service, key, details, "2027-04-25"), prepareCrmDrafts(service, key, details, "2027-04-25")]);
  expect(a.invoice.id).toBe(b.invoice.id);
  expect(a.contract.id).toBe(b.contract.id);
  expect(a.invoice.status).toBe("draft");
  expect(a.contract.status).toBe("draft");
  const retry = await prepareCrmDrafts(service, key, details, "2027-04-25");
  expect(retry).toMatchObject({ missing_contract_fields: expect.arrayContaining(["CLIENT_ADDRESS", "DELIVERY_TIMELINE"]) });
  expect(a.missing_contract_fields).toEqual(retry.missing_contract_fields);
  expect(b.missing_contract_fields).toEqual(retry.missing_contract_fields);
  const edited = await service.from("contracts").update({ variables: { ...retry.contract.variables, CLIENT_ADDRESS: "Synthetic address", DELIVERY_TIMELINE: "14 days" } }).eq("id", retry.contract.id);
  if (edited.error) throw edited.error;
  const afterReview = await prepareCrmDrafts(service, key, details, "2027-04-25");
  expect(afterReview.missing_contract_fields).toEqual([]);
  expect(afterReview.contract.variables.DELIVERY_TIMELINE).toBe("14 days");
});
it("concurrent distinct requests for one booking cannot create duplicate documents", async () => {
  const details = await input();
  const results = await Promise.allSettled([prepareCrmDrafts(service, randomUUID(), details, "2027-04-25"), prepareCrmDrafts(service, randomUUID(), details, "2027-04-25")]);
  expect(results.filter((result) => result.status === "fulfilled")).toHaveLength(1);
  const failed = results.find((result) => result.status === "rejected");
  expect(failed?.status === "rejected" && failed.reason.code).toBe("crm_existing_documents");
});
