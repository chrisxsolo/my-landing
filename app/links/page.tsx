import type { Metadata } from "next";
import type { CSSProperties } from "react";
import NextLink from "next/link";
import { C } from "@/lib/colors";
import TrackedLink, { type LinkCardVariant } from "./TrackedLink";
import LinksAnalytics from "./LinksAnalytics";
import LinkIcon from "./LinkIcon";
import LinksFilmstrip from "./LinksFilmstrip";
import { eyebrowForLink } from "./linkEyebrow";
import styles from "./links.module.css";
import OptimizedPhoto from "@/app/components/OptimizedPhoto";
import { ABOUT_PORTRAIT_ALT, ABOUT_PORTRAIT_SRC } from "@/lib/aboutFacts";
import { createSupabaseServerClient } from "@/lib/supabaseServer";

export const dynamic = 'force-dynamic'

// The Instagram link hub: its own title (the root layout appends " | SoloXSnaps")
// and noindex, since it is a utility page for followers, not a search landing page.
export const metadata: Metadata = {
  title: "Links",
  description:
    "Chris Solorzano's link hub: book a session, see graduation pricing and availability, and read the prep guides.",
  robots: { index: false, follow: true },
};

// ─────────────────────────────────────────────────────────────────────────────
// PROFILE CONFIG — edit these values to update your profile
// ─────────────────────────────────────────────────────────────────────────────
const PROFILE = {
  name:      "@soloxsnaps",
  bio:       "Chris Solo · Bay Area Portrait Photographer",
  photo:     ABOUT_PORTRAIT_SRC, // same portrait as /about
  instagram: "https://www.instagram.com/soloxsnaps",
};

// ─────────────────────────────────────────────────────────────────────────────
// DRAFT LINKS — shown until Supabase table has data
// ─────────────────────────────────────────────────────────────────────────────
type Link = {
  id: number;
  label: string;
  url: string;
  emoji: string | null;
  description: string | null;
  active: boolean;
  order: number;
};

const DRAFT_LINKS: Link[] = [
  { id:1, label:"Book a Photoshoot",     url:"https://www.soloxsnaps.com/contact/",      emoji:"📸", description:"Submit a contact form",               active:true, order:1 },
  { id:2, label:"Graduation Pricing",    url:"https://www.soloxsnaps.com/pricing/grads", emoji:"💰", description:"Packages and rates for grad sessions", active:true, order:2 },
  { id:3, label:"Check My Availability", url:"https://www.soloxsnaps.com/availability",  emoji:"📅", description:"See what dates I have open",           active:true, order:3 },
  { id:5, label:"Website",               url:"https://soloxsnaps.com",                   emoji:"🌐", description:"View more of my work",                 active:true, order:4 },
  { id:4, label:"Graduation Guide",      url:"https://www.soloxsnaps.com/grad-guide",    emoji:"🎓", description:"Poses, outfits, and prep",            active:true, order:5 },
];

async function getLinks() {
  try {
    const supabase = createSupabaseServerClient();
    const { data } = await supabase
      .from("links")
      .select("*")
      .eq("active", true)
      .order("order", { ascending: true });

    if (data && data.length > 0) {
      return data as Link[];
    }
  } catch (error) {
    console.error("Failed to fetch links page data", error);
  }

  return DRAFT_LINKS;
}

// lib/colors.ts → CSS custom properties read by links.module.css.
const LINKS_THEME = {
  "--page": C.page,
  "--page-alt": C.pageAlt,
  "--white": C.white,
  "--edge": C.warmEdge,
  "--ink": C.warmInk,
  "--body": C.warmBody,
  "--muted": C.warmMuted,
  "--clay": C.clay,
  "--clay-deep": C.clayDeep,
  "--clay-soft": C.claySoft,
  "--clay-border": C.clayBorder,
  "--glass": C.white_82,
  "--sheen": C.white_22,
  "--glow-warm": C.warmGlow,
  "--glow-clay": C.clayGlow,
  "--shadow": C.shadowWarm,
  "--shadow-lg": C.shadowWarmLg,
} as CSSProperties;



function Hero() {
  return (
    <header className={styles.profile}>
      <div className={styles.profilePhoto}>
        <OptimizedPhoto src={PROFILE.photo} alt={ABOUT_PORTRAIT_ALT} sizes="100px" priority objectPosition="50% 40%" />
      </div>
      <div className="min-w-0">
          <h1 className={styles.handle}>{PROFILE.name}</h1>
          <p className={styles.bio}>{PROFILE.bio}</p>
        </div>
        <a
          href={PROFILE.instagram}
          target="_blank"
          rel="noopener noreferrer"
          aria-label="Follow on Instagram"
          className={styles.igIcon}
        >
          <LinkIcon name="instagram" size={20} />
        </a>
    </header>
  );
}

// First link is the filled primary card; the rest fill a two-column grid, and
// a leftover odd tile spans the full row.
function cardVariant(index: number, total: number): LinkCardVariant {
  if (index === 0) return "primary";
  const isLast = index === total - 1;
  const tileCountIsOdd = (total - 1) % 2 === 1;
  return isLast && tileCountIsOdd ? "tileWide" : "tile";
}

function Closing() {
  return (
    <>
      <a href={PROFILE.instagram} target="_blank" rel="noopener noreferrer" className={styles.follow}>
        <LinkIcon name="instagram" size={18} />
        Follow on Instagram
      </a>

      <p className={styles.footer}>
        <NextLink href="/">
          <strong>Chris Solorzano</strong> · Bay Area Photography
        </NextLink>
      </p>
    </>
  );
}

export default async function LinksPage() {
  const links = await getLinks();

  return (
    <div className={`${styles.root} font-sans`} style={LINKS_THEME}>
      <LinksAnalytics />
      <div className={`${styles.glow} ${styles.glowWarm}`} />
      <div className={`${styles.glow} ${styles.glowClay}`} />

      <div className={styles.column}>
        <Hero />

        <div className={styles.links}>
          {links.map((link, i) => (
            <TrackedLink
              key={link.id}
              id={link.id}
              label={link.label}
              url={link.url}
              emoji={link.emoji}
              description={link.description}
              eyebrow={eyebrowForLink(link.url, i)}
              variant={cardVariant(i, links.length)}
              order={6 + i}
            />
          ))}
        </div>

        <LinksFilmstrip />
        <Closing />
      </div>
    </div>
  );
}
