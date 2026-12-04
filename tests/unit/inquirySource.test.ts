// The "How did you find me?" answer: what the form may send, what gets stored,
// and how it reads in the CRM. Also guards the two places the option keys live
// (lib/inquirySource.ts and the CHECK constraint) against drifting apart.
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import {
  INQUIRY_SOURCE_DETAIL_MAX,
  INQUIRY_SOURCE_OPTIONS,
  formatSelfReportedSource,
  readSelfReportedSource,
} from "@/lib/inquirySource";

describe("readSelfReportedSource", () => {
  it("treats a missing, blank or unknown answer as not answered", () => {
    for (const value of [undefined, null, "", "  ", "facebook", 7, { key: "instagram" }]) {
      expect(readSelfReportedSource(value, "ignored")).toEqual({ source: null, detail: null });
    }
  });

  it("keeps an offered option", () => {
    expect(readSelfReportedSource("instagram", "")).toEqual({ source: "instagram", detail: null });
  });

  it("keeps the detail only alongside Other", () => {
    expect(readSelfReportedSource("other", "  a flyer at the library ")).toEqual({
      source: "other", detail: "a flyer at the library",
    });
    expect(readSelfReportedSource("other", "   ")).toEqual({ source: "other", detail: null });
    expect(readSelfReportedSource("other", undefined)).toEqual({ source: "other", detail: null });
    expect(readSelfReportedSource("tiktok", "left over from Other")).toEqual({ source: "tiktok", detail: null });
  });

  it("shortens an over-long detail instead of rejecting the inquiry", () => {
    const { detail } = readSelfReportedSource("other", "x".repeat(INQUIRY_SOURCE_DETAIL_MAX + 50));
    expect(detail).toHaveLength(INQUIRY_SOURCE_DETAIL_MAX);
  });
});

describe("formatSelfReportedSource", () => {
  it("returns null for unanswered and unknown values, never a guess", () => {
    expect(formatSelfReportedSource(null)).toBeNull();
    expect(formatSelfReportedSource(undefined, "detail")).toBeNull();
    expect(formatSelfReportedSource("facebook")).toBeNull();
  });

  it("labels each option and appends the Other detail", () => {
    expect(formatSelfReportedSource("google")).toBe("Google Search or Maps");
    expect(formatSelfReportedSource("returning_client")).toBe("Returning client");
    expect(formatSelfReportedSource("other", null)).toBe("Other");
    expect(formatSelfReportedSource("other", "a flyer")).toBe("Other: a flyer");
    expect(formatSelfReportedSource("instagram", "stray detail")).toBe("Instagram");
  });
});

describe("option keys match the database constraint", () => {
  it("lists exactly the keys the migration allows", () => {
    const sql = readFileSync(
      path.resolve(__dirname, "../../supabase/migrations/20261204000002_inquiry_self_reported_source.sql"),
      "utf8",
    );
    const allowed = sql.match(/self_reported_source in \(([^)]*)\)/)?.[1] ?? "";
    const keys = [...allowed.matchAll(/'([a-z_]+)'/g)].map((match) => match[1]);
    expect(keys).toEqual(INQUIRY_SOURCE_OPTIONS.map((option) => option.key));
    expect(sql).toContain(`<= ${INQUIRY_SOURCE_DETAIL_MAX}`);
  });
});
