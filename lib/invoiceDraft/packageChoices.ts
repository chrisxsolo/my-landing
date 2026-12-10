// The lengths a booking's package can be switched to in the extension panel.
// Each is a package the rate card sells to internal tools, unpublished ones
// included; choosing one only sets the session length, and the draft is then
// resolved again by the same rules that priced it the first time.

import { couplesCatalogPackages, engagementBookingPackages } from "../packageCatalog";
import { GRAD_PACKAGES, MINI_MAX_PEOPLE, graduationPackageFor } from "../pricing";
import { SUPPORTED_SOLO_MINUTES } from "./packageEvidence";
import type { InvoiceServiceKey } from "./session";

export interface PackageChoice { label: string; durationMinutes: number }

const COUPLES_PORTRAIT_KEYS = new Set(["mini", "1hr", "signature"]);

const timed = (label: string, durationMinutes: number | null): PackageChoice[] => (durationMinutes === null ? [] : [{ label, durationMinutes }]);

/** The packages this service offers by length; empty when the service has one package or is quoted by hand. */
export function packageChoicesFor(serviceKey: InvoiceServiceKey | null, people: number): PackageChoice[] {
  switch (serviceKey) {
    case "engagement":
      return engagementBookingPackages().flatMap((pkg) => timed(pkg.label, pkg.durationMinutes));
    case "couples":
      return couplesCatalogPackages("internal").filter((pkg) => COUPLES_PORTRAIT_KEYS.has(pkg.key)).flatMap((pkg) => timed(pkg.label, pkg.durationMinutes));
    case "graduation":
      return people > MINI_MAX_PEOPLE ? [] : SUPPORTED_SOLO_MINUTES.map((minutes) => ({ label: `${GRAD_PACKAGES[graduationPackageFor(minutes)].label}, ${minutes} minutes`, durationMinutes: minutes }));
    default:
      return [];
  }
}
