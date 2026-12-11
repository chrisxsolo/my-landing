import { GRAD_PORTFOLIO_PATH } from "@/lib/portfolioRoutes";
import { buildPageMetadata } from "@/lib/seo/siteMetadata";
import PortfolioGallery from "../PortfolioGallery";

const page = {
  title: "Bay Area Graduation Photography Portfolio",
  description: "Browse graduation portraits by Chris Solorzano at UC Berkeley, Santa Clara University and other Bay Area campuses. Filter by school and see grad session pricing.",
  path: GRAD_PORTFOLIO_PATH,
};
export const metadata = buildPageMetadata(page);

export default async function GraduationPortfolio({ searchParams }: {
  searchParams: Promise<{ school?: string | string[] }>;
}) {
  const { school } = await searchParams;
  return <PortfolioGallery page={page} requestedCategory="grads" school={typeof school === "string" ? school : undefined} />;
}
