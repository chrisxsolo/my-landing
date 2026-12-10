import { expect, it, vi } from "vitest";
import { downloadReceipt, verifyDownloadReceipt } from "@/lib/galleries/downloadReceipt";
it("requires an unexpired download grant bound to this gallery version and job", () => {
  vi.stubEnv("ADMIN_SESSION_SECRET", "test-gallery-secret");
  const receipt = downloadReceipt("job-a", 4, 1000);
  expect(verifyDownloadReceipt(receipt, "job-a", 4, 1001)).toBe(true);
  expect(verifyDownloadReceipt(receipt, "job-b", 4, 1001)).toBe(false);
  expect(verifyDownloadReceipt(receipt, "job-a", 5, 1001)).toBe(false);
  expect(verifyDownloadReceipt(receipt + "tampered", "job-a", 4, 1001)).toBe(false);
  expect(verifyDownloadReceipt(receipt, "job-a", 4, 3_700_000)).toBe(false);
  vi.unstubAllEnvs();
});
