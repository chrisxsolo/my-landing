import { BUNDLE_PACKAGES } from "@/lib/bookingBundles/catalog";
import { BUSINESS_TIME_ZONE } from "@/lib/extension/sessionDates";
import { formatClock, localToInstant, zoneAbbreviation } from "@/lib/invoiceDraft/localTime";
import { InvoiceError } from "@/lib/invoices/errors";
import { computeInvoiceTotals } from "@/lib/invoices/money";
import { addOnOptionsForService } from "@/lib/invoices/rateCard";
import type { InvoiceItemInput } from "@/lib/invoices/types";
import type { KnownPlace } from "@/lib/locations/places";
import { resolveSessionPlace } from "@/lib/locations/sessionPlace";
import { getGroupRatePerPerson, includedMinutesFor } from "@/lib/pricing";
import { PRICING_CATALOG } from "@/lib/pricingCatalog";
import { travelForLocation } from "@/lib/travelResolution";
import type { Facts } from "./model";

export function block(message: string): never {
  throw new InvoiceError("booking_review", 409, message);
}
export function appointment(date: string, time: string, duration: number) {
  const [h, m] = time.split(":").map(Number);
  const minute = h * 60 + m;
  const local = localToInstant(date, minute, BUSINESS_TIME_ZONE);
  if (local.status !== "ok") block("This Pacific time is skipped or repeated. Choose an unambiguous start.");
  return {
    start: local.instant.toISOString(),
    end: new Date(local.instant.getTime() + duration * 60000).toISOString(),
    zone: BUSINESS_TIME_ZONE,
    label: formatClock(minute) + " " + zoneAbbreviation(local.instant, BUSINESS_TIME_ZONE),
  };
}
export function rate(f: Facts, places?: readonly KnownPlace[]) {
  const pkg = BUNDLE_PACKAGES.find((p) => p.key === f.packageKey);
  if (!pkg) block("Choose a current package. Custom quotes require manual review.");
  const group = pkg.service === "graduation" && f.people > 1;
  const perPerson = group ? getGroupRatePerPerson(f.people) : null;
  if (group && (!perPerson || f.packageKey !== "graduation:standard"))
    block("Use standard graduation for groups of 2–8. Larger groups need a custom quote.");
  const duration = group
    ? includedMinutesFor(f.people)
    : (pkg.duration ?? (pkg.service === "proposal" ? PRICING_CATALOG.couples.packages.proposal.maxDurationMinutes : null));
  if (!duration) block("Confirm package length manually.");
  const travel = travelForLocation(f.location, places);
  const fee = travel?.kind === "verified" ? travel.fee * 100 : travel?.kind === "included" ? 0 : null;
  const place = resolveSessionPlace(f.location, places);
  return {
    pkg,
    duration,
    base: perPerson ? perPerson * 100 * f.people : pkg.cents,
    fee,
    group,
    city: place.city ?? "",
    county: place.county.name || f.county,
    travelClass: travel?.kind ?? "unknown",
  };
}
export function quote(f: Facts, tax: number, places?: readonly KnownPlace[]) {
  const card = rate(f, places);
  const { pkg, group } = card;
  const travel = f.travel ?? card.fee;
  if (travel === null) block("Travel is unknown. Enter the agreed travel charge and a reason.");
  if ((f.base !== null || f.travel !== null || f.discount || f.retainer !== null) && f.reason.length < 3)
    block("Add a reason for the custom price or retainer.");
  const options = addOnOptionsForService(pkg.service);
  const extras = Object.entries(f.extras)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([key, quantity]) => {
      const option = options.find((o) => o.key === key);
      if (!option || (pkg.service === "proposal" && key === "extra30Minutes")) block("This add-on needs a custom quote.");
      return { kind: "add_on" as const, catalog_key: key, name: option.label, description: "", quantity, unit_cents: option.unitCents };
    });
  const duration = card.duration + (f.extras.extra30Minutes ?? 0) * 30;
  if (
    pkg.service === "graduation" &&
    f.extras.extra30Minutes &&
    (pkg.key === "graduation:mini" || !(PRICING_CATALOG.graduation.durationRules.allowedMinutes as readonly number[]).includes(duration))
  )
    block("Choose a standard graduation package and a supported session length.");
  const title = group ? "Group graduation · " + f.people + " graduates" : pkg.label;
  const length = (pkg.service === "proposal" ? "Up to " : "") + duration + " minutes";
  const description = [
    length,
    group
      ? "At least " + PRICING_CATALOG.graduation.groupMinimumImagesPerPerson + " edited images per graduate"
      : pkg.description.split(" · ").find((part) => part.startsWith("At least")),
  ]
    .filter(Boolean)
    .join(" · ");
  const items: InvoiceItemInput[] = [
    { kind: "package", name: title, description, quantity: 1, catalog_key: pkg.key, unit_cents: f.base ?? card.base },
  ];
  if (travel)
    items.push({
      kind: "travel",
      name: "Travel",
      description: "Travel to " + f.location,
      catalog_key: f.location,
      quantity: 1,
      unit_cents: travel,
    });
  items.push(...extras);
  if (f.discount) items.push({ kind: "discount", name: "Discount", description: "", catalog_key: "", quantity: 1, unit_cents: f.discount });
  const totals = computeInvoiceTotals(items, tax);
  if (totals.totalCents <= 0) block("Check the discount and session price.");
  return { ...totals, items, card, travel, duration, length, title, description, ...appointment(f.date, f.time, duration) };
}
