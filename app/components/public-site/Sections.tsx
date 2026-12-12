import { pacificParts } from "@/lib/pacific";
import { PUBLIC_PHOTO_SIZES } from "@/lib/publicPhotoSizes";
import Link from "next/link";
import OptimizedPhoto from "@/app/components/OptimizedPhoto";
import { ABOUT_PORTRAIT_ALT, ABOUT_PORTRAIT_SRC } from "@/lib/aboutFacts";
import { INSTAGRAM_URL } from "@/lib/footerLinks";
import { formatFee, PRICING_CATALOG } from "@/lib/pricingCatalog";
import defaults from "./photos.json";
import type { FeaturedSession } from "@/lib/homepageData";
import HeroActions from "./HeroActions";
import shell from "./draft.module.css";
import styles from "./landing.module.css";

export type SitePhotos = typeof defaults;

function Arrow() {
  return <svg aria-hidden="true" width="24" height="16" viewBox="0 0 24 16" fill="none"><path d="M2 8h19M15 2l6 6-6 6" stroke="currentColor" strokeWidth="1.2" /></svg>;
}

function Actions({ explore = false }: { explore?: boolean }) {
  return <div className={styles.actions}>
    <Link prefetch={false} className={styles.button} href={explore ? "#sessions" : "/contact"}>{explore ? "Explore sessions" : "Book a session"}{explore && <Arrow />}</Link>
    <Link prefetch={false} className={styles.outlineButton} href="/availability">See open dates</Link>
  </div>;
}

export function Hero({ photos = defaults }: { photos?: SitePhotos }) {
  return <section className={styles.hero} aria-labelledby="hero-title">
    <div className={styles.heroContent}>
      <div><h1 id="hero-title">Portraits in <em>natural light.</em></h1>
        <p className={styles.heroCopy}>San Francisco Bay Area graduation, couples and family photographer.</p></div>
      <HeroActions />
    </div>
    <div className={styles.spread}>
      <figure><OptimizedPhoto {...photos.hero} sizes={PUBLIC_PHOTO_SIZES.homeHero} objectPosition="center 44%" priority />
        <figcaption>{photos.hero.src === defaults.hero.src ? "Couples · San Francisco" : "Featured portrait"}</figcaption></figure>
      <figure><OptimizedPhoto {...photos.graduation} sizes={PUBLIC_PHOTO_SIZES.homeHeroSecondary} objectPosition="center 36%" loading="eager" quality={75} />
        <figcaption>{photos.graduation.src === defaults.graduation.src ? "Graduation · Berkeley" : "Graduation"}</figcaption></figure>
    </div>
  </section>;
}

const sessions = (photos: SitePhotos) => [
  { title: "Graduation", copy: "Cap and gown portraits on campus, solo or with friends.", href: "/pricing/grads", photo: photos.graduation, position: "center 35%" },
  { title: "Couples", copy: "Proposals, engagements and anniversaries around the Bay.", href: "/pricing/couples", photo: photos.couples, position: "center 38%" },
  { title: "Families", copy: "Playful photos at the beach, in the park or at home.", href: "/pricing/families", photo: photos.families, position: "center" },
  { title: "Intimate Weddings", copy: "Elopements, courthouse vows, and your kind of celebration.", href: "/pricing/elopements", photo: photos.weddings, position: "center" },
];

function sessionSizes(photo: SitePhotos["graduation"], photos: SitePhotos) {
  if (photo === photos.graduation) return PUBLIC_PHOTO_SIZES.homeHeroSecondary;
  const landscape = photo.src === defaults.families.src || photo.src === defaults.weddings.src;
  const { sessionLandscape, homeSession } = PUBLIC_PHOTO_SIZES;
  return landscape ? `${sessionLandscape}, ${homeSession}` : homeSession;
}

export function Sessions({ photos = defaults }: { photos?: SitePhotos }) {
  return <section id="sessions" className={`${styles.section} ${styles.sessions}`} aria-labelledby="sessions-title">
    <div className={styles.sectionHeading} data-reveal>
      <h2 id="sessions-title">Choose your session</h2>
      <Link prefetch={false} className={styles.textLink} href="/pricing">View all pricing <Arrow /></Link>
    </div>
    <div className={styles.sessionGrid}>{sessions(photos).map(({ title, copy, href, photo, position }) =>
      <Link prefetch={false} href={href} className={styles.sessionCard} data-reveal key={title}>
        <div className={styles.sessionPhoto}>
          <OptimizedPhoto {...photo} quality={75} objectPosition={position}
            sizes={sessionSizes(photo, photos)} />
        </div>
        <div className={styles.cardText}><h3>{title}</h3><p>{copy}</p><Arrow /></div>
      </Link>)}
    </div>
    <p className={styles.sessionNote} data-reveal>Expecting a baby? <Link prefetch={false} href="/pricing/maternity">Explore maternity sessions <span aria-hidden="true">↗</span></Link></p>
  </section>;
}

const recent = (photos: SitePhotos) => [
  { photo: photos.recentGrad, label: "A chapter worth celebrating", kind: "Graduation", href: "/portfolio/grads", position: "center 30%" },
  { photo: photos.recentCouples, label: "Golden hour, together", kind: "Couples", href: "/portfolio/couples", position: "center 40%" },
  { photo: photos.recentFamily, label: "The beautiful everyday", kind: "Families", href: "/portfolio/families", position: "center" },
  { photo: photos.recentWedding, label: "Just the two of you", kind: "Intimate weddings", href: "/pricing/elopements", position: "center" },
];

function workSizes(src: string, index: number) {
  const { workLandscape, homeWork, homeWorkSmall } = PUBLIC_PHOTO_SIZES;
  if (index % 2 !== 0) return homeWorkSmall;
  return src === defaults.recentFamily.src ? `${workLandscape}, ${homeWork}` : homeWork;
}

export function RecentWork({ photos = defaults, featured = [] }: { photos?: SitePhotos; featured?: (FeaturedSession | undefined)[] }) {
  const cards = recent(photos).map((card, index) => featured[index] ? { ...card, photo: { src: featured[index].imageUrl, alt: featured[index].imageAlt }, label: featured[index].title, kind: "Featured session", href: featured[index].href } : card);
  return <section id="work" className={`${styles.section} ${styles.work}`} aria-labelledby="work-title">
    <div className={styles.sectionHeading} data-reveal>
      <h2 id="work-title">Selected work</h2>
      <Link prefetch={false} className={styles.textLink} href="/portfolio">View portfolio <Arrow /></Link>
    </div>
    <div className={styles.workGrid}>{cards.map(({ photo, label, kind, href, position }, index) =>
      <Link prefetch={false} key={label} href={href} className={styles.workCard} data-reveal>
        <div className={styles.workPhoto}><OptimizedPhoto {...photo} quality={75} sizes={workSizes(photo.src, index)} objectPosition={position} /></div>
        <div className={styles.workCaption}><span>{label}</span><small>{kind}</small></div>
      </Link>)}
    </div>
  </section>;
}

function AboutPortrait({ src }: { src: string }) {
  const local = src === ABOUT_PORTRAIT_SRC;
  const image = <OptimizedPhoto src={src} alt={ABOUT_PORTRAIT_ALT} unoptimized={local}
    sizes={PUBLIC_PHOTO_SIZES.homePortrait} objectPosition="center 39%" />;
  if (!local) return image;

  // The storage loader only resizes remote photos. Keep the bundled original
  // as the high-density candidate and fallback for the local portrait.
  return <picture>
    <source sizes={PUBLIC_PHOTO_SIZES.homePortrait}
      srcSet={`/images/about/portrait-384.webp 384w, /images/about/portrait-720.webp 720w, ${src} 1024w`} />
    {image}
  </picture>;
}

export function About({ portrait = ABOUT_PORTRAIT_SRC }: { portrait?: string }) {
  return <section id="about" className={`${styles.section} ${styles.about}`} aria-labelledby="about-title">
    <div className={styles.aboutPhoto} data-reveal><AboutPortrait src={portrait} /></div>
    <div className={styles.aboutCopy} data-reveal>
      <h2 id="about-title">Hi, I’m Chris.</h2>
      <p>I’m the photographer behind SoloXSnaps. I take graduation, couples and family portraits in natural light across San Francisco and the Bay Area.</p>
      <p>I’ve found some of my favorite photo spots on runs along the coast from the San Francisco Zoo to Sutro Baths. If you’re deciding where to go, my <Link prefetch={false} href="/bay-area-locations">Bay Area location guide</Link> is a good place to start.</p>
      <p>Never had your picture taken professionally? I’ll show you where to stand, what to do with your hands and when to look at each other instead of the camera.</p>
      <Link prefetch={false} className={styles.outlineButton} href="/about">More about me <Arrow /></Link>
    </div>
  </section>;
}

const steps = [
  { name: "Plan", copy: "Tell me who’s coming and which photos matter most. We’ll pick a date and a location that fit your plans.", path: "M5 5h22v23H5zM10 2v6m12-6v6M5 12h22" },
  { name: "Prepare", copy: "Try on your outfit ahead of time. For graduation photos, pack your stole and tassel along with your cap and gown.", path: "M13 6a3 3 0 1 1 4 3v4L3 24v3h28v-3L17 13" },
  { name: "Photograph", copy: "We’ll make time for the portraits you have in mind and the moments in between, like a hug after a cap toss.", path: "M3 10h7l3-4h8l3 4h7v18H3zM23 19a6 6 0 1 1-12 0 6 6 0 0 1 12 0Z" },
  { name: "Receive", copy: `Within ${PRICING_CATALOG.standardTurnaroundDays / 7} weeks of your session, you’ll get a link to your edited gallery so you can download and share your favorites.`, path: "M4 5h26v24H4zM4 23l8-9 7 7 5-5 6 7M23 10h.01" },
];

export function Process() {
  return <section className={`${styles.section} ${styles.process}`} aria-labelledby="process-title">
    <div className={styles.processIntro} data-reveal><h2 id="process-title">Your session, step by step.</h2></div>
    <ol className={styles.steps}>{steps.map(({ name, copy, path }, index) => <li key={name} data-reveal>
      <svg aria-hidden="true" width="34" height="34" viewBox="0 0 34 34" fill="none"><path d={path} stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" strokeLinejoin="round" /></svg>
      <h3><span>0{index + 1}.</span> {name}</h3><p>{copy}</p>
    </li>)}</ol>
  </section>;
}

export function PlanningQuestions() {
  const { packages: { mini, standard }, groupRatesPerPerson } = PRICING_CATALOG.graduation;
  return <section id="planning" className={`${styles.section} ${styles.planning}`} aria-labelledby="planning-title">
    <div data-reveal>
      <h2 id="planning-title">Before you book</h2>
      <Link prefetch={false} className={styles.textLink} href="/faq">All session questions <Arrow /></Link>
    </div>
    <div>
      <details data-reveal open>
        <summary>How much do graduation photos cost?</summary>
        <p>For one graduate, a {mini.durationMinutes}-minute mini is {formatFee(mini.price)} and a {standard.durationMinutes}-minute session is {formatFee(standard.price)}. I’d pick the mini for cap and gown photos at one favorite spot. If you want to walk across campus and stop at a few landmarks, I’d choose the longer session.</p>
        <p>Graduating with a friend? A session for two is {formatFee(groupRatesPerPerson[2])} per person. Travel outside San Francisco may cost extra. <Link prefetch={false} href="/pricing/grads">Compare graduation photo prices and group rates</Link>.</p>
      </details>
      <details data-reveal>
        <summary>Where should we take UC Berkeley grad photos?</summary>
        <p>I like to start at Sather Gate and finish at Doe Library near sunset. If the Campanile is a must, we can make room for it along the way. A weekday earlier in the season usually means less time waiting at the gate.</p>
        <p>See <Link prefetch={false} href="/grads/uc-berkeley">recent Berkeley grad photos</Link> or <Link prefetch={false} href="/grads/uc-berkeley/spots">map out your campus stops</Link>.</p>
      </details>
      <details data-reveal>
        <summary>When’s the best time for a Palace of Fine Arts photo shoot?</summary>
        <p>For couples, I love the last hour before sunset, when light slips between the columns. We can walk along the lagoon for a wide view of the rotunda, then step under the arches for closer portraits. See how the light changes in my <Link prefetch={false} href="/couples-guide/locations/palace-of-fine-arts">Palace of Fine Arts couples guide</Link>.</p>
      </details>
      <details data-reveal>
        <summary>What if sunset is too late for my kids?</summary>
        <p>Tell me when your kids are happiest. We can plan around naps and find soft shade earlier in the day. The <Link prefetch={false} href="/family-guide/locations/palace-of-fine-arts">Palace of Fine Arts family guide</Link> shows one of my favorite options for a stroller, with paved paths by the water and shade under the columns.</p>
      </details>
    </div>
  </section>;
}

export function Closing({ image = defaults.contactCouples }: { image?: SitePhotos["contactCouples"] }) {
  return <section className={styles.closing} aria-labelledby="closing-title">
    <div className={styles.closingPhoto} data-reveal><OptimizedPhoto {...image} sizes="(max-width: 760px) calc(100vw - 32px), (max-width: 1714px) 54vw, 925px" objectPosition="center 46%" /></div>
    <div className={styles.closingContent} data-reveal><h2 id="closing-title">Ready to plan <em>your session?</em></h2><Actions /></div>
  </section>;
}

export function Footer() {
  return <footer className={shell.footer} data-reveal>
    <Link prefetch={false} className={shell.brand} href="/">SoloXSnaps</Link>
    <nav aria-label="Footer navigation"><Link prefetch={false} href="/about">About</Link><Link prefetch={false} href="/pricing">Sessions</Link><Link prefetch={false} href="/bay-area-locations">Locations</Link><Link prefetch={false} href="/blog">Blog</Link><Link prefetch={false} href="/portfolio">Portfolio</Link><Link prefetch={false} href="/faq">FAQ</Link><Link prefetch={false} href={INSTAGRAM_URL} target="_blank" rel="noreferrer">Instagram ↗</Link></nav>
    <div className={shell.footerFine}><span>© {pacificParts().year} SoloXSnaps</span><Link prefetch={false} href="/privacy">Privacy</Link><Link prefetch={false} href="/terms">Terms</Link></div>
  </footer>;
}
