// Server-rendered body for the grad-guide hub. All headings, prose, and internal
// links live here so they exist in the initial HTML for search engines and AI
// crawlers — no JS execution required to read the page. The only client island
// is <GradGallery />, which loads recent session photos from Supabase.

import Link from "next/link";
import GradGallery from "./GradGallery";
import { GRAD_GUIDE_CSS, GG_MARQUEE, GG_SQUIGGLE_PATH } from "@/lib/gradGuide";

const sections = [
  { href: "/grad-guide/posing",         num: "01", title: "Posing Guide",   desc: "Natural, flattering poses that actually look good on camera.", emoji: "📸" },
  { href: "/grad-guide/what-to-wear",   num: "02", title: "What to Wear",    desc: "Colors and fits that photograph beautifully in any Bay Area location.", emoji: "👗" },
  { href: "/grad-guide/how-to-prepare", num: "03", title: "How to Prepare",  desc: "Everything to do before your shoot so you show up confident and ready.", emoji: "✅" },
  { href: "/grad-guide/campus-spots",   num: "04", title: "Campus Spots",    desc: "Where I shoot at SJSU, UC Berkeley, SF State, CSU East Bay, and USF, spot by spot.", emoji: "📍" },
  { href: "/pricing/grads",             num: "05", title: "Grad Pricing",    desc: "Session lengths, rates, and exactly what every package includes.", emoji: "📋" },
  { href: "/availability",              num: "06", title: "My Availability", desc: "Check what dates are open and reach out to lock one in.", emoji: "📅" },
];

// Hub-and-spoke: short teaser per campus that links to the dedicated, deeper
// landing page (the real ranking target for "[school] graduation photographer").
const schools: Array<{ name: string; href: string; blurb: string }> = [
  {
    name: "UC Berkeley Graduation Photos",
    href: "/grads/uc-berkeley",
    blurb:
      "Sather Gate, the Campanile, and Doe Library give Berkeley grads iconic backdrops. I like to start at Sather Gate and finish at Doe Library around sunset, and an overcast morning at the gate has worked just as well.",
  },
  {
    name: "SJSU Graduation Photos",
    href: "/grads/sjsu",
    blurb:
      "The SJSU sign, Tower Hall, the glass walls of the Student Union, and the palm trees along 7th Street give San José State four different looks in one session. Golden hour and sunrise are my favorite times to shoot.",
  },
  {
    name: "USF Graduation Photos",
    href: "/grads/usf",
    blurb:
      "St. Ignatius Church, Gleeson Library, the wolf sculpture, and a sunset finish under the Lone Mountain palm trees. Overcast days work beautifully too.",
  },
  {
    name: "SF State Graduation Photos",
    href: "/grads/sf-state",
    blurb:
      "The 19th and Holloway entrance sign, the quad, the library, the Gator, and the Garden of Remembrance. Many SF State graduates add a San Francisco landmark, and I've photographed them at the Palace of Fine Arts and the Legion of Honor.",
  },
  {
    name: "CSU East Bay Graduation Photos",
    href: "/grads/csueb",
    blurb:
      "The East Bay letters sign is the classic CSUEB photo. I've also photographed graduates outside the Braddock Center, on the steps up to Meiklejohn Hall, and along the tree-lined campus paths.",
  },
  {
    name: "Santa Clara University Graduation Photos",
    href: "/grads/santa-clara",
    blurb:
      "My Santa Clara sessions center on the Mission: the fountain out front and the rose-lined path beside it. Golden hour warms the cream walls and suits a champagne spray by the fountain.",
  },
  {
    name: "Stanford Graduation Photos",
    href: "/grads/stanford",
    blurb:
      "The lawn with Hoover Tower behind you, the palm-lined road, the sandstone arcades, and the gateway arch, all around the Main Quad. Golden hour turns the sandstone the color of warm honey.",
  },
];

// Why a grad session is different — the specialist skills behind the photos, not
// just the color grading. Each is a concrete reason to hire a grad photographer.
const differentiators = [
  { emoji: "🗺️", title: "Campus route knowledge", text: "I know which gates, halls, and lawns photograph best at each school — and how to move between them before the foot traffic builds." },
  { emoji: "🎓", title: "Cap-and-gown posing", text: "Caps, tassels, hoods, and stoles all have their own tricks. I direct every frame so the regalia sits right and reads sharp on camera." },
  { emoji: "👪", title: "Family & friend coordination", text: "Parents, partners, friends, and sometimes pets come along. I keep the group shots quick and organized so no one stands around waiting." },
  { emoji: "📍", title: "School-specific landmarks", text: "Every campus has signature backdrops worth getting — Sather Gate, Tower Hall, the Mission — and I plan the session around them." },
];

const marquee = [...GG_MARQUEE, ...GG_MARQUEE];

export default function GradGuideContent() {
  return (
    <main className="gg-page">
      <style>{GRAD_GUIDE_CSS}</style>

      {/* ── HERO ───────────────────────────────────────────────────────────── */}
      <section className="gg-hero">
        <span className="gg-hero-corner" style={{ top: 18, left: 18, borderTop: "2px solid rgba(112,139,133,0.32)", borderLeft: "2px solid rgba(112,139,133,0.32)" }} />
        <span className="gg-hero-corner" style={{ top: 18, right: 18, borderTop: "2px solid rgba(112,139,133,0.20)", borderRight: "2px solid rgba(112,139,133,0.20)" }} />
        <span className="gg-hero-corner" style={{ bottom: 18, left: 18, borderBottom: "2px solid rgba(112,139,133,0.20)", borderLeft: "2px solid rgba(112,139,133,0.20)" }} />
        <span className="gg-hero-corner" style={{ bottom: 18, right: 18, borderBottom: "2px solid rgba(112,139,133,0.32)", borderRight: "2px solid rgba(112,139,133,0.32)" }} />
        <span className="gg-dot" style={{ position: "absolute", top: 28, right: 30, width: 8, height: 8, borderRadius: 999, background: "#5b8a7a" }} />
        <div className="gg-spin gg-hero-ring">
          <svg width="140" height="140" viewBox="0 0 140 140"><circle cx="70" cy="70" r="60" stroke="#3d6b5e" strokeWidth="1" fill="none" strokeDasharray="8 6" /></svg>
        </div>
        <div className="gg-hero-squiggle gg-float">
          <svg width="100" height="200" viewBox="0 0 100 200" fill="none">
            <path className="gg-sq" d={GG_SQUIGGLE_PATH} stroke="#5b8a7a" strokeWidth="1.5" fill="none" strokeLinecap="round" />
          </svg>
        </div>

        <div className="gg-shell" style={{ position: "relative", zIndex: 1, textAlign: "center" }}>
          <p className="gg-kicker gg-afu1" style={{ margin: "0 auto 18px" }}>
            <span className="gg-kicker-dot gg-dot" /> Bay Area Grad Photography
          </p>
          <h1 className="gg-h1 gg-afu2" style={{ margin: "0 auto", maxWidth: 720 }}>
            Your complete <span className="gg-h1-accent">graduation</span>
          </h1>
          <p className="gg-h1-script gg-afu3">
            photo guide<span className="gg-cursor gg-blink" />
          </p>
          <p className="gg-sub gg-afu4" style={{ margin: "22px auto 30px" }}>
            Everything you need before, during, and after your graduation shoot — posing, outfits, prep, and the best campus spots in the Bay.
          </p>
          <div className="gg-actions gg-afu4" style={{ justifyContent: "center" }}>
            <Link href="/grad-guide/posing" className="gg-btn gg-btn--primary">Start with posing →</Link>
            <Link href="/contact?school=Graduation" className="gg-btn gg-btn--ghost">Book a Session</Link>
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

      {/* ── THE GUIDE (NAV CARDS) ──────────────────────────────────────────── */}
      <section className="gg-section">
        <div className="gg-shell">
          <p className="gg-sec-kicker" data-reveal>The guide</p>
          <h2 className="gg-sec-title" data-reveal>Everything you need</h2>
          <div className="gg-cards">
            {sections.map((s, i) => (
              <Link key={s.href} href={s.href} className="gg-card glass-shimmer" data-reveal data-delay={String((i % 5) + 1)}>
                <span className="gg-card-bar" />
                <span className="gg-card-arrow" aria-hidden="true">↗</span>
                <span className="gg-card-emoji">{s.emoji}</span>
                <p className="gg-card-num">{s.num}</p>
                <h3 className="gg-card-title">{s.title}</h3>
                <p className="gg-card-desc">{s.desc}</p>
              </Link>
            ))}
          </div>
        </div>
      </section>

      {/* ── WRITTEN GUIDE (topical H2 sections) ────────────────────────────── */}
      <section className="gg-section gg-section--alt">
        <div className="gg-shell">
          <p className="gg-sec-kicker" data-reveal>Read first</p>
          <h2 className="gg-sec-title" data-reveal>Planning your graduation photos</h2>
          <p className="gg-prose-lead" data-reveal>
            Graduation photos move fast, and dates near commencement book up early. This guide walks
            you through what to wear, where to shoot, how to prepare, and the posing and timing details
            that make Bay Area grad portraits feel natural instead of stiff. It&rsquo;s written from the
            sessions in my portfolio and journal, and each section links to a deeper walkthrough.
          </p>

          <div className="gg-prose">
            <div className="gg-topic" data-reveal>
              <h2>What to Wear</h2>
              <p>
                Most of the graduates in my portfolio wore a white or cream dress, or a dark suit,
                under the stole. Light, solid colors let the stole and cords stand out, while busy
                prints compete with them. Many got two looks in one session: gown on for the classic
                portraits, then gown off for the dress or suit with just the stole.{" "}
                <Link href="/grad-guide/what-to-wear" className="gg-inline-link">See the full what-to-wear guide →</Link>
              </p>
            </div>

            <div className="gg-topic" data-reveal>
              <h2>Best Graduation Photo Locations</h2>
              <p>
                Most sessions include the landmark that names your school, like Sather Gate, the
                SJSU sign, or the SF State entrance sign, then move to quieter spots nearby for
                variety. Some graduates skip campus altogether: I&rsquo;ve photographed SF State,
                UC Law SF, and nursing graduates at the Palace of Fine Arts and the Legion of Honor.{" "}
                <Link href="/grad-guide/campus-spots" className="gg-inline-link">Browse campus spots</Link>{" "}
                or explore{" "}
                <Link href="/bay-area-locations" className="gg-inline-link">Bay Area locations</Link>{" "}
                beyond campus.
              </p>
            </div>

            <div className="gg-topic" data-reveal>
              <h2>How to Prepare</h2>
              <p>
                Steam the gown the night before, bring every stole and cord you&rsquo;ve earned, and
                confirm the meeting point so the session starts on time. Graduates have also brought
                what made the session theirs: champagne, flowers, scrubs and a stethoscope, a cat at
                SJSU, and a Bernese Mountain Dog at Berkeley. Tell me ahead of time and I&rsquo;ll
                plan those frames in.{" "}
                <Link href="/grad-guide/how-to-prepare" className="gg-inline-link">Read the full prep checklist →</Link>
              </p>
            </div>

            <div className="gg-topic" data-reveal>
              <h2>Graduation Posing Tips</h2>
              <p>
                You don&rsquo;t need to know how to pose. I direct every frame. The poses I come back
                to most are in the guide: the cap raise with a leg kick, the look back over your
                shoulder, walking toward the camera with your cap at your side, the champagne spray,
                and the cap throw.{" "}
                <Link href="/grad-guide/posing" className="gg-inline-link">See posing examples →</Link>
              </p>
            </div>

            <div className="gg-topic" data-reveal>
              <h2>Best Time for Graduation Photos</h2>
              <p>
                Most of the sessions in my journal were photographed at golden hour, the hour before
                sunset, when the light is soft and warm. Overcast days work too: cloudy mornings at
                Sather Gate and the Palace of Fine Arts gave even light with no squinting, and a
                midday session at the Legion of Honor worked because the colonnade is shaded. For
                calmer backgrounds, book away from commencement week. A fall-semester session at SJSU
                was much less hectic than peak spring.{" "}
                <Link href="/availability" className="gg-inline-link">Check open dates</Link>.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* ── WHY A GRAD SESSION IS DIFFERENT ────────────────────────────────── */}
      <section className="gg-section">
        <div className="gg-shell">
          <p className="gg-sec-kicker" data-reveal>Why hire a grad specialist</p>
          <h2 className="gg-sec-title" data-reveal>What makes a graduation session different</h2>
          <p className="gg-prose-lead" data-reveal>
            A grad shoot isn&rsquo;t just a portrait session in a cap and gown. Doing it well
            takes campus know-how, regalia-specific direction, and a calm hand with the family
            and friends who come along — the parts you can&rsquo;t see in a feed of pretty photos.
          </p>
          <div className="gg-diff">
            {differentiators.map((d) => (
              <div key={d.title} className="gg-diff-item" data-reveal data-delay="1">
                <span className="gg-diff-bar" aria-hidden="true" />
                <span className="gg-diff-emoji" aria-hidden="true">{d.emoji}</span>
                <h3 className="gg-diff-title">{d.title}</h3>
                <p className="gg-diff-text">{d.text}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ── BY CAMPUS (hub-and-spoke H2 sections) ──────────────────────────── */}
      <section className="gg-section gg-section--alt">
        <div className="gg-shell">
          <p className="gg-sec-kicker" data-reveal>By campus</p>
          <h2 className="gg-sec-title" data-reveal>Graduation photos by Bay Area campus</h2>
          <p className="gg-prose-lead" data-reveal>
            I&rsquo;ve photographed graduates at seven Bay Area campuses. Each card names spots
            I&rsquo;ve used there; tap through for the full location breakdown.
          </p>
          <div className="gg-schools">
            {schools.map((s) => (
              <div key={s.href} className="gg-school" data-reveal data-delay="1">
                <h2>{s.name}</h2>
                <p>{s.blurb}</p>
                <Link href={s.href} className="gg-school-link">Full {s.name.replace(" Graduation Photos", "")} guide →</Link>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ── PORTFOLIO (client island) ──────────────────────────────────────── */}
      <section className="gg-section">
        <div className="gg-shell" style={{ textAlign: "center" }}>
          <p className="gg-kicker" style={{ margin: "0 auto 14px" }} data-reveal>
            <span className="gg-kicker-dot gg-dot" /> Portfolio
          </p>
          <h2 className="gg-sec-title" data-reveal>Recent grad shoots</h2>
          <p className="gg-sec-sub" data-reveal>Real sessions, real results.</p>
          <GradGallery />
        </div>
      </section>

      {/* ── CTA ────────────────────────────────────────────────────────────── */}
      <section className="gg-cta">
        <div className="gg-shell">
          <div className="gg-cta-card glass-shimmer" data-reveal>
            <div className="gg-cta-squiggle">
              <svg width="50" height="80" viewBox="0 0 50 80" fill="none"><path d="M25 4 C38 16,12 28,25 44 C38 60,12 70,25 78" stroke="#fff" strokeWidth="1.5" fill="none" strokeLinecap="round" /></svg>
            </div>
            <h2 className="gg-cta-title">Lock in your date.</h2>
            <p className="gg-cta-sub">Grad season books up fast. Reach out early and we&rsquo;ll make it happen.</p>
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
