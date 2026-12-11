import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import { INVOICE_PAYMENT_REPORTS_TABLE } from "./constants";
import { throwInvoiceError } from "./errors";
import type { InvoicePaymentReportRow } from "./types";

const header = z.string().min(1).max(500).regex(/^[^\r\n]+$/);
const snapshotSchema = z.object({
  version: z.literal(1),
  first_attempt_at: z.iso.datetime(),
  from: header,
  to: z.array(z.email()).min(1).max(50),
  subject: header,
  html: z.string().min(1).max(200_000),
  text: z.string().min(1).max(100_000),
  headers: z.record(header, header),
}).strict();
export type NoticeSnapshot = z.infer<typeof snapshotSchema>;
type NoticeContent = Omit<NoticeSnapshot, "version" | "first_attempt_at">;
const notStartedSchema = z.object({ version: z.literal(1), state: z.literal("not_started") }).strict();
const storedSchema = z.union([snapshotSchema, notStartedSchema]);
const DEDUP_WINDOW_MS = 24 * 60 * 60 * 1000;
// Stop early enough for a provider request to arrive before its key expires.
const DELIVERY_MARGIN_MS = 60_000;

export class NoticeSnapshotHold extends Error {}

function validateSnapshot(value: unknown): NoticeSnapshot {
  const parsed = snapshotSchema.safeParse(value);
  if (!parsed.success)
    throw new NoticeSnapshotHold("The saved notification is invalid. Review the provider delivery log before sending another notice.");
  return parsed.data;
}

async function persistAndRead(
  db: SupabaseClient, report: InvoicePaymentReportRow, value: z.infer<typeof storedSchema>, initial: boolean,
) {
  let query = db.from(INVOICE_PAYMENT_REPORTS_TABLE).update({ notification_snapshot: value })
    .eq("id", report.id).eq("notification_status", "sending")
    .eq("notification_attempts", report.notification_attempts)
    .gt("notification_lease_until", new Date().toISOString());
  query = initial ? query.is("notification_snapshot", null)
    : query.is("notification_snapshot->>first_attempt_at", null);
  const saved = await query;
  if (saved.error) throwInvoiceError("save payment report notice payload", saved.error);
  return readClaimedSnapshot(db, report);
}

async function readClaimedSnapshot(db: SupabaseClient, report: InvoicePaymentReportRow) {
  const stored = await db.from(INVOICE_PAYMENT_REPORTS_TABLE)
    .select("notification_snapshot,notification_status,notification_attempts,notification_lease_until")
    .eq("id", report.id).maybeSingle();
  if (stored.error) throwInvoiceError("read saved payment report notice payload", stored.error);
  if (stored.data?.notification_status !== "sending" || stored.data.notification_attempts !== report.notification_attempts ||
      !(Date.parse(stored.data.notification_lease_until ?? "") > Date.now()))
    throw new Error("The notification claim changed before sending. Nothing was sent by this attempt.");
  return stored.data.notification_snapshot as unknown;
}

/** A durable marker makes pre-send setup failures distinguishable from legacy ambiguous sends. */
export async function preparePaymentReportNoticeAttempt(db: SupabaseClient, report: InvoicePaymentReportRow) {
  if (report.notification_snapshot != null) {
    if (!storedSchema.safeParse(report.notification_snapshot).success)
      throw new NoticeSnapshotHold("The saved notification is invalid. Review the provider delivery log before sending another notice.");
    return report;
  }
  if (report.notification_attempts !== 1)
    throw new NoticeSnapshotHold("An earlier notification attempt has no saved payload. Check the provider delivery log before sending another notice.");
  const notification_snapshot = await persistAndRead(db, report, { version: 1, state: "not_started" }, true);
  if (!storedSchema.safeParse(notification_snapshot).success)
    throw new NoticeSnapshotHold("The notification setup could not be confirmed. Review its delivery status before retrying.");
  return { ...report, notification_snapshot };
}

export function assertNoticeRetryWindow(snapshot: NoticeSnapshot, now = Date.now()) {
  const elapsed = now - Date.parse(snapshot.first_attempt_at);
  if (elapsed < 0 || elapsed >= DEDUP_WINDOW_MS - DELIVERY_MARGIN_MS)
    throw new NoticeSnapshotHold("The notification's 24-hour safe retry window has ended. Check the provider delivery log; retrying could send a duplicate.");
}

/** Persist the complete provider payload before sending; credentials are never stored. */
export async function paymentReportNoticeSnapshot(
  db: SupabaseClient,
  report: InvoicePaymentReportRow,
  prepare: () => Promise<NoticeContent>,
): Promise<NoticeSnapshot> {
  if (!notStartedSchema.safeParse(report.notification_snapshot).success)
    return validateSnapshot(await readClaimedSnapshot(db, report));
  const snapshot = validateSnapshot({
    ...(await prepare()), version: 1, first_attempt_at: new Date().toISOString(),
  });
  // Read the winning persisted value, even if another caller won the comparison.
  return validateSnapshot(await persistAndRead(db, report, snapshot, false));
}
