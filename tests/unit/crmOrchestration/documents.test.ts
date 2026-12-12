import type { SupabaseClient } from "@supabase/supabase-js";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { STARTER_TEMPLATE_BODY } from "@/lib/contracts/starterTemplate";
import { assess } from "@/lib/bookingApprovals/evidence";
import { automaticPreflight } from "@/lib/bookingApprovals/store";
import { documentRoles } from "@/lib/crmOrchestration/documents";
import { CONTRACT_ID, SETTINGS, TODAY } from "../contracts/fixtures";

const person = { id: 17, name: "Taylor Synthetic", email: "test@example.org", people: "1", location: "SJSU",
  school: null, session_type: "graduation", session_date: null, created_at: TODAY };
const template = { id: CONTRACT_ID, version: 1, name: "Photography agreement", service_keys: [], archived_at: null,
  body: STARTER_TEMPLATE_BODY, countersign_required: true };
const rows: Record<string, object> = { inquiries: person, contract_templates: template, contract_settings: SETTINGS,
  invoice_settings: { id:1, business_name:"Studio",contact_email:"studio@example.org",contact_phone:"",banner_image_url:"",
    accepted_methods:["zelle"],recipient_name:"Synthetic",zelle_recipient:"studio@example.org",zelle_qr_url:"",
    venmo_username:"",venmo_link:"",venmo_qr_url:"",payment_instructions:"",reference_instructions:"",
    default_tax_rate_bps:0,retainer_due_days:2,reminders_enabled:false } };
// Only database reads are replaced. Pricing, dates, contract rendering and presets are native.
const db = { from(table: string) {
  const single = async () => ({ data: rows[table] ?? null, error: null });
  const query = Object.assign(Promise.resolve({ data: table === "contract_templates" ? [template] : [], error: null }), {
    eq: () => query, select: () => query, is: () => query, order: () => query, ilike: () => query, neq: () => query,
    limit: () => query, lt: () => query, gt: () => query, gte: () => query, in: () => query, maybeSingle: single, single,
  });
  return query;
} } as unknown as SupabaseClient;
function review(offer = "60-minute graduation session at SJSU on May 5, 2028 at 3:30 pm PT with an extra outfit. Total $575.") {
  const source = assess([offer, "Yes!"].map((body, i) => ({ body, at: TODAY + "T13:0" + i + ":00Z",
    direction: i ? "client" : "photographer", id: "a" + i, threadId: "abc", truncated: false })));
  return automaticPreflight({ db, today: TODAY }, person, null, { ...source, email: person.email,
    account: "studio@example.org", cursor: "123", hash: "a".repeat(64) });
}
beforeEach(() => {
  for (const key of ["BOOKING_APPROVALS","BOOKING_AUTO_PREPARE","BOOKING_GALLERIES"]) vi.stubEnv(key,"true");
  vi.stubEnv("BOOKING_SHADOW","false");
});
afterEach(() => vi.unstubAllEnvs());

it("uses one native SJSU quote, schedule, contract and private gallery", async () => {
  const payload = documentRoles(await review(), person);
  expect(payload.total).toBe(57500);
  expect(payload.review.invoice.schedule.map(line => line.amount_cents)).toEqual([28750,28750]);
  expect(payload.review.contract.variables).toMatchObject({ SESSION_LOCATION:"SJSU", TOTAL_FEE:"$575.00", RETAINER:"$287.50" });
  expect(payload.gallery).toMatchObject({ privacy:"client_only", expires_at:null });
});
it("blocks mismatched identities, public galleries and a negotiated amount", async () => {
  const payload = await review();
  const contract = { ...payload.review.contract, client_email: "other@example.org" };
  expect(() => documentRoles({ ...payload, review: { ...payload.review, contract } },person)).toThrow(/contract/i);
  expect(() => documentRoles(payload,{ ...person, id:11 })).toThrow(/invoice/i);
  expect(() => documentRoles({ ...payload, gallery:{ ...payload.gallery, privacy:"public" as never } },person)).toThrow(/private/i);
  await expect(review("60-minute graduation session at SJSU on May 5, 2028 at 3:30 pm PT. Total $400.")).rejects.toThrow(/quote/i);
});
