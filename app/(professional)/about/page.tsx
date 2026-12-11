import { ABOUT_CSS } from "./aboutStyles";
import type { Metadata } from "next";
import { buildPageMetadata } from "@/lib/seo/siteMetadata";
import Link from "next/link";
import OptimizedPhoto from "@/app/components/OptimizedPhoto";
import { BOOKING_POLICY, PRICING_CATALOG } from "@/lib/pricingCatalog";
import AboutFactsCard from "@/app/components/AboutFactsCard";
import AboutTimeline from "@/app/components/AboutTimeline";
import {
  ABOUT_FACT_CONTENT_KEY,
  ABOUT_FACT_ORDER_KEY,
  ABOUT_PHOTOS_TABLE,
  ABOUT_PORTRAIT_ALT,
  ABOUT_PORTRAIT_SRC,
  orderAboutFacts,
  resolveAboutFacts,
  type AboutPhotoMap,
} from "@/lib/aboutFacts";
import { createSupabaseServerClient } from "@/lib/supabaseServer";
import { resolveAboutPhotoUrl } from "@/lib/aboutPhotoUrl";
import JsonLd from "@/app/components/JsonLd";
import { profileGraph } from "@/lib/seo/schema";

// ISR: photos uploaded in the Darkroom appear within the hour, or immediately
// via the admin revalidate ping (see /api/admin/revalidate).
export const revalidate = 3600;

export const metadata: Metadata = buildPageMetadata({
  title: "About Chris Solorzano, Bay Area Photographer",
  description: "Meet Chris Solorzano, the San Francisco photographer behind SoloXSnaps: guided graduation, couples, and family sessions across the Bay Area.",
  path: "/about",
  type: "profile",
});

// ── PORTRAIT PHOTO ────────────────────────────────────────────────────────────
// To change: drop a new file in public/images/about/ (or paste a Supabase URL).
const portrait = ABOUT_PORTRAIT_SRC;

const TURNAROUND_WEEKS = PRICING_CATALOG.standardTurnaroundDays / 7;
// Package-aware, never one number for every service.
const GALLERY_MINIMUMS = [
  `${PRICING_CATALOG.graduation.standardMinimumImages}+ for graduation`,
  `${PRICING_CATALOG.couples.packages.mini.minimumImages}+ for a couples mini`,
  `${PRICING_CATALOG.couples.packages["1hr"].minimumImages}+ for a 1-hour couples session`,
  `${PRICING_CATALOG.families.packages.standard.minimumImages}+ for a family session`,
].join(", ");

// ── PROCESS STEPS ─────────────────────────────────────────────────────────────
// Format: ["number", "Step name", "Description"]
const process = [
  ["01", "Inquiry to booking", `Send the date, campus, and headcount. Most inquiries receive a response within 24 hours, with availability, pricing, and next steps. A ${BOOKING_POLICY.retainerPercent}% ${BOOKING_POLICY.retainerRefundability} retainer reserves the session.`],
  ["02", "Session day",         "Campus route, light, and timing are planned before you arrive. I give clear direction throughout so you're never stuck wondering what to do."],
  ["03", "Gallery delivery", `Professionally edited images delivered to a private online gallery within ${TURNAROUND_WEEKS} weeks: ${PRICING_CATALOG.graduation.standardMinimumImages}+ for a standard graduation session, with each package's minimum listed on its pricing page. Clean download link, easy sharing.`],
];



async function getAboutPhotos(): Promise<AboutPhotoMap> {
  try {
    const supabase = createSupabaseServerClient();
    const { data, error } = await supabase
      .from(ABOUT_PHOTOS_TABLE)
      .select("fact_slug,image_url,alt_text");
    if (error) throw error;
    const map: AboutPhotoMap = {};
    for (const row of data ?? []) {
      const url = resolveAboutPhotoUrl(row.image_url);
      if (url) map[row.fact_slug] = { url, alt: row.alt_text };
    }
    return map;
  } catch (error) {
    console.error("[about] failed to load fact photos, rendering text-only", error);
    return {};
  }
}

// Admin-saved fact text and order. Falls back to the defaults in aboutFacts.ts
// when either setting is unset or unreadable.
async function getAboutFacts() {
  try {
    const supabase = createSupabaseServerClient();
    const { data, error } = await supabase
      .from("site_settings")
      .select("key,value")
      .in("key", [ABOUT_FACT_ORDER_KEY, ABOUT_FACT_CONTENT_KEY]);
    if (error) throw error;

    let storedOrder: unknown = null;
    let storedContent: unknown = null;
    for (const setting of data ?? []) {
      if (!setting.value) continue;
      const parsed = JSON.parse(setting.value);
      if (setting.key === ABOUT_FACT_ORDER_KEY) storedOrder = parsed;
      if (setting.key === ABOUT_FACT_CONTENT_KEY) storedContent = parsed;
    }
    return orderAboutFacts(storedOrder, resolveAboutFacts(storedContent));
  } catch (error) {
    console.error("[about] failed to load fact text/order, using defaults", error);
    return orderAboutFacts(null);
  }
}

export default async function ProfessionalAboutPage() {
  const [aboutPhotos, orderedFacts] = await Promise.all([getAboutPhotos(), getAboutFacts()]);
  return (
    <main className="about-page">
      <style>{ABOUT_CSS}</style>
      {/* ProfilePage whose subject is the photographer entity cited by every post. */}
      <JsonLd data={profileGraph(portrait)} />

      <section className="about-hero">
        <div className="about-shell about-intro">
          <div>
            <p className="about-kicker">Behind SoloXSnaps</p>
            <h1 className="about-hero-title">I&rsquo;m Chris Solorzano.</h1>
            <p className="about-hero-sub">
              I photograph graduations and couples across the Bay Area. If being in front
              of a camera feels awkward, I&rsquo;ll guide you through it.
            </p>
            <Link href="/portfolio" className="about-link">Explore my portfolio</Link>
          </div>
          <figure className="about-photo">
            <div className="about-portrait-wrap">
              <OptimizedPhoto
                src={portrait}
                alt={ABOUT_PORTRAIT_ALT}
                sizes="(max-width: 700px) min(460px, 90vw), 380px"
                quality={90}
                priority
              />
            </div>
            <figcaption>Chris Solorzano, photographer behind SoloXSnaps</figcaption>
          </figure>
        </div>
      </section>

      <section className="about-bio">
        <div className="about-shell about-bio-grid">
          <h2 className="about-section-title">You don&rsquo;t need to know how to pose.</h2>
          <div className="about-bio-text">
            {/* ── Edit bio text here ── */}
            <p className="about-body">
              Most clients tell me they feel awkward in front of the camera. That&rsquo;s completely normal —
              and it&rsquo;s exactly why I do this the way I do. I guide you through the entire session so
              you always know what to do next. There&rsquo;s no standing around hoping something looks right.
            </p>
            <p className="about-body">
              My work is focused on Bay Area graduation and couples portraits, with family and individual sessions also available.
              I know the light at Sather Gate in the morning, the best spots at SJSU before crowds
              arrive, and how to keep a group session from turning into chaos. That location knowledge
              is part of what you&rsquo;re booking.
            </p>
            <p className="about-body">
              The experience is efficient, premium, and genuinely easy. Inquiry to gallery delivery —
              you&rsquo;ll always know where things stand.
            </p>
            <Link href="/contact" className="about-link">Work with me</Link>
          </div>
        </div>
      </section>

      {/* ── OFF THE CLOCK ────────────────────────────────────────────────────────
           Rotating personal facts card. Text and photos are managed from the
           Darkroom "About Page" tab, with defaults in lib/aboutFacts.ts. */}
      <AboutFactsCard facts={orderedFacts} photos={aboutPhotos} />

      {/* ── THE ROAD HERE ────────────────────────────────────────────────────────
           Photography-journey timeline. Entries live in lib/aboutFacts.ts. */}
      <AboutTimeline />

      {/* ── APPROACH ─────────────────────────────────────────────────────────────
           2-column layout: sticky label (left), paragraphs (right).
           To change text: edit the <p> tags inside about-approach-body. */}
      <section className="about-approach">
        <div className="about-shell about-approach-grid">
          <div className="about-approach-label" data-reveal="left">
            <p className="about-section-kicker">Approach</p>
            <h2 className="about-section-title">Highly directed. Completely natural.</h2>
          </div>
          <div className="about-approach-body" data-reveal data-delay="2">
            {/* ── Edit approach paragraphs here ── */}
            <p>
              Before the session, I plan the campus route around light and ceremony timing so we&rsquo;re
              never rushing or guessing. On shoot day, I give clear, specific direction — move your
              weight here, look this way, laugh at that — so you spend your time feeling good, not
              standing awkwardly wondering what to do with your hands.
            </p>
            <p>
              That direction is what produces natural-looking photos. It sounds like a contradiction,
              but the more guided the session, the more relaxed and genuine the expressions become.
              People stop thinking about the camera and start being themselves.
            </p>
            <p>
              After the session, you get a private online gallery of professionally edited images (the
              minimum depends on your package: {GALLERY_MINIMUMS}), a clean download link, and a{" "}
              {TURNAROUND_WEEKS}-week turnaround. Communication throughout is fast, clear,
              and low-friction — no chasing, no guessing, no surprises.
            </p>
          </div>
        </div>
      </section>

      {/* ── PROCESS ───────────────────────────────────────────────────────────────
           Numbered glass cards. Defined in the `process` array at top of file.
           To add a step: add another entry to `process`. */}
      <section className="about-process">
        <div className="about-shell about-process-grid">
          <div className="about-process-label">
            <p className="about-section-kicker">How it works</p>
            <h2 className="about-section-title">A simple rhythm from first note to final gallery.</h2>
          </div>
          <div>
            {process.map(([number, name, body], i) => (
              <div key={name} className="about-step" data-reveal data-delay={String(i + 1)}>
                <span className="about-step-num">{number}</span>
                <div>
                  <h3 className="about-step-name">{name}</h3>
                  <p className="about-step-body">{body}</p>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ── CTA STRIP ─────────────────────────────────────────────────────────────
           Frosted glass card centered on light gray background. */}
      <section className="about-cta">
        <div className="about-shell">
          <div style={{ display: "flex", justifyContent: "center" }}>
            <div className="about-cta-card glass-shimmer" data-reveal>
              <h2 className="about-cta-title">Ready to see what this could look like for you?</h2>
              <p className="about-cta-sub">Share your date and session idea. I&rsquo;ll handle the rest.</p>
              <div className="about-cta-buttons">
                <Link href="/contact"  className="about-link">Get in touch</Link>
                <Link href="/portfolio" className="about-link" data-ghost="">View the work</Link>
              </div>
            </div>
          </div>
        </div>
      </section>
    </main>
  );
}
