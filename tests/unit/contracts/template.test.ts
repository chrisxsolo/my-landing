// The agreement is the photographer's own wording. These tests hold the
// starter template to the text he pasted, word for word, and check that
// filling a contract never loses, invents or hides anything.

import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { STARTER_TEMPLATE_ADDED_FIELDS, STARTER_TEMPLATE_BODY } from "@/lib/contracts/starterTemplate";
import { clauseLead, contractBlocks, fieldsIn, normalizeContractText, renderContractText } from "@/lib/contracts/template";
import { CONTRACT_FIELD_KEYS } from "@/lib/contracts/variables";

const PASTED = readFileSync(path.resolve(__dirname, "../../fixtures/contracts/portrait-agreement.pasted.txt"), "utf8");
const words = (text: string) => text.replace(/\s+/g, " ").trim();

describe("the starter template", () => {
  it("is the pasted agreement with nothing changed but six fields in its blanks", () => {
    const withoutAdded = STARTER_TEMPLATE_ADDED_FIELDS.reduce((text, key) => text.split(`[${key}]`).join(""), STARTER_TEMPLATE_BODY);
    // Compared without whitespace: a removed field leaves a space the paste did not have.
    const squeeze = (text: string) => text.replace(/\s+/g, "");
    expect(squeeze(withoutAdded)).toBe(squeeze(PASTED));
  });

  it("keeps every bracket field the paste had, and its literal wording", () => {
    for (const key of ["SESSION_TYPE", "SESSION_DATE", "SESSION_TIME", "SESSION_LOCATION", "DESCRIPTION_OF_SERVICES", "TOTAL_FEE", "RETAINER", "FINAL_DATE", "REMAINING", "COUNTY"]) {
      expect(fieldsIn(PASTED), key).toContain(key);
      expect(fieldsIn(STARTER_TEMPLATE_BODY), key).toContain(key);
    }
    expect(STARTER_TEMPLATE_BODY).toContain("[5 days]");
    expect(fieldsIn(STARTER_TEMPLATE_BODY)).not.toContain("5 days");
  });

  it("uses only fields this system fills", () => {
    const unknown = fieldsIn(STARTER_TEMPLATE_BODY).filter((key) => !CONTRACT_FIELD_KEYS.includes(key));
    expect(unknown).toEqual([]);
  });

  it("names no county of its own", () => {
    expect(STARTER_TEMPLATE_BODY).not.toMatch(/Santa Clara|San Francisco|Alameda|San Mateo/);
    expect(STARTER_TEMPLATE_BODY).toContain("[COUNTY]");
  });
});

describe("filling a contract", () => {
  const body = "Agreement\n\n1. Session\n1.1 Date. The session is on [SESSION_DATE] in [COUNTY].\n* [DESCRIPTION_OF_SERVICES]\nDue within [5 days]. See [MYSTERY_FIELD].";

  it("fills what it has and reports what it does not", () => {
    const rendered = renderContractText(body, { SESSION_DATE: "May 16, 2027", DESCRIPTION_OF_SERVICES: "One hour\nForty images" }, CONTRACT_FIELD_KEYS);
    expect(rendered.text).toContain("The session is on May 16, 2027 in [COUNTY].");
    expect(rendered.missing).toEqual(["COUNTY"]);
    expect(rendered.unknown).toEqual(["MYSTERY_FIELD"]);
    expect(rendered.text).toContain("Due within [5 days].");
  });

  it("turns a value on several lines into one bullet per line", () => {
    const rendered = renderContractText(body, { DESCRIPTION_OF_SERVICES: "One hour\nForty images" }, CONTRACT_FIELD_KEYS);
    expect(rendered.text).toContain("* One hour\n* Forty images");
  });

  it("never expands a field marker that arrives inside a value", () => {
    const rendered = renderContractText("Title\n[SESSION_LOCATION] in [COUNTY]", { SESSION_LOCATION: "[COUNTY]", COUNTY: "Marin County" }, CONTRACT_FIELD_KEYS);
    expect(rendered.text).toBe("Title\n[COUNTY] in Marin County");
  });

  it("writes one spelling of the text, so the fingerprint is stable", () => {
    expect(normalizeContractText("A  \r\nB\u0000\r\n\r\n\r\n\r\nC  ")).toBe("A\nB\n\nC");
    const once = renderContractText(body, {}, CONTRACT_FIELD_KEYS).text;
    expect(normalizeContractText(once)).toBe(once);
  });
});

describe("reading the text's shape", () => {
  it("finds the title, headings, clauses, bullets and paragraphs of the agreement", () => {
    const blocks = contractBlocks(STARTER_TEMPLATE_BODY);
    expect(blocks[0]).toEqual({ kind: "title", text: "Portrait Photography Services Agreement" });
    const headings = blocks.filter((block) => block.kind === "heading");
    // The pasted agreement has no section 9; it is not renumbered here.
    expect(headings.map((block) => (block.kind === "heading" ? block.number : ""))).toEqual(["1", "2", "3", "4", "5", "6", "7", "8", "10"]);
    expect(blocks.some((block) => block.kind === "clause" && block.number === "6.2")).toBe(true);
    expect(blocks.some((block) => block.kind === "bullet")).toBe(true);
    expect(words(blocks.map((block) => block.text).join(" ")).length).toBeGreaterThan(8000);
  });

  it("takes a clause's lead-in without swallowing a sentence", () => {
    expect(clauseLead("Services. Subject to the terms")).toEqual({ lead: "Services.", rest: "Subject to the terms" });
    expect(clauseLead("the photographer will arrive")).toEqual({ lead: "", rest: "the photographer will arrive" });
  });
});
