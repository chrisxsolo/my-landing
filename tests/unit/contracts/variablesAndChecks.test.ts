// A contract's values come from the same booking and invoice data as the
// invoice, and a contract cannot go out with a blank, an unresolved county,
// an open review item or a total that disagrees with its invoice.

import { describe, expect, it } from "vitest";
import { checkContract } from "@/lib/contracts/checks";
import { contractServicesFor } from "@/lib/contracts/serviceDescription";
import { awaitingCountersignature, clientCanSign, clientContractStatus, contractDisplayStatus } from "@/lib/contracts/status";
import { contractValues, countyLabel, sessionTypeLabel, variablesFromDraft, variablesFromInvoice } from "@/lib/contracts/variables";
import { buildInvoiceDraft } from "@/lib/invoiceDraft/build";
import { NO_FACTS, type InvoiceInquiry, type SessionFacts } from "@/lib/invoiceDraft/types";
import type { InvoiceRecord } from "@/lib/invoices/types";
import { contractRow, SETTINGS, TODAY, VARIABLES } from "./fixtures";

const email = (facts: Partial<SessionFacts>): SessionFacts => ({ ...NO_FACTS, source: "email", date_status: "confirmed", total_status: "confirmed", ...facts });
const engaged: InvoiceInquiry = {
  id: 9001, name: "Synthetic Client", email: "Synthetic.Client@example.com", school: null, location: "Pier 7",
  people: "2", session_type: "Engagement", message: "Engagement photos at Pier 7.", date_in_mind: "June 12",
};

describe("values from the booking", () => {
  const facts = email({ location: "Pier 7", date: "2027-06-12" });
  const draft = buildInvoiceDraft(engaged, facts);
  const { variables, reviewReasons } = variablesFromDraft(draft, contractServicesFor(engaged, facts), "Engagement Session");

  it("takes the session, place and county the resolver settled", () => {
    expect(variables).toMatchObject({
      SESSION_TYPE: "Engagement", SESSION_DATE: "June 12, 2027", FINAL_DATE: "June 12, 2027", SESSION_LOCATION: "Pier 7, San Francisco",
      CITY: "San Francisco", COUNTY: "San Francisco County", CLIENT_ADDRESS: "synthetic.client@example.com",
    });
  });

  it("states the same money the invoice would", () => {
    expect(variables.TOTAL_FEE).toBe("$650.00");
    expect(variables.RETAINER).toBe("$325.00");
    expect(variables.REMAINING).toBe("$325.00");
    expect(variables.DESCRIPTION_OF_SERVICES.length).toBeGreaterThan(10);
  });

  it("asks for review when the time was never confirmed by the client", () => {
    expect(reviewReasons.some((reason) => /time/i.test(reason))).toBe(true);
  });

  it("leaves the county empty, and says so, when the place is not known", () => {
    const unknown = variablesFromDraft(buildInvoiceDraft({ ...engaged, location: null, message: "Engagement photos." }, NO_FACTS), null, "Engagement Session");
    expect(unknown.variables.COUNTY).toBe("");
    expect(unknown.reviewReasons.length).toBeGreaterThan(0);
    expect(unknown.reviewReasons).toContain("No description of services could be suggested. Write it by hand.");
  });

  it("writes a county once, however it arrives", () => {
    expect([countyLabel("Marin"), countyLabel("Marin County"), countyLabel(" marin county county "), countyLabel(null)]).toEqual(["Marin County", "Marin County", "marin County", ""]);
    expect([sessionTypeLabel("Graduation Session"), sessionTypeLabel("Engagement photography"), sessionTypeLabel("Senior portraits")]).toEqual(["Graduation", "Engagement", "Senior portraits"]);
  });
});

describe("values from the invoice", () => {
  const invoice = {
    invoice: { service_label: "Graduation Session", session_date: "2027-05-16", session_time: "", location: "San José State University", city: "San Jose", county: "Santa Clara", total_cents: 47000 },
    items: [
      { kind: "package", name: "Graduation session", quantity: 1, unit_cents: 42500 },
      { kind: "travel", name: "Travel", quantity: 1, unit_cents: 2500 },
      { kind: "add_on", name: "Extra outfit", quantity: 2, unit_cents: 1000 },
    ],
    schedule: [{ kind: "retainer", amount_cents: 23500, due_date: "2027-03-12" }, { kind: "balance", amount_cents: 23500, due_date: "2027-05-16" }],
  } as unknown as InvoiceRecord;

  it("states the invoice's own total, split and due dates", () => {
    expect(variablesFromInvoice(invoice)).toEqual({
      SESSION_TYPE: "Graduation", SESSION_DATE: "May 16, 2027", SESSION_LOCATION: "San José State University", CITY: "San Jose", COUNTY: "Santa Clara County",
      ADD_ONS: "Extra outfit × 2", TOTAL_FEE: "$470.00", TRAVEL_FEE: "$25.00", RETAINER: "$235.00", RETAINER_DUE_DATE: "March 12, 2027",
      REMAINING: "$235.00", FINAL_DATE: "May 16, 2027",
    });
  });

  it("never blanks a booking value with an empty invoice field", () => {
    expect(variablesFromInvoice(invoice)).not.toHaveProperty("SESSION_TIME");
  });
});

describe("the parties", () => {
  it("come from the contract and the settings, never from a typed-over value", () => {
    const values = contractValues(contractRow({ variables: { ...VARIABLES, CLIENT_NAME: "Someone Else", PHOTOGRAPHER_NAME: "Impostor" } }), SETTINGS, TODAY);
    expect(values).toMatchObject({ CLIENT_NAME: "Ana Synthetic", CLIENT_EMAIL: "ana@example.com", PHOTOGRAPHER_NAME: "Synthetic Photographer", CONTRACT_NUMBER: "3001", EFFECTIVE_DATE: "March 10, 2027" });
  });
});

describe("what stops a contract going out", () => {
  it("passes a complete contract", () => {
    const check = checkContract(contractRow(), SETTINGS, TODAY);
    expect(check.blockers).toEqual([]);
    expect(check.rendered.text).not.toMatch(/\[[A-Z_]+\]/);
    expect(check.rendered.text).toContain("governed by the laws of Santa Clara County");
  });

  it("blocks an unresolved county rather than assuming one", () => {
    const rest = Object.fromEntries(Object.entries(VARIABLES).filter(([key]) => key !== "COUNTY"));
    const check = checkContract(contractRow({ variables: rest }), SETTINGS, TODAY);
    expect(check.blockers.some((problem) => problem.includes("[COUNTY]"))).toBe(true);
    expect(check.rendered.text).toContain("[COUNTY]");
  });

  it("blocks until the photographer's own details are in Contract settings", () => {
    const check = checkContract(contractRow(), { ...SETTINGS, photographer_name: "", photographer_email: "" }, TODAY);
    expect(check.blockers.filter((problem) => problem.includes("Contract settings"))).toHaveLength(2);
  });

  it("checks automatic signature identity even when a custom template has no photographer fields", () => {
    const contract = contractRow({ body: "The client and photographer agree to the photography services described in this agreement. ".repeat(3) });
    const missing = checkContract(contract, { ...SETTINGS, photographer_name: "", photographer_email: " " }, TODAY);
    expect(missing.blockers.filter((problem) => problem.includes("Contract settings"))).toHaveLength(2);
    const shortName = checkContract(contract, { ...SETTINGS, photographer_name: "A" }, TODAY);
    expect(shortName.blockers).toEqual(["Photographer name must have at least two characters. Update it in Contract settings."]);
  });

  it("allows a custom contract without photographer identity when no countersignature is required", () => {
    const contract = contractRow({ countersign_required: false, body: "The client agrees to the photography services described in this agreement. ".repeat(3) });
    expect(checkContract(contract, { ...SETTINGS, photographer_name: "", photographer_email: "" }, TODAY).blockers).toEqual([]);
  });

  it("blocks open review items, a missing client email, a passed deadline and a field it cannot fill", () => {
    const check = checkContract(contractRow({ review_reasons: ["The session time was not confirmed."], client_email: "not-an-email", sign_by: "2027-03-01", body: `${contractRow().body}\n[SECRET_CLAUSE]` }), SETTINGS, TODAY);
    expect(check.blockers).toEqual(expect.arrayContaining([
      "Resolve the items marked for review.", "The contract has no usable client email address.", "The sign-by date has already passed.",
      "[SECRET_CLAUSE] is not a field this system fills. Replace it with the words it stands for.",
    ]));
  });

  it("blocks a total that disagrees with the linked invoice, and ignores a void invoice", () => {
    const invoice = { invoice_number: 2007, total_cents: 47000, status: "sent" } as const;
    expect(checkContract(contractRow(), SETTINGS, TODAY, invoice).blockers[0]).toContain("Invoice #2007 totals $470.00");
    expect(checkContract(contractRow({ variables: { ...VARIABLES, TOTAL_FEE: "$470.00" } }), SETTINGS, TODAY, invoice).blockers).toEqual([]);
    expect(checkContract(contractRow(), SETTINGS, TODAY, { ...invoice, status: "void" }).blockers).toEqual([]);
  });

  it("warns when the client's address is only their email", () => {
    const check = checkContract(contractRow({ variables: { ...VARIABLES, CLIENT_ADDRESS: "Ana@Example.com" } }), SETTINGS, TODAY);
    expect(check.blockers).toEqual([]);
    expect(check.warnings[0]).toContain("contact address is their email");
  });

  it("shows an issued contract as it was frozen, whatever the draft fields say now", () => {
    const check = checkContract(contractRow({ status: "sent", document_text: "Frozen text", variables: {} }), SETTINGS, TODAY);
    expect(check).toEqual({ blockers: [], warnings: [], rendered: { text: "Frozen text", missing: [], unknown: [] } });
  });
});

describe("status", () => {
  const sent = { status: "sent" as const, sent_at: "2027-03-10T18:00:00Z" };

  it("reads every standing from the stored facts", () => {
    const display = (over: Parameters<typeof contractRow>[0]) => contractDisplayStatus(contractRow(over), TODAY);
    expect(display({})).toBe("draft");
    expect(display(sent)).toBe("sent");
    expect(display({ ...sent, first_viewed_at: "2027-03-10T19:00:00Z" })).toBe("viewed");
    expect(display({ ...sent, client_signed_at: "2027-03-10T19:00:00Z" })).toBe("partially_signed");
    expect(display({ ...sent, client_signed_at: "2027-03-10T19:00:00Z", completed_at: "2027-03-10T20:00:00Z" })).toBe("signed");
    expect(display({ ...sent, sign_by: "2027-03-09" })).toBe("expired");
    expect(display({ status: "declined" })).toBe("declined");
    expect(display({ status: "void" })).toBe("void");
    expect(display({ ...sent, superseded_by_id: "55555555-5555-4555-8555-555555555555" })).toBe("superseded");
  });

  it("keeps a signed contract signed after its sign-by date", () => {
    expect(contractDisplayStatus(contractRow({ ...sent, sign_by: "2027-03-09", client_signed_at: "2027-03-08T19:00:00Z", completed_at: "2027-03-08T20:00:00Z" }), TODAY)).toBe("signed");
  });

  it("lets a client sign only an open contract", () => {
    expect(clientCanSign(contractRow(sent), TODAY)).toBe(true);
    for (const over of [{}, { ...sent, client_signed_at: "2027-03-10T19:00:00Z" }, { ...sent, sign_by: "2027-03-09" }, { status: "void" as const }, { status: "declined" as const }, { ...sent, superseded_by_id: "x" }]) {
      expect(clientCanSign(contractRow(over), TODAY), JSON.stringify(over)).toBe(false);
    }
    expect(clientContractStatus(contractRow({ ...sent, superseded_by_id: "x" }), TODAY)).toBe("replaced");
  });

  it("asks for the photographer's signature only after the client's, and only when the contract wants one", () => {
    expect(awaitingCountersignature(contractRow(sent))).toBe(false);
    expect(awaitingCountersignature(contractRow({ ...sent, client_signed_at: "2027-03-10T19:00:00Z" }))).toBe(true);
    expect(awaitingCountersignature(contractRow({ ...sent, client_signed_at: "2027-03-10T19:00:00Z", countersign_required: false }))).toBe(false);
    expect(awaitingCountersignature(contractRow({ ...sent, client_signed_at: "2027-03-10T19:00:00Z", completed_at: "2027-03-10T20:00:00Z" }))).toBe(false);
  });
});
