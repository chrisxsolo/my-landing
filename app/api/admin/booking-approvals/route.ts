import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { checked } from "@/lib/bookingBundles/store";
import { factsSchema, flags, TABLE, type Approval, type Inquiry } from "@/lib/bookingApprovals/model";
import { deliver, previews, reconcile, reviewHash } from "@/lib/bookingApprovals/delivery";
import { lookup, PERSON, save, stale, sync } from "@/lib/bookingApprovals/store";
import { block } from "@/lib/bookingApprovals/pricing";
import { review } from "@/lib/bookingApprovals/review";
import { adminInvoiceRoute, parseInvoiceBody, type InvoiceRouteContext } from "@/lib/invoices/http";
import { InvoiceError } from "@/lib/invoices/errors";
import { storageReport } from "@/lib/galleries/reporting";

export const maxDuration = 60;
const id = z.number().int().positive();
const base = { inquiry: id, revision: z.number().int().nonnegative(), email: z.email() };
const schema = z.discriminatedUnion("action", [
  z.strictObject({ ...base, action: z.literal("sync") }),
  z.strictObject({ ...base, action: z.literal("save"), facts: factsSchema, confirmed: z.literal(true) }),
  z.strictObject({ ...base, action: z.literal("price"), facts: factsSchema, saved: z.boolean().default(false) }),
  z.strictObject({ ...base, action: z.literal("reconcile") }),
  z.strictObject({
    ...base,
    action: z.enum(["approve", "retry"]),
    approval: z.literal(true),
    hash: z.string().length(64),
    seconds: z.number().int().min(0).max(86400),
  }),
]);
const json = (data: unknown) => NextResponse.json(data, { headers: { "Cache-Control": "private, no-store" } });
async function load({ db }: InvoiceRouteContext, inquiry: number) {
  const [person, row] = await Promise.all([db.from("inquiries").select(PERSON).eq("id", inquiry).single<Inquiry>(), lookup(db, inquiry)]);
  if (!person.data || person.error) block("Inquiry unavailable. Reload the queue.");
  return { person: person.data, row };
}
async function shown(ctx: InvoiceRouteContext, row: Approval) {
  const preview = await previews(ctx, row);
  const { invoice, contract, blockers } = preview;
  const hash = reviewHash(row, preview);
  return { invoice, contract, blockers, hash };
}
async function details(ctx: InvoiceRouteContext, inquiry: number) {
  const { person, row } = await load(ctx, inquiry);
  const preview = row?.invoice_id ? await shown(ctx, row) : null;
  const gallery = row?.gallery_id
    ? checked(await ctx.db.from("client_galleries").select("status,client_sessions(current_status)").eq("id", row.gallery_id).maybeSingle())
    : null;
  const agreement = row?.contract_id
    ? checked(await ctx.db.from("contracts").select("status,client_signed_at,completed_at,declined_at").eq("id", row.contract_id).maybeSingle())
    : null;
  return { person, row, preview, gallery, agreement, mode: flags() };
}
async function queue({ db }: InvoiceRouteContext, compact: boolean) {
  const [rows, people, usage] = await Promise.all([
    db.from("booking_approval_queue").select("*").order("start_at", { ascending: true, nullsFirst: true }).limit(500),
    compact ? null : db.from("inquiries").select("id,name,session_date").order("created_at", { ascending: false }).limit(500),
    compact
      ? null
      : storageReport(db, false).catch(() => {
          console.error("[booking-approval] storage summary unavailable");
          return null;
        }),
  ]);
  return { mode: flags(), rows: checked(rows), people: people ? checked(people) : [], bytes: usage?.bytes ?? null };
}
export function GET(req: NextRequest) {
  return adminInvoiceRoute(req, async (ctx) => {
    if (!flags().enabled) return json({ mode: flags(), rows: [], people: [] });
    const q = req.nextUrl.searchParams;
    if (q.has("document")) {
      const doc = z.uuid().safeParse(q.get("document"));
      if (!doc.success) block("Invalid document.");
      return json(
        checked(
          await ctx.db
            .from(TABLE)
            .select("inquiry_id")
            .or("invoice_id.eq." + doc.data + ",contract_id.eq." + doc.data)
            .maybeSingle(),
        ),
      );
    }
    if (!q.has("inquiry")) return json(await queue(ctx, q.has("compact")));
    const inquiry = id.safeParse(Number(q.get("inquiry")));
    if (!inquiry.success) block("Invalid inquiry.");
    return json(await details(ctx, inquiry.data));
  });
}
export function POST(req: NextRequest) {
  return adminInvoiceRoute(req, async (ctx) => {
    if (!flags().enabled) block("Booking approvals are paused.");
    if (req.headers.get("origin") !== req.nextUrl.origin || !req.headers.get("content-type")?.startsWith("application/json"))
      throw new InvoiceError("origin_required", 403, "Use the studio review screen.");
    const input = await parseInvoiceBody(req, schema);
    const { person, row } = await load(ctx, input.inquiry);
    if ((row?.revision ?? 0) !== input.revision || input.email !== person.email.trim().toLowerCase()) block(stale);
    if (input.action === "price") {
      const today = input.saved && row?.issue_date ? row.issue_date : ctx.today;
      const p = await review({ ...ctx, today }, person, input.facts, row);
      const stalePrice =
        input.saved && (row?.digest !== p.digest || p.review.invoice.schedule.some((s) => s.due_date && s.due_date < ctx.today));
      return json({
        stalePrice,
        total: p.total,
        deposit: p.review.invoice.schedule[0].amount_cents,
        card: p.card,
        items: p.review.invoice.items,
        schedule: p.review.invoice.schedule,
        tax: p.tax,
        duration: p.duration,
      });
    }
    if (input.action === "sync") await sync(ctx, person, row);
    else if (input.action === "save") await save(ctx, person, row, input.facts);
    else if (!row) block(stale);
    else if (input.action === "reconcile") await reconcile(ctx, row);
    else {
      await deliver(ctx, person, row, input.action, input.seconds, input.hash);
    }
    try {
      return json(await details(ctx, input.inquiry));
    } catch {
      block("The action finished, but its status could not be loaded. Reload and verify before continuing.");
    }
  });
}
