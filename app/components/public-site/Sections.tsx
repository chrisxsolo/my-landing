import { PUBLIC_PHOTO_SIZES } from "@/lib/publicPhotoSizes";
import Link from "next/link";
import OptimizedPhoto from "@/app/components/OptimizedPhoto";
import { ABOUT_PORTRAIT_ALT, ABOUT_PORTRAIT_SRC } from "@/lib/aboutFacts";
import { INSTAGRAM_URL } from "@/lib/footerLinks";
import { PRICING_CATALOG } from "@/lib/pricingCatalog";
import defaults from "./photos.json";
import type { FeaturedSession } from "@/lib/homepageData";
import HeroActions from "./HeroActions";
export type SitePhotos = typeof defaults;
import styles from "./draft.module.css";

function Arrow() {
  return <svg aria-hidden="true" width="24" height="16" viewBox="0 0 24 16" fill="none"><path d="M2 8h19M15 2l6 6-6 6" stroke="currentColor" strokeWidth="1.2" /></svg>;
}

function Actions({ explore = false }: { explore?: boolean }) {
  return <div className={styles.actions}>
    <Link prefetch={false} className={styles.button} href={explore ? "#sessions" : "/contact"}>{explore ? "Explore sessions" : "Book a session"}{explore && <Arrow />}</Link>
    <Link prefetch={false} className={styles.outlineButton} href="/availability">Check availability</Link>
  </div>;
}

export function Hero({ photos = defaults }: { photos?: SitePhotos }) {
  return <section className={styles.hero} aria-labelledby="hero-title">
    <div className={styles.heroPhoto}><OptimizedPhoto {...photos.hero} sizes={PUBLIC_PHOTO_SIZES.homeHero} objectPosition="center 28%" priority /></div>
    <div className={styles.heroFade} />
    <div className={styles.heroContent}>
      <p className={styles.eyebrow}>San Francisco Bay Area photographer</p>
      <h1 id="hero-title">Graduation, Couples,{" "}<br />and Lifestyle Photography</h1>
      <p className={styles.heroCopy}>Bright, natural photography with guided posing{" "}<br className={styles.desktopBreak} />and a relaxed, personalized experience.</p>
      <HeroActions />
    </div>
    <span className={styles.heroCaption}>A little golden light. A lot of you.</span>
  </section>;
}

const sessions = (photos: SitePhotos) => [
  { title: "Graduation", copy: "Your milestone. Your next chapter.", href: "/pricing/grads", photo: photos.graduation, position: "center 35%" },
  { title: "Couples", copy: "For anniversaries, engagements, or just because.", href: "/pricing/couples", photo: photos.couples, position: "center 38%" },
  { title: "Families", copy: "The little moments. The people who matter.", href: "/pricing/families", photo: photos.families, position: "center" },
  { title: "Intimate Weddings", copy: "Elopements, courthouse vows, and your kind of celebration.", href: "/pricing/elopements", photo: photos.weddings, position: "center" },
];

export function Sessions({ photos = defaults }: { photos?: SitePhotos }) {
  return <section id="sessions" className={`${styles.section} ${styles.sessions}`} aria-labelledby="sessions-title">
    <div className={styles.sectionHeading}>
      <div><p className={styles.eyebrow}>Photography sessions</p><h2 id="sessions-title">Choose Your Session</h2></div>
      <p>From graduations to couples and families, each session is designed to capture your story in a natural and meaningful way.</p>
    </div>
    <div className={styles.sessionGrid}>{sessions(photos).map(({ title, copy, href, photo, position }) =>
      <Link prefetch={false} href={href} className={styles.sessionCard} key={title}>
        <div className={styles.sessionPhoto}><OptimizedPhoto {...photo} sizes={PUBLIC_PHOTO_SIZES.homeSession} objectPosition={position} /></div>
        <div className={styles.cardText}><h3>{title}</h3><p>{copy}</p><Arrow /></div>
      </Link>)}
    </div>
    <p className={styles.sessionNote}>Something just for you? <Link prefetch={false} href="/pricing/maternity">Explore maternity sessions <span aria-hidden="true">↗</span></Link></p>
  </section>;
}

const recent = (photos: SitePhotos) => [
  { photo: photos.recentGrad, label: "A chapter worth celebrating", kind: "Graduation", href: "/portfolio?category=grads", position: "center 30%" },
  { photo: photos.recentCouples, label: "Golden hour, together", kind: "Couples", href: "/portfolio/couples", position: "center 40%" },
  { photo: photos.recentFamily, label: "The beautiful everyday", kind: "Families", href: "/portfolio?category=families", position: "center" },
  { photo: photos.recentWedding, label: "Just the two of you", kind: "Intimate weddings", href: "/pricing/elopements", position: "center" },
];

export function RecentWork({ photos = defaults, featured = [] }: { photos?: SitePhotos; featured?: (FeaturedSession | undefined)[] }) {
  const cards = recent(photos).map((card, index) => featured[index] ? { ...card, photo: { src: featured[index].imageUrl, alt: featured[index].imageAlt }, label: featured[index].title, kind: "Featured session", href: featured[index].href } : card);
  return <section id="work" className={`${styles.section} ${styles.work}`} aria-labelledby="work-title">
    <div className={styles.sectionHeading}>
      <div><p className={styles.eyebrow}>Featured work</p><h2 id="work-title">Stories in the Light</h2></div>
      <Link prefetch={false} className={styles.textLink} href="/portfolio">View portfolio <Arrow /></Link>
    </div>
    <div className={styles.workGrid}>{cards.map(({ photo, label, kind, href, position }) =>
      <Link prefetch={false} key={label} href={href} className={styles.workCard}>
        <div className={styles.workPhoto}><OptimizedPhoto {...photo} sizes={PUBLIC_PHOTO_SIZES.homeWork} objectPosition={position} /></div>
        <div className={styles.workCaption}><span>{label}</span><small>{kind}</small></div>
      </Link>)}
    </div>
  </section>;
}

export function About({ portrait = ABOUT_PORTRAIT_SRC }: { portrait?: string }) {
  return <section id="about" className={`${styles.section} ${styles.about}`} aria-labelledby="about-title">
    <div className={styles.aboutPhoto}><OptimizedPhoto src={portrait} alt={ABOUT_PORTRAIT_ALT} unoptimized sizes="(max-width: 700px) 100vw, 45vw" objectPosition="center 39%" /></div>
    <div className={styles.aboutCopy}>
      <p className={styles.eyebrow}>About the photographer</p>
      <h2 id="about-title">Hi, I’m Chris.</h2>
      <p>I’m the photographer behind SoloXSnaps. I photograph graduations, couples, and families across the Bay Area, with a focus on bright, natural images and a relaxed, personalized experience.</p>
      <p>You don’t need to know how to pose. Just show up as yourself — I’ll guide you from there.</p>
      <Link prefetch={false} className={styles.outlineButton} href="/about">More about me <Arrow /></Link>
    </div>
  </section>;
}

const steps = [
  { name: "Plan", copy: "We’ll choose a session, location, and date that work for you.", path: "M5 5h22v23H5zM10 2v6m12-6v6M5 12h22" },
  { name: "Prepare", copy: "Simple, helpful tips so you feel ready and confident.", path: "M13 6a3 3 0 1 1 4 3v4L3 24v3h28v-3L17 13" },
  { name: "Photograph", copy: "A relaxed, guided session with natural posing and a focus on you.", path: "M3 10h7l3-4h8l3 4h7v18H3zM23 19a6 6 0 1 1-12 0 6 6 0 0 1 12 0Z" },
  { name: "Receive", copy: `Your edited gallery, ready to relive and share within ${PRICING_CATALOG.standardTurnaroundDays / 7} weeks.`, path: "M4 5h26v24H4zM4 23l8-9 7 7 5-5 6 7M23 10h.01" },
];

export function Process() {
  return <section className={`${styles.section} ${styles.process}`} aria-labelledby="process-title">
    <div className={styles.processIntro}><p className={styles.eyebrow}>The process</p><h2 id="process-title">A Simple,{" "}<br />Stress-Free{" "}<br />Experience</h2></div>
    <ol className={styles.steps}>{steps.map(({ name, copy, path }, index) => <li key={name}>
      <svg aria-hidden="true" width="34" height="34" viewBox="0 0 34 34" fill="none"><path d={path} stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" strokeLinejoin="round" /></svg>
      <h3><span>0{index + 1}.</span> {name}</h3><p>{copy}</p>
    </li>)}</ol>
  </section>;
}

export function Closing({ photos = defaults, image }: { photos?: SitePhotos; image?: string }) {
  return <section className={styles.closing} aria-labelledby="closing-title">
    <div className={styles.closingPhoto}><OptimizedPhoto {...photos.recentCouples} src={image || photos.recentCouples.src} alt="" sizes="100vw" objectPosition="center 18%" /></div>
    <div className={styles.closingContent}><p className={styles.eyebrow}>Let’s make something meaningful</p><h2 id="closing-title">Ready to Plan Your Session?</h2><Actions /></div>
  </section>;
}

export function Footer() {
  return <footer className={styles.footer}>
    <Link prefetch={false} className={styles.brand} href="/">SoloXSnaps</Link>
    <nav aria-label="Footer navigation"><Link prefetch={false} href="/about">About</Link><Link prefetch={false} href="/pricing">Sessions</Link><Link prefetch={false} href="/bay-area-locations">Locations</Link><Link prefetch={false} href="/blog">Blog</Link><Link prefetch={false} href="/portfolio">Portfolio</Link><Link prefetch={false} href="/faq">FAQ</Link><Link prefetch={false} href={INSTAGRAM_URL} target="_blank" rel="noreferrer">Instagram ↗</Link></nav>
    <div className={styles.footerFine}><span>© {new Date().getFullYear()} SoloXSnaps</span><Link prefetch={false} href="/privacy">Privacy</Link><Link prefetch={false} href="/terms">Terms</Link></div>
  </footer>;
}
