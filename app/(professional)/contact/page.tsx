import { PUBLIC_PHOTO_SIZES } from "@/lib/publicPhotoSizes";
import type { Metadata } from "next";
import { buildPageMetadata } from "@/lib/seo/siteMetadata";
import Link from "next/link";
import { Suspense } from "react";
import OptimizedPhoto from "@/app/components/OptimizedPhoto";
import ContactClient from "./ContactClient";
import ContactStyles from "./ContactStyles";
import draftPhotos from "@/app/components/public-site/photos.json";
import { BOOKING_POLICY } from "@/lib/pricingCatalog";
import JsonLd from "@/app/components/JsonLd";
import { webPageEntity } from "@/lib/seo/schema";

const PAGE_TITLE = "Book a Bay Area Photography Session";
const SOCIAL_TITLE = `${PAGE_TITLE} | SoloXSnaps`;
const DESCRIPTION =
  "Inquire about graduation, couples, family, and event photography in the Bay Area. Send Chris Solorzano your date, location, and session type — most replies within 24 hours.";
const CONTACT_IMAGE = draftPhotos.contactCouples;
const EXPECTATIONS = [
  "Guided posing — no awkward standing around",
  "Fast, clear communication",
  "Private gallery delivered on time",
  "Bay Area location and campus expertise",
  `${BOOKING_POLICY.retainerPercent}% ${BOOKING_POLICY.retainerRefundability} retainer to reserve your session`,
];

// This route has its own opengraph-image.tsx, which Next injects as the share image.
export const metadata: Metadata = buildPageMetadata({
  title: PAGE_TITLE, socialTitle: SOCIAL_TITLE, description: DESCRIPTION, path: "/contact", image: null,
});

function ContactFormFallback() {
  return (
    <div className="contact-form-loading" aria-busy="true" aria-label="Loading inquiry form">
      <p className="contact-kicker">Loading inquiry form...</p>
      <div className="contact-loading-row">
        <div className="contact-loading-block" />
        <div className="contact-loading-block" />
      </div>
      <div className="contact-loading-row">
        <div className="contact-loading-block" />
        <div className="contact-loading-block" />
      </div>
      <div className="contact-loading-block contact-loading-message" />
    </div>
  );
}

function ContactSidebar() {
  return (
    <aside className="contact-sidebar" aria-label="Booking details">
      <figure className="contact-hero-media" data-reveal>
        <OptimizedPhoto
          src={CONTACT_IMAGE.src}
          alt={CONTACT_IMAGE.alt}
          sizes={PUBLIC_PHOTO_SIZES.contact}
          quality={90}
        />
        <figcaption>Mori Point · Pacifica</figcaption>
      </figure>
      <div className="contact-side-panel" data-reveal>
        <p className="contact-kicker">After you send</p>
        <h2>Check your inbox.</h2>
        <p>
          You will get a copy of your responses,
          and graduation inquiries also receive the graduation guide.
        </p>
      </div>
      <div className="contact-side-panel" data-reveal>
        <p className="contact-kicker">What to expect</p>
        <ul className="contact-expectation-list">
          {EXPECTATIONS.map((item) => (
            <li key={item}><span className="contact-check" aria-hidden="true">✓</span>{item}</li>
          ))}
        </ul>
      </div>
      <div className="contact-side-panel" data-reveal>
        <p className="contact-kicker">Helpful links</p>
        <h2>Plan before you send.</h2>
        <p>
          <Link href="/availability">View availability</Link>, read the{" "}
          <Link href="/faq">photography FAQ</Link>, or browse the{" "}
          <Link href="/grad-guide">graduation guide</Link>.
        </p>
      </div>
      <div className="contact-side-panel" data-reveal>
        <p className="contact-kicker">Instagram</p>
        <h2>@soloxsnaps</h2>
        <p>
          <a href="https://www.instagram.com/soloxsnaps" target="_blank" rel="noopener noreferrer">
            See recent work
          </a>
        </p>
      </div>
    </aside>
  );
}

export default function ContactPage() {
  return (
    <main className="contact-page">
      <ContactStyles />
      <JsonLd data={webPageEntity({ type: "ContactPage", name: PAGE_TITLE, description: DESCRIPTION, path: "/contact" })} />
      <section className="contact-shell contact-intro">
        <div>
          <h1 className="contact-title">Plan your <em>session.</em></h1>
          <p className="contact-copy">
            Tell me what you have in mind. I usually reply within 24 hours with availability and next steps.
          </p>
        </div>
      </section>

      <section className="contact-shell contact-layout">
        <div className="contact-form-panel">
          <Suspense fallback={<ContactFormFallback />}>
            <ContactClient />
          </Suspense>
        </div>
        <ContactSidebar />
      </section>
    </main>
  );
}
