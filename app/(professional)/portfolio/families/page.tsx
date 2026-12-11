import { FAMILY_PORTFOLIO_PATH } from "@/lib/portfolioRoutes";
import { buildPageMetadata } from "@/lib/seo/siteMetadata";
import PortfolioGallery from "../PortfolioGallery";

const page = {
  title: "Bay Area Family Photography Portfolio",
  description: "See family portraits by Chris Solorzano at Bay Area beaches and parks, from playful moments with toddlers to photos of the whole family. Explore session pricing.",
  path: FAMILY_PORTFOLIO_PATH,
};
export const metadata = buildPageMetadata(page);

export const revalidate = 3600;

export default function FamilyPortfolio() {
  return <PortfolioGallery page={page} requestedCategory="families" />;
}
