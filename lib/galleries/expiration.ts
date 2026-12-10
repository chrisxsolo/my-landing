import { z } from "zod";

export const expirationPolicySchema = z.enum([
  "never",
  "30d",
  "90d",
  "6mo",
  "1y",
]);
export type ExpirationPolicy = z.infer<typeof expirationPolicySchema>;
export const EXPIRATION_OPTIONS: { value: ExpirationPolicy; label: string }[] =
  [
    { value: "never", label: "Never expires" },
    { value: "30d", label: "30 days" },
    { value: "90d", label: "90 days" },
    { value: "6mo", label: "6 months" },
    { value: "1y", label: "1 year" },
  ];

/** UTC calendar arithmetic clamps month ends, including leap days. */
export function expirationFromPolicy(
  policy: ExpirationPolicy,
  now = new Date(),
): string | null {
  if (policy === "never") return null;
  const result = new Date(now.getTime());
  if (policy === "30d" || policy === "90d") {
    result.setUTCDate(result.getUTCDate() + (policy === "30d" ? 30 : 90));
  } else {
    const day = result.getUTCDate();
    result.setUTCDate(1);
    result.setUTCMonth(result.getUTCMonth() + (policy === "6mo" ? 6 : 12));
    const lastDay = new Date(
      Date.UTC(result.getUTCFullYear(), result.getUTCMonth() + 1, 0),
    ).getUTCDate();
    result.setUTCDate(Math.min(day, lastDay));
  }
  return result.toISOString();
}
