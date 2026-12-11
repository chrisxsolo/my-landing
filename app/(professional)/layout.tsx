import PublicShell from "@/app/components/public-site/DraftShell";
import ScrollReveal from "@/app/components/ScrollReveal";
import VisitorTracker from "@/app/components/VisitorTracker";
import PricingPhotoWarmup from "@/app/components/PricingPhotoWarmup";
import PublicPhotoWarmup from "@/app/components/PublicPhotoWarmup";
import { getPortfolioData, getSiteSettings } from "@/lib/professionalData";
import { getPricingPhotoManifest } from "@/lib/pricingPhotos";

export default async function ProfessionalLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  const [{ images }, settings] = await Promise.all([
    getPortfolioData(), getSiteSettings(),
  ]);
  return (
    <PublicShell>
      <VisitorTracker />
      <PricingPhotoWarmup manifest={getPricingPhotoManifest(images, settings)} />
      <PublicPhotoWarmup />
      <ScrollReveal />

      {children}


    </PublicShell>
  );
}
