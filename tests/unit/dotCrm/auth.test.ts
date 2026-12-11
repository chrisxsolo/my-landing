import { createHash } from "node:crypto";
import { expect, it } from "vitest";
import { validCrmCredential } from "@/lib/dotCrm/auth";

const token = "a".repeat(64);
const hash = createHash("sha256").update(token).digest("hex");
it("accepts only the dedicated credential and trusted origin", () => {
  expect(validCrmCredential(new Headers({ authorization: `Bearer ${token}` }), hash)).toBe(true);
  expect(validCrmCredential(new Headers({ cookie: "admin_session=anything" }), hash)).toBe(false);
  expect(validCrmCredential(new Headers({ authorization: `Bearer ${"b".repeat(64)}` }), hash)).toBe(false);
  expect(validCrmCredential(new Headers({ authorization: `Bearer ${token}`, origin: "https://attacker.example" }), hash)).toBe(false);
  expect(validCrmCredential(new Headers({ authorization: `Bearer ${token}` }), "")).toBe(false);
});
