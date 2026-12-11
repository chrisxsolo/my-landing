import { couplesCatalogPackages } from "@/lib/packageCatalog";
import { PRICING_CATALOG as P } from "@/lib/pricingCatalog";

export interface BundlePackage { key: string; service: string; label: string; cents: number; description: string; duration: number | null }
function entry(key: string, service: string, pkg: { label: string; price: number; durationMinutes?: number | null; minimumImages?: number | null }): BundlePackage {
  const duration = pkg.durationMinutes ?? null;
  const description = [duration ? `${duration} minutes` : "", pkg.minimumImages ? `At least ${pkg.minimumImages} edited images` : ""].filter(Boolean).join(" · ");
  return { key, service, label: pkg.label, cents: Math.round(pkg.price * 100), description, duration };
}
/** Only fixed-price catalog packages: hand-quoted services stay in the invoice editor. */
export const BUNDLE_PACKAGES: BundlePackage[] = [
  ...Object.entries(P.graduation.packages).map(([key, pkg]) => entry(`graduation:${key}`, "graduation", pkg)),
  ...couplesCatalogPackages("internal").map((pkg) => entry(`couples:${pkg.key}`, pkg.key.startsWith("engagement") ? "engagement" : pkg.key === "proposal" ? "proposal" : "couples", pkg)),
  ...Object.entries(P.families.packages).map(([key, pkg]) => entry(`family:${key}`, key === "extended" ? "extended-family" : "family", pkg)),
  entry("maternity", "maternity", P.maternity),
];
