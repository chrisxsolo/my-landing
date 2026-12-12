import type { SupabaseClient } from "@supabase/supabase-js";
import { checked } from "@/lib/bookingBundles/store";
import { InvoiceError } from "@/lib/invoices/errors";
import type { InvoiceRouteContext } from "@/lib/invoices/http";
import { escapeIlikePattern } from "@/lib/clientSessions";
import { flags, TABLE, factsSchema, type Approval, type Facts, type Inquiry, type Source } from "./model";
import { scan } from "./gmail";
import { block } from "./pricing";
import { review } from "./review";

export const COLUMNS =
  "id,inquiry_id,revision,state,facts,source,problem,synced_at,updated_at,preparation_id,invoice_id,contract_id,gallery_id,recipient,intent,digest,total,deposit,start_at,end_at,attempts,approved_at,issue_date,gmail_id";
export const PERSON = "id,name,email,location,school,session_date,created_at,people,session_type";
export const stale = "Booking changed. Reload and compare the latest details before continuing.";
export async function lookup(db: SupabaseClient, id: number) {
  return checked(await db.from(TABLE).select(COLUMNS).eq("inquiry_id", id).maybeSingle<Approval>());
}
export function result<T>(data: T, error: { message: string; code: string } | null): T {
  if (!error) return data;
  if (error.message.includes("booking_overlap")) block("Another booking overlaps this time.");
  if (error.message.includes("bundle_existing_documents"))
    block("Existing documents found. Review them in Invoices and Contracts before preparing another booking.");
  if (error.message.includes("booking_gallery")) block("Check the linked gallery. It must still be a private draft.");
  if (error.message.includes("booking_identity")) block("Verify the client, linked session and document status.");
  if (error.message.includes("booking_stale") || error.code === "23505") block(stale);
  console.error("[booking-approval] transaction failed", error.code);
  return block("Could not confirm this operation. Reload the booking before trying again.");
}

async function preflight(ctx: InvoiceRouteContext, person: Inquiry, current: Approval | null, f: Facts, actor: "sync" | "admin" = "admin") {
  const mode = flags();
  if (!mode.enabled || mode.shadow || (actor === "sync" && !mode.auto)) block("Preparation is paused.");
  if (!mode.gallery && !current?.preparation_id) block("Gallery preparation is paused. Use the standalone editors or enable gallery drafts.");
  if (current?.intent) block("Already issued. Use the amendment or replacement workflow.");
  if (current?.facts && current.facts.location !== f.location && f.travel !== null && current.facts.travel === f.travel)
    block("The location changed. Clear the old travel override and verify the new fee.");
  if (current?.facts && current.facts.packageKey !== f.packageKey && f.base !== null && f.base === current.facts.base)
    block("The package changed. Remove the old price override before saving.");
  if (current?.source && current.source.email !== person.email.trim().toLowerCase())
    block("The recipient changed. Sync and check the new address.");
  const payload = await review(ctx, person, f, current);
  if (current?.source?.quoted != null && current.source.quoted !== payload.total && (actor === "sync" || f.reason.length < 3))
    block("The quote differs from the rate card. Verify the amount and enter a reason.");
  return { ...payload, actor };
}

export async function save(ctx: InvoiceRouteContext, person: Inquiry, current: Approval | null, f: Facts, actor: "sync" | "admin" = "admin") {
  const payload = await preflight(ctx, person, current, f, actor);
  return persist(ctx, person, current, payload);
}

async function persist(ctx: InvoiceRouteContext, person: Inquiry, current: Approval | null, payload: Awaited<ReturnType<typeof preflight>>) {
  const { data, error } = await ctx.db.rpc("save_booking_review", {
    p_inquiry: person.id,
    p_revision: current?.revision ?? 0,
    p_payload: payload,
  });
  return result(data, error) as Approval;
}

async function record(db: SupabaseClient, person: Inquiry, current: Approval | null, source: Source | null, problem: string, success: boolean) {
  const now = new Date().toISOString();
  const common = {
    source,
    problem,
    updated_at: now,
    synced_at: success ? now : (current?.synced_at ?? null),
    revision: (current?.revision ?? 0) + 1,
    state: current?.intent ? current.state : "review",
  };
  const query = current
    ? db.from(TABLE).update(common).eq("id", current.id).eq("revision", current.revision)
    : db.from(TABLE).insert({ ...common, inquiry_id: person.id, recipient: person.email.trim().toLowerCase() });
  const { data, error } = await query.select(COLUMNS).maybeSingle<Approval>();
  return result(data, error) ?? block(stale);
}

export async function automaticPreflight(ctx: InvoiceRouteContext, person: Inquiry, row: Approval | null, source: Source) {
  const duplicates = checked(
    await ctx.db.from("inquiries").select("id").ilike("email", escapeIlikePattern(person.email)).neq("id", person.id).limit(1),
  );
  if (duplicates?.length) block("Returning client. Match the agreed session to this inquiry.");
  const candidate = factsSchema.safeParse({ name: person.name, ...source.candidate });
  if (
    !candidate.success ||
    (person.people && !/^(?:1|one|individual)$/i.test(person.people)) ||
    (person.session_date && person.session_date !== candidate.data.date)
  )
    block("Check the date and group size against the inquiry.");
  if (
    person.session_type &&
    /proposal|engagement|elopement/i.test(person.session_type) &&
    !candidate.data.packageKey.includes(person.session_type.toLowerCase())
  )
    block("Service differs from the original request.");
  if (source.status !== "agreed" || row?.facts || row?.preparation_id || row?.intent) block("Check existing documents and agreement.");
  const payload = await preflight(ctx, person, row, candidate.data, "sync");
  if (source.quoted != null && source.quoted !== payload.total) block("The quote differs from the rate card.");
  return payload;
}

export async function sync(ctx: InvoiceRouteContext, person: Inquiry, current: Approval | null) {
  if (!flags().enabled) block("Sync paused.");
  let source: Source;
  try {
    source = await scan(person, current?.source, current?.gmail_id);
  } catch (err) {
    const reason = err instanceof InvoiceError ? err.message : "Gmail unavailable. Check the thread and sync again.";
    return record(ctx.db, person, current, current?.source ?? null, reason, false);
  }
  const promote = source.status === "agreed" && flags().auto && !current?.preparation_id;
  if (current?.source?.hash === source.hash && !current.problem && !promote) {
    return (
      checked(
        await ctx.db
          .from(TABLE)
          .update({ source, synced_at: new Date().toISOString() })
          .eq("id", current.id)
          .eq("revision", current.revision)
          .select(COLUMNS)
          .maybeSingle<Approval>(),
      ) ?? block(stale)
    );
  }
  const reason = current?.intent
    ? "New mail after issue. Review for an amendment. Final documents are unchanged."
    : current?.facts
      ? "Mail changed. Verify the new evidence against your saved details."
      : (source.reason ?? (source.status === "agreed" ? "" : "Confirm the package, location and timing with the client."));
  const row = await record(ctx.db, person, current, source, reason, true);
  if (row.facts || row.intent || source.status !== "agreed" || !flags().auto) return row;
  try {
    return await persist(ctx, person, row, await automaticPreflight(ctx, person, row, source));
  } catch (err) {
    return record(
      ctx.db,
      person,
      row,
      source,
      err instanceof InvoiceError ? err.message : "Preparation failed. Review the booking and retry.",
      true,
    );
  }
}
