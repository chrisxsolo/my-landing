import { PT } from "@/lib/pacific";
import { resolveLocalTime, wallTimeAt } from "@/lib/contentPublishing/localTime";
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

/** Advance the studio calendar, preserving the local clock across DST. */
export function expirationFromPolicy(
  policy: ExpirationPolicy,
  now = new Date(),
): string | null {
  if (policy === "never") return null;
  const wall = wallTimeAt(now, PT);
  const result = new Date(Date.UTC(wall.year, wall.month - 1, wall.day));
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
  const target = { ...wall, year: result.getUTCFullYear(), month: result.getUTCMonth() + 1, day: result.getUTCDate() };
  const resolved = resolveLocalTime(target, PT);
  // For automatic presets use the later repeated hour, or advance past the gap.
  const valid = resolved.kind === "nonexistent" ? resolveLocalTime({ ...target, hour: target.hour + 1 }, PT) : resolved;
  if (valid.kind !== "ok" && valid.kind !== "ambiguous") throw new Error("Invalid gallery expiration");
  const last = valid.candidates[valid.candidates.length - 1];
  return new Date(last.getTime() + now.getTime() % 60_000).toISOString();
}
