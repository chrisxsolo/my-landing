import { z } from "zod";
import { invoiceItemSchema } from "@/lib/invoices/types";
import { computeInvoiceTotals } from "@/lib/invoices/money";
import { MAX_INVOICE_CENTS } from "@/lib/invoices/constants";
import { MAX_VARIABLE_CHARS } from "@/lib/contracts/constants";

const line = (max: number) => z.string().trim().min(1).max(max).regex(/^[^\p{Cc}\p{Cf}]*$/u);
export const calendarDate = z.iso.date();
const cents = z.number().int().positive().max(MAX_INVOICE_CENTS);
const payment = z.strictObject({
  kind: z.enum(["retainer", "balance"]), label: line(120), amount_cents: cents, due_date: calendarDate,
});
export const confirmedBookingSchema = z.strictObject({
  inquiry_id: z.number().int().positive(),
  client_email: z.email().max(320).transform((email) => email.toLowerCase()),
  template_id: z.uuid(),
  service_key: line(60), service_label: line(120),
  session_date: calendarDate,
  session_time: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Use 24-hour HH:mm for the confirmed start time."),
  timezone: line(60).refine((zone) => {
    try { new Intl.DateTimeFormat("en", { timeZone: zone }); return true; } catch { return false; }
  }, "Use a valid IANA timezone, such as America/Los_Angeles."),
  location: line(300), city: z.string().trim().max(120).default(""), county: z.string().trim().max(120).default(""),
  duration_minutes: z.number().int().min(1).max(1440),
  services_description: z.string().trim().min(1).max(2000),
  delivery_timeline: z.string().trim().max(1000).default(""),
  client_address: z.string().trim().max(500).default(""),
  currency: z.literal("USD"),
  agreed_total_cents: cents,
  tax_rate_bps: z.number().int().min(0).max(2500),
  items: z.array(invoiceItemSchema.strict().extend({ name: line(200) })).min(1).max(40),
  schedule: z.array(payment).min(1).max(2),
  sign_by: calendarDate.nullable(),
  confirmed: z.literal(true),
  confirmation_source: line(500).describe("Where Chris or the client confirmed these facts; a message reference or concise explanation, never the full email."),
}).superRefine((input, ctx) => {
  const addOns = input.items.filter((item) => item.kind === "add_on").map((item) => `${item.name} × ${item.quantity}`).join("\n");
  if (addOns.length > MAX_VARIABLE_CHARS)
    ctx.addIssue({ code: "custom", path: ["items"], message: `Combined add-on descriptions must fit within ${MAX_VARIABLE_CHARS} characters in the contract. Shorten the names without omitting agreed services.` });
  const total = computeInvoiceTotals(input.items, input.tax_rate_bps).totalCents;
  if (total !== input.agreed_total_cents) ctx.addIssue({ code: "custom", path: ["agreed_total_cents"], message: "Line items including tax must equal the confirmed total." });
  if (input.schedule.reduce((sum, p) => sum + p.amount_cents, 0) !== total)
    ctx.addIssue({ code: "custom", path: ["schedule"], message: "Payments must add up to the confirmed total." });
  if (input.schedule.length === 2 && (input.schedule[0].kind !== "retainer" || input.schedule[1].kind !== "balance" || input.schedule[0].due_date > input.schedule[1].due_date))
    ctx.addIssue({ code: "custom", path: ["schedule"], message: "Use a retainer followed by a balance, with due dates in order." });
});
export type ConfirmedBooking = z.infer<typeof confirmedBookingSchema>;
export const searchSchema = z.strictObject({ query: line(120), field: z.enum(["email", "name"]), offset: z.number().int().min(0).max(10000).default(0) });
export const bookingIdSchema = z.strictObject({ inquiry_id: z.number().int().positive() });
export const prepareSchema = z.strictObject({ request_id: z.uuid(), booking: confirmedBookingSchema });
export const requestSchema = z.discriminatedUnion("action", [
  z.strictObject({ action: z.literal("status") }),
  z.strictObject({ action: z.literal("options") }),
  searchSchema.extend({ action: z.literal("search") }),
  bookingIdSchema.extend({ action: z.literal("booking") }),
  prepareSchema.extend({ action: z.literal("prepare") }),
]);
