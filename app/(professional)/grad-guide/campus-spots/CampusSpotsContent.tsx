// Server component — spots arrive as props from the page's cached read, so the
// article and photos are in the initial HTML with no browser Supabase fetch.
import { PUBLIC_PHOTO_SIZES } from "@/lib/publicPhotoSizes";
import Link from "next/link";
import OptimizedPhoto from "@/app/components/OptimizedPhoto";
import { GRAD_GUIDE_CSS, GG_SQUIGGLE_PATH } from "@/lib/gradGuide";
import type { LocationSpot } from "@/lib/gradGuideData";
import { GRAD_SCHOOL_LINKS, type GradSchoolLink } from "@/lib/portfolioCategoryContent";

const SCHOOL_ORDER = ["sjsu", "berkeley", "sfsu", "csueb", "usf"];

const SCHOOL_META: Record<string, { emoji: string; tagline: string }> = {
  sjsu:     { emoji: "🏫", tagline: "The SJSU sign, Tower Hall, and the 7th Street palms" },
  berkeley: { emoji: "🐻", tagline: "Sather Gate, Doe Library, and the Campanile" },
  sfsu:     { emoji: "🌉", tagline: "The entrance sign at 19th and Holloway" },
  csueb:    { emoji: "🦅", tagline: "The East Bay letters sign" },
  usf:      { emoji: "⛪", tagline: "St. Ignatius, Gleeson Library, and a sunset finish at Lone Mountain" },
};

// Maps this guide's internal school_id to the live /grads/<slug> route segment
// (note: school_id keys differ from URL slugs — berkeley→uc-berkeley, sfsu→sf-state).
const SCHOOL_SLUGS: Record<string, string> = {
  sjsu: "sjsu",
  berkeley: "uc-berkeley",
  sfsu: "sf-state",
  csueb: "csueb",
  usf: "usf",
};

const MARQUEE = ["San Jose State", "UC Berkeley", "SF State", "Cal State East Bay", "USF", "Best Spots", "Golden Hour", "Campus Shoots"];
const marquee = [...MARQUEE, ...MARQUEE];

// Campuses with a live /grads/<slug> page but no spot section on this hub.
// Listing them here keeps every school reachable from the guide.
function OtherSchools({ schools }: { schools: GradSchoolLink[] }) {
  if (schools.length === 0) return null;
  const separator = (index: number) =>
    index === schools.length - 1 ? null : index === schools.length - 2 ? " and " : ", ";
  return (
    <section className="gg-section">
      <div className="gg-shell">
        <p className="gg-sec-kicker" data-reveal>Also photographed</p>
        <h2 className="gg-sec-title" data-reveal>More Bay Area campuses</h2>
        <p className="gg-sec-sub" data-reveal>
          I also photograph graduates at{" "}
          {schools.map((school, index) => (
            <span key={school.href}>
              <Link href={school.href} className="gg-inline-link">{school.label}</Link>
              {separator(index)}
            </span>
          ))}
          . Each campus page lists the spots I&rsquo;ve photographed there, plus timing and booking.
        </p>
      </div>
    </section>
  );
}

// Every spot is one Chris recorded (location_spots, or a school's location
// guide via guideSpots.ts). A school with no recorded spots gets no section.
export default function CampusSpotsContent({ spots }: { spots: LocationSpot[] }) {

  const schools = SCHOOL_ORDER.map((id) => {
    const schoolSpots = spots.filter((s) => s.school_id === id);
    const first = schoolSpots[0];
    if (!first) return null;
    return { id, name: first.school_name, short: first.school_short, spots: schoolSpots };
  }).filter((s): s is NonNullable<typeof s> => s !== null);
  const coveredHrefs = new Set(schools.map((school) => `/grads/${SCHOOL_SLUGS[school.id]}`));
  const otherSchools = GRAD_SCHOOL_LINKS.filter((school) => !coveredHrefs.has(school.href));

  return (
    <main className="gg-page">
      <style>{GRAD_GUIDE_CSS}</style>

      {/* ── HERO ───────────────────────────────────────────────────────────── */}
      <section className="gg-hero">
        <span className="gg-hero-corner" style={{ top: 18, left: 18, borderTop: "2px solid rgba(112,139,133,0.32)", borderLeft: "2px solid rgba(112,139,133,0.32)" }} />
        <span className="gg-hero-corner" style={{ bottom: 18, right: 18, borderBottom: "2px solid rgba(112,139,133,0.32)", borderRight: "2px solid rgba(112,139,133,0.32)" }} />
        <span className="gg-dot" style={{ position: "absolute", top: 28, right: 30, width: 8, height: 8, borderRadius: 999, background: "#5b8a7a" }} />
        <div className="gg-hero-squiggle gg-float">
          <svg width="100" height="200" viewBox="0 0 100 200" fill="none">
            <path className="gg-sq" d={GG_SQUIGGLE_PATH} stroke="#5b8a7a" strokeWidth="1.5" fill="none" strokeLinecap="round" />
          </svg>
        </div>
        <div className="gg-shell" style={{ position: "relative", zIndex: 1 }}>
          <p className="gg-kicker gg-afu1"><span className="gg-kicker-dot gg-dot" /> 04 — Campus Spots</p>
          <h1 className="gg-h1 gg-afu2">The best places to</h1>
          <p className="gg-h1-script gg-afu3"><span className="gg-h1-accent">shoot at.</span><span className="gg-cursor gg-blink" /></p>
          <p className="gg-sub gg-afu4">Bay Area campuses, broken down spot by spot: where I shoot, what each spot is good for, and my tip for it. Pick your favorites and we&rsquo;ll plan the whole session around them.</p>
          <div className="gg-actions gg-afu4">
            {schools.map((s) => (
              <a key={s.id} href={`#${s.id}`} className="gg-btn gg-btn--ghost" style={{ minHeight: 38, padding: "0 14px", fontSize: 13 }}>{s.short}</a>
            ))}
          </div>
        </div>
      </section>

      {/* ── MARQUEE ────────────────────────────────────────────────────────── */}
      <div className="gg-marquee">
        <div className="gg-marquee-track">
          {marquee.map((item, i) => (
            <span key={i} className="gg-marquee-item">{item}<span className="gg-marquee-sep" /></span>
          ))}
        </div>
      </div>

      {/* ── SCHOOLS ────────────────────────────────────────────────────────── */}
      {schools.map((school, si) => {
        const meta = SCHOOL_META[school.id];
        return (
          <section key={school.id} id={school.id} className="gg-section" style={{ scrollMarginTop: 80 }}>
            <div className="gg-shell">
              <div className="gg-cat-head" data-reveal>
                <span className="gg-cat-label">{String(si + 1).padStart(2, "0")} — {school.spots.length} {school.spots.length === 1 ? "spot" : "spots"}</span>
                <span className="gg-cat-line" />
              </div>
              <p className="gg-sec-kicker" data-reveal>{meta?.emoji} {meta?.tagline}</p>
              <h2 className="gg-sec-title" data-reveal>{school.name}</h2>
              {SCHOOL_SLUGS[school.id] && (
                <p className="gg-sec-sub" data-reveal>
                  <Link href={`/grads/${SCHOOL_SLUGS[school.id]}`} className="gg-inline-link">
                    {school.short} graduation photographer
                  </Link>
                  {" · "}
                  <Link href={`/grads/${SCHOOL_SLUGS[school.id]}/spots`} className="gg-inline-link">
                    best {school.short}{" "}photo spots &amp; timing
                  </Link>
                </p>
              )}

              <div className="gg-poses">
                {school.spots.map((spot, i) => (
                  <article key={spot.id} className="gg-pose" data-reveal>
                    <span className="gg-pose-bar" />
                    <div className="gg-pose-grid">
                      <div className="gg-pose-media">
                        {spot.image_url ? (
                          <OptimizedPhoto
                            src={spot.image_url}
                            alt={`${school.short} graduation photo at ${spot.name}`}
                            sizes={PUBLIC_PHOTO_SIZES.guideSpot}
                          />
                        ) : (
                          <div className="gg-pose-placeholder" aria-hidden="true"><span>{spot.icon}</span></div>
                        )}
                      </div>
                      <div className="gg-pose-body">
                        <span className="gg-badge">SPOT {String(i + 1).padStart(2, "0")}</span>
                        <h3 className="gg-pose-title">{spot.name}</h3>
                        <p className="gg-pose-text">{spot.description}</p>
                        <div className="gg-tip" style={{ marginTop: 16, padding: "12px 14px" }}>
                          <span className="gg-pose-bar" />
                          <div className="gg-tip-row">
                            <span className="gg-tip-emoji" style={{ fontSize: 18 }}>💡</span>
                            <p className="gg-tip-text">{spot.tip}</p>
                          </div>
                        </div>
                      </div>
                    </div>
                  </article>
                ))}
              </div>
            </div>
          </section>
        );
      })}

      <OtherSchools schools={otherSchools} />

      {/* ── CTA ────────────────────────────────────────────────────────────── */}
      <section className="gg-cta">
        <div className="gg-shell">
          <div className="gg-cta-card glass-shimmer" data-reveal>
            <div className="gg-cta-squiggle">
              <svg width="50" height="80" viewBox="0 0 50 80" fill="none"><path d="M25 4 C38 16,12 28,25 44 C38 60,12 70,25 78" stroke="#fff" strokeWidth="1.5" fill="none" strokeLinecap="round" /></svg>
            </div>
            <h2 className="gg-cta-title">Know your spots. Now book the shoot.</h2>
            <p className="gg-cta-sub">Tell me which locations you want and we&rsquo;ll plan the whole session around them.</p>
            <div className="gg-cta-actions">
              <Link href="/contact?school=Graduation" className="gg-btn gg-btn--ongreen">Book your shoot →</Link>
              <Link href="/pricing/grads" className="gg-btn gg-btn--onghost">See grad pricing</Link>
            </div>
          </div>
        </div>
      </section>
    </main>
  );
}
