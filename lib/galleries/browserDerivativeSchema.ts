import { z } from "zod";
import { uuid, GalleryError } from "./security";
import { derivativeSizes } from "./workers/imageSettings";
export const MAX_DERIVATIVE_BYTES = 10 * 1024 * 1024;
export const DERIVATIVE_KINDS = ["fullscreen", "preview", "thumbnail", "web"] as const;
const dimension = z.number().int().positive().max(100_000);
const derivative = z.object({
  bytes: z.number().int().positive().max(MAX_DERIVATIVE_BYTES),
  width: dimension,
  height: dimension,
  checksum: z.string().regex(/^[a-f0-9]{64}$/),
}).strict();
export const beginDerivatives = z.object({
  action: z.literal("begin"),
  width: dimension,
  height: dimension,
  capture_date: z.iso.datetime({ offset: true }).nullable(),
  derivatives: z.object({ fullscreen: derivative, preview: derivative, thumbnail: derivative, web: derivative }).strict(),
}).strict();
export const derivativeActionInput = z.discriminatedUnion("action", [
  beginDerivatives,
  z.object({ action: z.literal("complete"), attempt_id: uuid }).strict(),
  z.object({ action: z.literal("cancel"), attempt_id: uuid }).strict(),
]);
export type BeginDerivatives = z.infer<typeof beginDerivatives>;
export interface BrowserAttempt {
  id: string;
  expires_at: string;
  version: number;
  width: number;
  height: number;
  capture_date: string | null;
  derivatives: Record<(typeof DERIVATIVE_KINDS)[number], z.infer<typeof derivative> & { key: string }>;
}
export function validateDerivativeDimensions(input: BeginDerivatives) {
  if (input.width * input.height > 100_000_000)
    throw new GalleryError("Photographs must not exceed 100 megapixels.");
  for (const [kind, size] of derivativeSizes()) {
    const d = input.derivatives[kind];
    const scale = Math.min(1, size / Math.max(input.width, input.height));
    const width = Math.max(1, Math.round(input.width * scale));
    const height = Math.max(1, Math.round(input.height * scale));
    if (d.width !== width || d.height !== height)
      throw new GalleryError(`Invalid ${kind} dimensions. Resize without enlargement.`);
  }
}
