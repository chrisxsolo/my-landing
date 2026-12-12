import { portalSchedule } from "@/lib/portalSchedule";
import { pacificDay } from "@/lib/pacific";
import type { SupabaseClient } from "@supabase/supabase-js";
import { PRACTICE_CLIENT_NAME } from "@/lib/practice/constants";
import { requirePracticeInbox } from "@/lib/practice/inbox";
import {
  buildClientSessionContactOptions,
  type ClientSessionContactRow,
} from "@/lib/clientSessionContacts";
import { GALLERY_TABLES as T } from "./constants";
import { checked } from "./http";
import { GalleryError, hashSecret, type GalleryInput } from "./security";
import { activity, adminGallery } from "./store";
import type { Gallery } from "./types";
import { resolvePreset, listPresets } from "./presets";

async function practiceIdentity() {
  const local = process.env.GALLERY_PRACTICE_EMAIL;
  const email =
    process.env.NODE_ENV !== "production" &&
    process.env.GALLERY_STORAGE_DRIVER === "local" &&
    local
      ? local
      : await requirePracticeInbox();
  return {
    client_name: PRACTICE_CLIENT_NAME,
    client_email: email,
    client_session_id: null,
    inquiry_id: null,
    invoice_id: null,
    contract_id: null,
  };
}
async function bookingFields(db: SupabaseClient, input: GalleryInput) {
  if (input.is_practice) return practiceIdentity();
  const session = input.client_session_id
    ? checked(
        await db
          .from("client_sessions")
          .select("*")
          .eq("id", input.client_session_id)
          .single(),
      )
    : null;
  const inquiry = input.inquiry_id
    ? checked(
        await db
          .from("inquiries")
          .select("id,name,email,session_date,location,school,session_type")
          .eq("id", input.inquiry_id)
          .single(),
      )
    : null;
  if (
    session &&
    inquiry &&
    session.client_email.toLowerCase() !== inquiry.email.toLowerCase()
  )
    throw new GalleryError("Booking and client do not match.");
  const client_email =
    session?.client_email ?? inquiry?.email ?? input.client_email;
  const client_name =
    session?.client_name ?? inquiry?.name ?? input.client_name;
  return {
    client_name,
    client_email,
    client_session_id: input.client_session_id,
    inquiry_id: input.inquiry_id,
    session_date:
      input.session_date ??
      (pacificDay((session && portalSchedule(session)) ?? inquiry?.session_date) || null),
    location:
      input.location ||
      session?.location ||
      inquiry?.location ||
      inquiry?.school ||
      "",
  };
}
async function linkedDocuments(db: SupabaseClient, input: GalleryInput) {
  if (input.is_practice || (!input.inquiry_id && !input.client_session_id))
    return { invoice_id: null, contract_id: null };
  let query = db
    .from("invoices")
    .select("id,inquiry_id")
    .eq("is_practice", false)
    .neq("status", "void");
  query = input.inquiry_id
    ? query.eq("inquiry_id", input.inquiry_id)
    : query.eq("client_session_id", input.client_session_id);
  const invoices =
    checked(await query.order("created_at", { ascending: false }).limit(2)) ??
    [];
  const invoice = invoices.length === 1 ? invoices[0] : null;
  let contracts = db
    .from("contracts")
    .select("id")
    .eq("is_practice", false)
    .neq("status", "void");
  if (input.inquiry_id)
    contracts = contracts.eq("inquiry_id", input.inquiry_id);
  else if (invoice) contracts = contracts.eq("invoice_id", invoice.id);
  else return { invoice_id: null, contract_id: null };
  const rows =
    checked(
      await contracts.order("created_at", { ascending: false }).limit(2),
    ) ?? [];
  return {
    invoice_id: invoice?.id ?? null,
    contract_id: rows.length === 1 ? rows[0].id : null,
  };
}
export async function createGallery(db: SupabaseClient, input: GalleryInput) {
  const { password, download_pin, preset_id, ...fields } = input;
  const preset = await resolvePreset(db, preset_id);
  const [booking, documents] = await Promise.all([
    bookingFields(db, input),
    linkedDocuments(db, input),
  ]);
  if (fields.category) {
    const category = checked(
      await db
        .from("portfolio_categories")
        .select("slug")
        .eq("slug", fields.category)
        .maybeSingle(),
    );
    if (!category)
      throw new GalleryError("Choose an existing photography category.");
  }
  const row = checked(
    await db
      .from(T.galleries)
      .insert({
        ...fields,
        ...(preset ?? {}),
        ...booking,
        ...documents,
        status: "draft",
        password_hash: password ? await hashSecret(password) : null,
        download_pin_hash: download_pin ? await hashSecret(download_pin) : null,
      })
      .select("*")
      .single(),
  ) as Gallery;
  await activity(db, row.id, "created");
  return adminGallery(row);
}
export async function galleryOptions(db: SupabaseClient, search = "") {
  const term = search.slice(0, 160).replace(/[,%()\\]/g, " ");
  let sessionsQuery = db
    .from("client_sessions")
    .select(
      "id,client_name,client_email,session_date,session_day,location,session_type,created_at",
    );
  let inquiriesQuery = db
    .from("inquiries")
    .select(
      "id,name,email,session_date,location,school,session_type,created_at",
    );
  if (term) {
    sessionsQuery = sessionsQuery.or(
      `client_name.ilike.%${term}%,client_email.ilike.%${term}%`,
    );
    inquiriesQuery = inquiriesQuery.or(
      `name.ilike.%${term}%,email.ilike.%${term}%`,
    );
  }
  const [sessions, inquiries, categories] = await Promise.all([
    sessionsQuery.order("created_at", { ascending: false }).limit(500),
    inquiriesQuery.order("created_at", { ascending: false }).limit(500),
    db
      .from("portfolio_categories")
      .select("slug,name")
      .eq("active", true)
      .order("sort_order"),
  ]);
  const bookings = (checked(sessions) ?? []).map(row => ({ ...row, session_date: pacificDay(portalSchedule(row)) || null }));
  const leads = checked(inquiries) ?? [];
  const contacts: ClientSessionContactRow[] = [
    ...bookings.map((s) => ({
      ...s,
      source: "session" as const,
      id: s.id,
      name: s.client_name,
      email: s.client_email,
    })),
    ...leads.map((s) => ({
      ...s,
      source: "inquiry" as const,
      id: String(s.id),
    })),
  ];
  return {
    bookings,
    presets: await listPresets(db),
    inquiries: leads,
    clients: buildClientSessionContactOptions(contacts),
    categories: checked(categories),
    truncated: bookings.length === 500 || leads.length === 500,
  };
}
