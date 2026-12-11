import type { Metadata } from "next";
import { buildPageMetadata } from "@/lib/seo/siteMetadata";
import JsonLd from "@/app/components/JsonLd";
import { siteGraph } from "@/lib/seo/schema";
import { About, Closing, Hero, Process, RecentWork, Sessions } from "@/app/components/public-site/Sections";
import { getHomepagePhotos } from "@/app/components/public-site/homepagePhotos";

export const revalidate = 3600;

// Short enough to show in full in search results (~60 chars with the suffix);
// the H1 carries the full "San Francisco & Bay Area" phrasing.
const PAGE_TITLE = "San Francisco Graduation & Couples Photographer";
const SOCIAL_TITLE = `${PAGE_TITLE} | SoloXSnaps`;
const description =
  "Graduation and couples photographer in San Francisco and the Bay Area, plus family and maternity sessions. Guided posing and transparent pricing.";
// 1200x630 crop for link previews (iMessage, Instagram, Facebook, X).
const SOCIAL_IMAGE = "/images/about/chris-solorzano-sunset-beach-og.jpg";


export const metadata: Metadata = buildPageMetadata({
  title: PAGE_TITLE,
  socialTitle: SOCIAL_TITLE,
  description,
  path: "/",
  keywords: [
    "Bay Area graduation photographer",
    "Bay Area couples photographer",
    "San Francisco graduation photographer",
    "San Francisco couples photographer",
    "San Francisco photographer",
    "graduation photography Bay Area",
    "Chris Solorzano photographer",
  ],
  image: { url: SOCIAL_IMAGE, width: 1200, height: 630, alt: "San Francisco photographer Chris Solorzano" },
});

export default async function ProfessionalHomePage() {
  const { photos, portrait, featured, closing } = await getHomepagePhotos();
  return <main className="editorial-home">
    <JsonLd data={siteGraph(photos.hero.src)} />
    <Hero photos={photos} /><Sessions photos={photos} /><RecentWork photos={photos} featured={featured} />
    <About portrait={portrait} /><Process /><Closing photos={photos} image={closing} />
  </main>;
}
