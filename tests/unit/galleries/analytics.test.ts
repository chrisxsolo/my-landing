import { expect, it } from "vitest";
import { isPrivateClientPath } from "@/app/SiteAnalytics";
it("never reports client gallery locations to public site analytics", () => {
  expect(isPrivateClientPath("https://www.soloxsnaps.com/gallery/private-client")).toBe(true);
  expect(isPrivateClientPath("/gallery/secret?preview=1#access=token")).toBe(true);
  expect(isPrivateClientPath("/portfolio/couples")).toBe(false);
});
