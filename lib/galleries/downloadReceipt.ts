import { createHmac, timingSafeEqual } from "node:crypto";
const signature = (value: string) => {
  const secret = process.env.ADMIN_SESSION_SECRET;
  if (!secret)
    throw new Error("Download authorization signing is not configured");
  return createHmac("sha256", secret)
    .update(`gallery-download:${value}`)
    .digest("hex");
};
export const receiptCookie = (jobId: string) => `sx_download_${jobId}`;
export function downloadReceipt(
  jobId: string,
  version: number,
  now = Date.now(),
) {
  const expires = now + 3600_000;
  return `${expires}.${signature(`${jobId}:${version}:${expires}`)}`;
}
export function verifyDownloadReceipt(
  receipt: string | undefined,
  jobId: string,
  version: number,
  now = Date.now(),
) {
  const [expires, sig] = (receipt ?? "").split(".");
  if (
    !/^\d+$/.test(expires ?? "") ||
    Number(expires) <= now ||
    !/^[a-f0-9]{64}$/.test(sig ?? "")
  )
    return false;
  return timingSafeEqual(
    Buffer.from(sig, "hex"),
    Buffer.from(signature(`${jobId}:${version}:${expires}`), "hex"),
  );
}
