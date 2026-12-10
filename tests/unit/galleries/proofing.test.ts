import { describe, it, expect } from "vitest";
import { NextRequest, NextResponse } from "next/server";
import {
  newOwner,
  readOwner,
  setOwnerCookie,
  ownerCookieName,
  ownerHash,
} from "@/lib/galleries/proofing/owner";
import {
  favoriteActionSchema,
  adminFavoriteActionSchema,
} from "@/lib/galleries/proofing/schema";
import { exportFavorites, csvCell } from "@/lib/galleries/proofing/export";
import type { FavoriteList } from "@/lib/galleries/proofing/types";
const list = {
  name: "=SUM(1,1)",
  email: "client@example.invalid",
  items: [
    { filename: "Portrait-01.jpg", note: "More contrast" },
    { filename: "+danger.jpg", note: '"quote",comma\nline' },
  ],
} as FavoriteList;
describe("favorite exports", () => {
  it("preserves exact filenames for Lightroom and plain exports", () => {
    expect(exportFavorites(list, "lightroom")).toBe(
      "Portrait-01.jpg, +danger.jpg",
    );
    expect(exportFavorites(list, "filenames")).toBe(
      "Portrait-01.jpg\n+danger.jpg",
    );
  });
  it("quotes CSV cells and neutralizes formulas including leading whitespace", () => {
    expect(csvCell(' \t=HYPERLINK("x")')).toBe('"\' \t=HYPERLINK(""x"")"');
    expect(csvCell("-danger")).toBe('"\'-danger"');
    expect(csvCell("@danger")).toBe('"\'@danger"');
    expect(exportFavorites(list, "csv")).toContain(
      '"\'+danger.jpg","""quote"",comma\nline","\'=SUM(1,1)"',
    );
  });
});
describe("favorite identity and validation", () => {
  it("uses a random gallery scoped HttpOnly owner, separate from access credentials", () => {
    const owner = newOwner();
    expect(owner).toHaveLength(43);
    expect(ownerHash(owner)).toMatch(/^[a-f0-9]{64}$/);
    expect(newOwner()).not.toBe(owner);
    const req = new NextRequest("https://example.test", {
      headers: { cookie: `${ownerCookieName("one")}=${owner}` },
    });
    expect(readOwner(req, "one")).toBe(owner);
    expect(readOwner(req, "two")).toBeNull();
    const res = new NextResponse();
    setOwnerCookie(res, "one", owner);
    expect(res.headers.get("set-cookie")).toContain("HttpOnly");
    expect(res.headers.get("set-cookie")).toContain("SameSite=lax");
    expect(res.headers.get("set-cookie")).toContain("Max-Age=31536000");
  });
  it("rejects tampered tokens, missing CAS revisions, and mixed action payloads", () => {
    const req = new NextRequest("https://example.test", {
      headers: { cookie: `${ownerCookieName("one")}=bad` },
    });
    expect(readOwner(req, "one")).toBeNull();
    expect(favoriteActionSchema.safeParse({ action: "submit" }).success).toBe(
      false,
    );
    expect(
      favoriteActionSchema.safeParse({
        action: "submit",
        expected_revision: 0,
        owner_hash: "attacker",
      }).success,
    ).toBe(false);
    expect(
      favoriteActionSchema.safeParse({ action: "submit", expected_revision: 0 })
        .success,
    ).toBe(true);
    expect(
      adminFavoriteActionSchema.safeParse({
        action: "create_set",
        expected_revision: 0,
        name: "",
      }).success,
    ).toBe(false);
  });
});
