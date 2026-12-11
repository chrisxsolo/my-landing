import { galleryPath } from "@/lib/portfolioRoutes";
import type { PageMetadataInput } from "@/lib/seo/siteMetadata";
import FilterLink from "./_components/FilterLink";
import PortfolioSpread from "./_components/PortfolioSpread";
import { redirect } from "next/navigation";
import OptimizedPhoto from "@/app/components/OptimizedPhoto";
import { FALLBACK_CATEGORIES, getPortfolioData, type PortfolioImage, type PortfolioCategory } from "@/lib/professionalData";
import { getPortfolioSchoolsByUrl } from "@/lib/pagePhotos/publicPages";
import {
  getFeaturedTestimonials,
  getFeaturedTestimonialsForCategory,
  type FeaturedTestimonial,
} from "@/lib/testimonialsData";
import { getPortfolioCategoryContent } from "@/lib/portfolioCategoryContent";
import { getPortfolioCaseStudies, type PortfolioCaseStudy } from "@/lib/portfolioCaseStudies";
import CategoryProof from "@/app/(professional)/portfolio/_components/CategoryProof";
import PortfolioSchoolLinks from "@/app/(professional)/portfolio/_components/PortfolioSchoolLinks";
import PortfolioSchoolFilter from "@/app/(professional)/portfolio/_components/PortfolioSchoolFilter";
import CaseStudies from "@/app/(professional)/portfolio/_components/CaseStudies";
import PortfolioCtaPair from "@/app/(professional)/portfolio/_components/PortfolioCtaPair";
import album from "./Album.module.css";
import styles from "@/app/(professional)/portfolio/Portfolio.module.css";
import ContentEventBeacon from "@/app/components/ContentEventBeacon";
import { COUPLES_CATEGORY_SLUG } from "@/lib/couplesRoutes";
import JsonLd from "@/app/components/JsonLd";
import { personRef, webPageEntity } from "@/lib/seo/schema";

const CURATED_LIMIT = 30;
const FIRST_ROW_PHOTOS = 4;
// Tie the focal point to the photo, even when the featured order changes.
const WOODLAND_PORTRAIT = "408841f140de331a020ba2fb6741566af8a6c494d5fcf3f675790539b5894003.jpg";

type Props = {
  page: PageMetadataInput;
  requestedCategory?: string;
  school?: string;
};

async function loadGallery({ requestedCategory, school }: Props) {
  const [{ categories: storedCategories, images: rawImages }, schoolsByUrl] = await Promise.all([
    getPortfolioData(),
    getPortfolioSchoolsByUrl(),
  ]);
  const categories = storedCategories.some((category) => category.slug === COUPLES_CATEGORY_SLUG)
    ? storedCategories
    : [...storedCategories, ...FALLBACK_CATEGORIES.filter((category) => category.slug === COUPLES_CATEGORY_SLUG)];
  // School chips use the same resolved school as the /grads pages (photo tag,
  // then Content Engine session, then a single school named in the caption).
  const images = rawImages.map((img) => ({ ...img, school: schoolsByUrl[img.image_url] ?? null }));
  const selected = categories.find((category) => category.slug === requestedCategory);
  if (requestedCategory && !selected) redirect("/portfolio");
  const selectedCategory = selected?.slug;

  // Grad school sub-filter — only meaningful on the grads view. Slugs that
  // actually have tagged photos drive the chip row; an unknown ?school is ignored.
  const isGrads = selectedCategory === "grads";
  const availableSchoolSlugs = isGrads
    ? Array.from(
        new Set(images.filter((img) => img.category_slug === "grads" && img.school).map((img) => img.school as string)),
      )
    : [];
  const activeSchool =
    isGrads && school && availableSchoolSlugs.includes(school) ? school : undefined;

  const filtered = selectedCategory
    ? images.filter((img) => img.category_slug === selectedCategory)
    : images;
  const categoryImages = activeSchool ? filtered.filter((img) => img.school === activeSchool) : filtered;
  const totalInView = categoryImages.length;
  // Give each category a share of the unfiltered wall.
  const perCategory = Math.max(1, Math.ceil(CURATED_LIMIT / Math.max(categories.length, 1)));
  const curated = selectedCategory ? categoryImages : categories.flatMap((cat) =>
    images.filter((img) => img.category_slug === cat.slug).slice(0, perCategory));
  const displayImages = curated.slice(0, CURATED_LIMIT);
  const content = getPortfolioCategoryContent(selectedCategory);
  const [testimonials, caseStudies]: [FeaturedTestimonial[], PortfolioCaseStudy[]] = await Promise.all([
    selectedCategory
      ? getFeaturedTestimonialsForCategory(selectedCategory, 3)
      : getFeaturedTestimonials(3),
    getPortfolioCaseStudies(selectedCategory),
  ]);
  return { selected, categories, displayImages, totalInView, activeSchool, availableSchoolSlugs, content, testimonials, caseStudies };
}

type Gallery = Awaited<ReturnType<typeof loadGallery>>;

export default async function PortfolioGallery(props: Props) {
  const { page } = props;
  const gallery = await loadGallery(props);
  const { selected, displayImages, activeSchool, availableSchoolSlugs, content, testimonials, caseStudies } = gallery;
  const selectedCategory = selected?.slug;
  return (
    <main className={styles.portfolioPage}>
      <ContentEventBeacon contentType="portfolio" contentId="portfolio" />
      <JsonLd data={webPageEntity({
        type: "CollectionPage", name: page.title, path: page.path,
        description: page.description,
        mainEntity: {
          "@type": "ImageGallery",
          name: page.title,
          associatedMedia: displayImages.slice(0, 24).map((image) => ({
            "@type": "ImageObject", contentUrl: image.image_url, caption: image.alt, creator: personRef(),
          })),
        },
      })} />
      <Cover {...gallery} />

      {selectedCategory === "grads" && (
        <PortfolioSchoolFilter availableSlugs={availableSchoolSlugs} activeSchool={activeSchool} />
      )}

      <PhotoWall selected={selected} displayImages={displayImages} />

      <SessionDetails content={content} />

      <CaseStudies
        studies={caseStudies}
        pricingHref={content.pricingHref}
        pricingLabel={content.pricingLabel}
      />

      {selectedCategory === "grads" && <PortfolioSchoolLinks />}

      <CategoryProof testimonials={testimonials} />

      <PortfolioCtaPair pricingHref={content.pricingHref} pricingLabel={content.pricingLabel} />
    </main>
  );
}

function SessionDetails({ content }: Pick<Gallery, "content">) {
  return (
    <section className={styles.portIntro} aria-label="What to expect">
      <div className={styles.portIntroInner}>
        <div className={styles.portIntroLead} data-reveal>
          <p className={styles.portIntroEyebrow}>{content.eyebrow}</p>
          <h2 className={styles.portIntroHeading}>{content.heading}</h2>
          <p className={styles.portIntroBody}>{content.body}</p>
        </div>
        <dl className={styles.portIntroDetails} data-reveal>
          {content.details.map((detail) => (
            <div key={detail.label} className={styles.portIntroDetail}>
              <dt className={styles.portIntroDetailLabel}>{detail.label}</dt>
              <dd className={styles.portIntroDetailValue}>{detail.value}</dd>
            </div>
          ))}
        </dl>
      </div>
    </section>
  );
}

function Cover({ selected, categories, displayImages, totalInView }: Gallery) {
  const heroImage = displayImages[0] ?? null;
  const companion = displayImages.find((image) => image.category_slug !== heroImage?.category_slug) ?? displayImages[1];
  const heroBg = heroImage?.image_url ?? null;
  return (
    <section className={album.cover} aria-labelledby="portfolio-title">
      <div className={album.header}>
        <h1 id="portfolio-title">
          {selected ? <>{selected.name} <em>portfolio</em></> : <>Selected <em>work</em></>}
        </h1>
        <Filters categories={categories} selectedCategory={selected?.slug} />
      </div>
      {heroBg && heroImage && (
        <PortfolioSpread id={`${heroImage.id}-${companion?.id ?? "single"}`}>
          <div>
            <OptimizedPhoto
              src={heroBg}
              alt={heroImage.alt}
              className={heroBg.endsWith(WOODLAND_PORTRAIT) ? album.woodland : undefined}
              sizes={companion
                ? "(max-width: 760px) calc(62vw - 23px), (max-width: 1580px) calc(62vw - 55px), 930px"
                : "(max-width: 760px) calc(100vw - 32px), (max-width: 1580px) calc(100vw - 80px), 1500px"}
              priority
              quality={90}
            />
          </div>
          {companion && (
            <div>
              <OptimizedPhoto
                src={companion.image_url}
                alt={companion.alt}
                sizes="(max-width: 760px) calc(38vw - 14px), (max-width: 1580px) calc(38vw - 35px), 563px"
                loading="eager"
                quality={85}
              />
            </div>
          )}
        </PortfolioSpread>
      )}
      <div className={album.caption}>
        <p className={album.description}>
          {selected?.description ?? "Graduation, couples, and family sessions across the Bay Area."}
        </p>
        <span className={styles.portCountBadge}>
          {displayImages.length < totalInView
            ? `Curated · ${displayImages.length} of ${totalInView}`
            : `${displayImages.length} ${displayImages.length === 1 ? "photo" : "photos"}`}
        </span>
      </div>
    </section>
  );
}

function Filters({ categories, selectedCategory }: { categories: PortfolioCategory[]; selectedCategory?: string }) {
  return (
    <nav className={styles.portFilterRow} aria-label="Portfolio filters">
      <FilterLink
        prefetch
        href="/portfolio"
        className={styles.portFilterLink}
        aria-current={!selectedCategory ? "page" : undefined}
      >
        All
      </FilterLink>
      {categories.map((cat) => (
        <FilterLink
          key={cat.slug}
          prefetch
          href={galleryPath(cat.slug) ?? `/portfolio?category=${encodeURIComponent(cat.slug)}`}
          className={styles.portFilterLink}
          aria-current={selectedCategory === cat.slug ? "page" : undefined}
        >
          {cat.name}
        </FilterLink>
      ))}
    </nav>
  );
}

function PhotoWall({ selected, displayImages }: { selected?: PortfolioCategory; displayImages: PortfolioImage[] }) {
  return (
    <section className={styles.portGallery} aria-label={`${selected?.name ?? "Selected work"} photos`}>
      {displayImages.length > 0 ? (
        <div className={album.wall}>
          {displayImages.map((image, index) => (
            <figure key={image.id} className={album.print} data-reveal style={image.width && image.height ? { aspectRatio: image.width / image.height } : undefined} data-category={image.category_slug}>
              <OptimizedPhoto
                src={image.image_url}
                alt={image.alt}
                className={album.image}
                sizes="(max-width: 760px) 48vw, (max-width: 980px) 32vw, (max-width: 1540px) 24vw, 364px"
                loading={index < FIRST_ROW_PHOTOS ? "eager" : "lazy"}
                quality={75}
              />
            </figure>
          ))}
        </div>
      ) : (
        <div className={styles.portEmpty}>No photos in this category yet.</div>
      )}
    </section>
  );
}
