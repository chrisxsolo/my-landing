import { expect, it } from "vitest";
import { buildCrmDrafts } from "@/lib/dotCrm/content";
import { booking, inquiry, studio, template } from "./fixtures";

it("uses confirmed details for both documents without rewriting the contract", () => {
  const result = buildCrmDrafts(booking, inquiry, template, studio, "2027-04-25");
  expect(result.contract.body).toBe(template.body);
  expect(result.invoice.fields.session_time).toBe(result.contract.variables.SESSION_TIME);
  expect(result.contract.variables).toMatchObject({ TOTAL_FEE: "$425.00", RETAINER: "$212.50", REMAINING: "$212.50", SESSION_LOCATION: booking.location });
  expect(result.invoice.fields.client_session_id).toBeNull();
  expect(result.invoice.fields.review_reasons).not.toHaveLength(0);
  expect(result.contract.review_reasons).not.toHaveLength(0);
  expect(result.missing_contract_fields).toEqual(expect.arrayContaining(["CLIENT_ADDRESS", "DELIVERY_TIMELINE"]));
});
it("does not invent a retainer for a full balance payment", () => {
  const input = { ...booking, schedule: [{ kind: "balance" as const, label: "Full payment", due_date: "2027-05-16", amount_cents: 42500 }] };
  const result = buildCrmDrafts(input, inquiry, template, studio, "2027-04-25");
  expect(result.contract.variables.RETAINER).toBe("$0.00");
  expect(result.contract.variables.REMAINING).toBe("$425.00");
});
