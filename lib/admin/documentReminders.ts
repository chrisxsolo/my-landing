import { createHash } from "node:crypto";
import { z } from "zod";
import { InvoiceError } from "../invoices/errors";
import { isRecentReminder, MAX_REMINDER_BATCH } from "./reminderTypes";
export { isRecentReminder } from "./reminderTypes";

const type = z.enum(["invoices", "contracts"]);
export const reminderRequestSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("preview"), type, ids: z.array(z.string().uuid()).min(1).max(MAX_REMINDER_BATCH) }),
  z.object({ action: z.literal("send"), type, id: z.string().uuid(), reviewHash: z.string().regex(/^[a-f0-9]{64}$/),
    includeRecent: z.boolean().default(false) }),
]);
interface Review { to: string; subject: string; message: string; html: string; text: string; lastSentAt: string | null; problems: string[] }
/** Bind confirmation to the exact recipient, document link, content, and reminder history reviewed. */
export function reminderReviewHash(preview: Review): string {
  return createHash("sha256").update(JSON.stringify([preview.to, preview.subject, preview.message, preview.html, preview.text, preview.lastSentAt])).digest("hex");
}
export function assertReviewedReminder(preview: Review, hash: string, includeRecent: boolean): void {
  if (preview.problems.length) throw new InvoiceError("reminder_blocked", 409, preview.problems[0]);
  if (reminderReviewHash(preview) !== hash) throw new InvoiceError("reminder_changed", 409, "This recipient, reminder, or document changed. Review a fresh preview before sending.");
  if (isRecentReminder(preview.lastSentAt) && !includeRecent) throw new InvoiceError("reminder_recent", 409, "A recent reminder was already sent. Review it before including recent reminders.");
}

/** All tabs reviewing the same message reserve the same database key. */
export function reminderSendKey(type: string, id: string, hash: string): string {
  const hex = createHash("sha256").update(JSON.stringify([type, id, hash])).digest("hex");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-4${hex.slice(13, 16)}-8${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
}
