import { permanentRedirect } from "next/navigation";
import { galleryPath } from "@/lib/portfolioRoutes";
import { buildPageMetadata } from "@/lib/seo/siteMetadata";
import PortfolioGallery from "./PortfolioGallery";

const page = {
  title: "Bay Area Photography Portfolio",
  description: "Portfolio of Bay Area graduation and couples photography by Chris Solorzano, with family and portrait sessions also featured.",
  path: "/portfolio",
};
export const metadata = buildPageMetadata(page);

type Params = Record<string, string | string[] | undefined>;

export default async function PortfolioPage({ searchParams }: { searchParams: Promise<Params> }) {
  const { category, ...filters } = await searchParams;
  const requestedCategory = typeof category === "string" ? category : undefined;
  const destination = galleryPath(requestedCategory);
  if (destination) {
    const query = new URLSearchParams();
    for (const [key, value] of Object.entries(filters)) {
      if (typeof value === "string") query.append(key, value);
      else value?.forEach(item => query.append(key, item));
    }
    permanentRedirect(query.size ? `${destination}?${query}` : destination);
  }
  return <PortfolioGallery page={page} requestedCategory={requestedCategory} />;
}
