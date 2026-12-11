import { describe, expect, it } from "vitest";
import { shouldClearPortalLogin } from "@/lib/clientSessions";

describe("clearing a portal login on admin edits", () => {
  const base = { currentEmail: "anna@example.com", unlinkRequested: false };

  it("keeps the login when an edit resends the same email", () => {
    expect(shouldClearPortalLogin({ ...base, nextEmail: " Anna@Example.com " })).toBe(false);
  });

  it("keeps the login when an edit does not touch the email", () => {
    expect(shouldClearPortalLogin({ ...base, nextEmail: undefined })).toBe(false);
    expect(shouldClearPortalLogin({ ...base, nextEmail: null })).toBe(false);
  });

  it("clears the login when the client email changes", () => {
    expect(shouldClearPortalLogin({ ...base, nextEmail: "other@example.com" })).toBe(true);
  });

  it("clears the login on an explicit unlink", () => {
    expect(shouldClearPortalLogin({ ...base, nextEmail: "anna@example.com", unlinkRequested: true })).toBe(true);
  });
});
