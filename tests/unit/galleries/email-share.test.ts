import { afterEach, expect, it, vi } from "vitest";
import {
  generateCollectionPassword,
  sealPassword,
  openPassword,
} from "@/lib/galleries/sharePassword";
import { renderGalleryShareEmail } from "@/lib/galleries/shareEmailTemplate";
import type { Gallery } from "@/lib/galleries/types";
afterEach(() => vi.unstubAllEnvs());
it("generates random ten-character passwords without ambiguous letters", () => {
  const values = Array.from({ length: 100 }, generateCollectionPassword);
  expect(new Set(values).size).toBe(100);
  for (const value of values)
    expect(value).toMatch(/^[A-HJ-NP-Za-km-z2-9]{10}$/);
});
it("encrypts recoverable passwords and binds them to their gallery", () => {
  vi.stubEnv("ADMIN_SESSION_SECRET", "test-only-key");
  const sealed = sealPassword("gallery", "Abc234Xyz9");
  expect(sealed).not.toContain("Abc234Xyz9");
  expect(openPassword("gallery", sealed)).toBe("Abc234Xyz9");
  expect(() => openPassword("another-gallery", sealed)).toThrow();
  expect(() => openPassword("gallery", sealed.slice(0, -3) + "bad")).toThrow();
});
it("includes a copyable password and normal gallery link in both email versions", () => {
  const gallery = {
    slug: "portraits",
    title: "<Alex & family>",
    downloads_enabled: true,
    proofing: { favorites_enabled: true },
  } as Gallery;
  const result = renderGalleryShareEmail(
    gallery,
    { message: "Hello <Alex>!", password: "Abc234Xyz9" },
    "https://studio.example",
    { name: "SoloXSnaps", email: "studio@example.com", phone: "" },
    "cid:gallery-cover",
  );
  for (const content of [result.text, result.html]) {
    expect(content).toContain("Abc234Xyz9");
    expect(content).toContain("https://studio.example/gallery/portraits");
    expect(content).not.toContain("#access=");
  }
  expect(result.html).toContain("&lt;Alex &amp; family&gt;");
  expect(result.html).toContain('src="cid:gallery-cover"');
  expect(result.html).not.toContain("<Alex>");
});
