import { createHash } from "node:crypto";
import { buildBundleReview, validateReview } from "@/lib/bookingBundles/review";
import { bundleSchema, reviewSchema } from "@/lib/bookingBundles/schema";
import { checked, listBundles } from "@/lib/bookingBundles/store";
import { CONTRACT_TEMPLATES_TABLE } from "@/lib/contracts/constants";
import { templateForService } from "@/lib/contracts/templates";
import type { ContractTemplateRow } from "@/lib/contracts/types";
import { loadContractSettings } from "@/lib/contracts/settings";
import { renderContractText } from "@/lib/contracts/template";
import { CONTRACT_FIELD_KEYS, contractValues, countyLabel } from "@/lib/contracts/variables";
import { BUILTIN_PRESETS } from "@/lib/galleries/presetCatalog";
import { materializePreset } from "@/lib/galleries/presetSettings";
import { addCalendarDays } from "@/lib/invoices/deadlinePresets";
import { formatLongDate } from "@/lib/invoices/document";
import { placesForChecks, type InvoiceRouteContext } from "@/lib/invoices/http";
import { formatCents } from "@/lib/invoices/money";
import { retainerSchedule } from "@/lib/invoices/schedule";
import { loadInvoiceSettings, paymentSettingsProblems } from "@/lib/invoices/settings";
import { checkInvoice } from "@/lib/invoices/validate";
import { BOOKING_POLICY } from "@/lib/pricingCatalog";
import { TABLE, type Approval, type Facts, type Inquiry } from "./model";
import { block, quote } from "./pricing";

type Price = ReturnType<typeof quote>;
type Context = InvoiceRouteContext;
export async function calendar({ db }: Context, price: Price, f: Facts, existing?: Approval | null) {
  // Legacy sessions have no end instant. Flag nearby starts conservatively.
  const legacyWindow = new Date(Date.parse(price.start) - 4 * 3600000).toISOString();
  const [day, sessions, managed] = await Promise.all([
    db.from("availability").select("status,note").eq("date", f.date).maybeSingle(),
    db
      .from("client_sessions")
      .select("id,session_date")
      .gte("session_date", legacyWindow)
      .lt("session_date", price.end)
      .in("current_status", ["booked", "booking_in_progress"]),
    db.from(TABLE).select("id,start_at,end_at,invoices(client_session_id)").lt("start_at", price.end).gt("end_at", legacyWindow),
  ]);
  const status = checked(day);
  if (status && (status.status !== "available" || status.note))
    block("Check the hold, booking or time restriction in Availability before saving.");
  const rows = (checked(managed) ?? []) as unknown as { id: string; end_at: string; invoices: { client_session_id: string } | null }[];
  const ids = new Set(rows.map((r) => r.invoices?.client_session_id));
  if (
    rows.some((r) => r.id !== existing?.id && Date.parse(r.end_at) > Date.parse(price.start)) ||
    checked(sessions)?.some((s) => !ids.has(s.id))
  )
    block("A nearby session may overlap. Check the calendar before booking.");
}
async function bundleFor({ db }: Context, price: Price, dueDays: number) {
  const { pkg } = price.card;
  const rows = (await listBundles(db)).filter((b) => b.package_key === pkg.key);
  if (rows.length > 1) block("Multiple booking presets match this package. Keep one preset for automatic review.");
  const saved = rows[0];
  const templates = checked(await db.from(CONTRACT_TEMPLATES_TABLE).select("*").is("archived_at", null).order("name")) as ContractTemplateRow[];
  const template = saved?.template_id ? templates.find((t) => t.id === saved.template_id) : templateForService(templates, pkg.service);
  if (!template || template.archived_at || (template.service_keys.length && !template.service_keys.includes(pkg.service)))
    block("Select an active agreement for this service in Booking bundles.");
  const gallery = saved?.gallery_settings ?? (BUILTIN_PRESETS.find((p) => p.id === pkg.service) ?? BUILTIN_PRESETS[0]).settings;
  return bundleSchema.parse({
    name: saved?.name ?? pkg.label,
    package_key: pkg.key,
    template_id: template.id,
    retainer_percent: saved?.retainer_percent ?? BOOKING_POLICY.retainerPercent,
    retainer_due_days: saved?.retainer_due_days ?? dueDays,
    balance_days_before: saved?.balance_days_before ?? 0,
    prep_subject: saved?.prep_subject ?? "Session preparation",
    prep_message: saved?.prep_message ?? "Please reply with any questions about your session.",
    questions: saved?.questions ?? [],
    gallery_settings: { ...gallery, privacy: "client_only" },
  });
}

function payments(f: Facts, total: number, today: string, bundle: Awaited<ReturnType<typeof bundleFor>>) {
  const balanceDue = f.balanceDue ?? addCalendarDays(f.date, -bundle.balance_days_before);
  const defaultDue = addCalendarDays(today, bundle.retainer_due_days);
  const retainerDue = f.retainerDue ?? (defaultDue > balanceDue ? balanceDue : defaultDue);
  if (retainerDue < today || balanceDue < retainerDue || balanceDue > f.date)
    block("Check both due dates. The balance must be due by the session.");
  const schedule = retainerSchedule(total, { retainerDue, balanceDue }, bundle.retainer_percent);
  if (f.retainer === null) return schedule;
  if (!f.retainer || f.retainer >= total || schedule.length !== 2) block("Enter a retainer between zero and the full total.");
  return schedule.map((item, index) => ({ ...item, amount_cents: index ? total - f.retainer! : f.retainer! }));
}

export async function review(ctx: Context, person: Inquiry, f: Facts, current?: Approval | null) {
  const { db, today } = ctx;
  const [settings, studio, places] = await Promise.all([loadInvoiceSettings(db), loadContractSettings(db), placesForChecks(db)]);
  const price = quote(f, settings.default_tax_rate_bps, places);
  if (Date.parse(price.start) <= Date.now()) block("Choose a future session time.");
  if (!price.card.county || /\b(tbd|unknown|maybe)\b/i.test(f.location)) block("Confirm the location and county.");
  const [bundle] = await Promise.all([bundleFor(ctx, price, settings.retainer_due_days), calendar(ctx, price, f, current)]);
  const base = await buildBundleReview(db, bundle, person.id, today);
  const schedule = payments(f, price.totalCents, today, bundle);
  const [deposit, balance] = schedule;
  const fields = {
    ...base.invoice.fields,
    client_name: f.name,
    location: f.location,
    city: price.card.city,
    county: price.card.county,
    session_date: f.date,
    session_time: f.time,
    due_date: schedule.at(-1)!.due_date,
    notes: f.notes,
    internal_notes: f.internal,
    review_reasons: [],
  };
  const extras = price.items
    .filter((x) => x.kind === "add_on")
    .map((x) => x.quantity + " × " + x.name)
    .join(", ");
  const variables = {
    ...base.contract.variables,
    SESSION_TIME: price.label,
    SESSION_DURATION: price.length,
    SESSION_DATE: formatLongDate(f.date),
    SESSION_LOCATION: f.location,
    CITY: fields.city,
    COUNTY: countyLabel(fields.county),
    DESCRIPTION_OF_SERVICES: [price.title, price.description, extras].filter(Boolean).join("\n"),
    ADD_ONS: extras || "None",
    TRAVEL_FEE: formatCents(price.travel),
    TOTAL_FEE: formatCents(price.totalCents),
    RETAINER: formatCents(deposit.amount_cents),
    RETAINER_DUE_DATE: formatLongDate(deposit.due_date),
    REMAINING: formatCents(balance?.amount_cents ?? 0),
    FINAL_DATE: formatLongDate(fields.due_date),
  };
  const deadline = studio.sign_within_days ? addCalendarDays(today, studio.sign_within_days) : f.date;
  const contract = {
    ...base.contract,
    variables,
    client_name: f.name,
    session_date: f.date,
    sign_by: deadline < f.date ? deadline : f.date,
    review_reasons: [],
  };
  const data = reviewSchema.parse({ bundle, invoice: { fields, items: price.items, schedule }, contract });
  validateReview(data);
  const rendered = renderContractText(contract.body, contractValues({ ...contract, contract_number: 0 }, studio, today), CONTRACT_FIELD_KEYS);
  const problems = [...checkInvoice(data.invoice, today, places).blockers, ...paymentSettingsProblems(settings)];
  if (contract.countersign_required && (studio.photographer_name.trim().length < 2 || !studio.photographer_email))
    problems.push("Complete Contract settings.");
  if (rendered.missing.length || rendered.unknown.length || rendered.text.length < 200 || /\bTBD\b/i.test(rendered.text))
    problems.push("Complete the agreement fields " + [...rendered.missing, ...rendered.unknown].join(", "));
  if (problems.length) block(problems[0]);
  const digest = createHash("sha256")
    .update(JSON.stringify([data, settings, studio, price.card]))
    .digest("hex");
  return {
    review: data,
    facts: f,
    digest,
    total: price.totalCents,
    start: price.start,
    end: price.end,
    gallery: materializePreset(bundle.gallery_settings),
    card: price.card,
    duration: price.duration,
    tax: price.taxCents,
    zone: price.zone,
  };
}
