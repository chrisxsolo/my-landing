import Link from "next/link";
import OptimizedPhoto from "@/app/components/OptimizedPhoto";
import type { SchoolPosts } from "@/app/components/SchoolLandingTemplate";
import { buildBookingIntentParams } from "@/lib/bookingIntent";
import { formatFee, graduationGroupTiers, PRICING_CATALOG } from "@/lib/pricingCatalog";
import { data } from "./data";
import styles from "./BerkeleySessions.module.css";

const { packages, groupMinimumImagesPerPerson, standardMinimumImages, durationRules, headcountRules } = PRICING_CATALOG.graduation;
const groups = graduationGroupTiers();
const singles = [
  {
    ...packages.mini,
    title: "A solo mini",
    copy: "If the portrait you want most is under Sather Gate, start there. We can keep the walk short and get a mix of full-length, close-up and cap toss photos nearby.",
  },
  {
    ...packages.standard,
    title: "A full solo session",
    copy: "Choose this if you want to walk from Sather Gate toward Doe Library, stop for a wide shot with the Campanile and bring your family into a few frames. We’ll adjust the stops if there’s a line.",
  },
];

function inquiry(minutes?: number) {
  const params = buildBookingIntentParams({
    sourcePage: "school-page",
    sessionType: "Graduation Portrait",
    school: data.school,
    ...(minutes && { headcount: 1, duration: `${minutes} minutes` }),
  });
  return `/contact?${params}`;
}

function Friends() {
  return <div className={styles.option}>
    <h3>Graduating together</h3>
    <p>We’ll take individual portraits and photos with friends. Your gallery includes {groupMinimumImagesPerPerson}+ edited photos per graduate. A pair has {durationRules.standardMinutes} minutes together. Groups of {durationRules.groupMinimumSize} or more start at {durationRules.groupMinimumMinutes} minutes.</p>
    <dl className={styles.rates}>
      {groups.map(({ label, ratePerPerson }) => <div key={label}>
        <dt>{label}</dt><dd>{formatFee(ratePerPerson)} each</dd>
      </div>)}
      <div><dt>{headcountRules.groupMaxPeople + 1}+ people</dt><dd>Custom quote</dd></div>
    </dl>
    <Link prefetch={false} href={inquiry()}>Ask about a group session</Link>
  </div>;
}

function Pricing() {
  return <section id="pricing" aria-labelledby="berkeley-pricing" className={styles.spread}>
    <div>
      <h2 id="berkeley-pricing">UC Berkeley grad photo pricing</h2>
      <p>For individual portraits, choose the length by how much of campus you want in your gallery. Both solo sessions include one outfit, guided posing and {standardMinimumImages}+ edited photos.</p>
      <p>These are base rates. Use the estimator to see your total for UC Berkeley, including travel and any extras.</p>
      <Link prefetch={false} href="/pricing/grads#estimate" className="school-link school-link--primary">Estimate your total</Link>
      <Link prefetch={false} href="/availability" className={styles.dates}>Check open dates</Link>
    </div>
    <div>
      {singles.map(({ title, price, durationMinutes, copy }) => <div className={styles.option} key={title}>
        <div className={styles.line}><h3>{title}</h3><span>{formatFee(price)} · {durationMinutes} min</span></div>
        <p>{copy}</p>
        <Link prefetch={false} href={inquiry(durationMinutes)}>Inquire about {durationMinutes} minutes</Link>
      </div>)}
      <Friends />
    </div>
  </section>;
}

function Route() {
  return <section aria-labelledby="berkeley-route" className={styles.spread}>
    <div>
      <h2 id="berkeley-route">A walk from Sather Gate to Doe Library</h2>
      <p>{data.bodyIntro}</p>
      <p>{data.sessionNote}</p>
      <Link prefetch={false} href={`${data.canonicalPath}/spots#route`}>Explore my seven Berkeley photo spots and route</Link>
    </div>
    <ol className={styles.walk}>
      <li><h3>Under the arch</h3>
        <p>I’ll start by lining up the gate behind you. Then take a few steps toward me, hold the edge of your stole and look back over your shoulder. You’ll have something to do with your hands from the first frame.</p>
      </li>
      <li><h3>The Campanile in the distance</h3>
        <p>To get the whole tower in the frame, we’ll leave a little distance between you and Sather Tower. This is a good place to walk side by side with a friend, caps in hand.</p>
      </li>
      <li><h3>On the library steps</h3>
        <p>At Doe I like a formal portrait with the columns, then a wider frame with everyone who came to cheer you on. If walking is a concern, tell me before we meet so we can keep the stops close together.</p>
      </li>
    </ol>
  </section>;
}

function Stories({ posts }: { posts: SchoolPosts }) {
  if (!posts.length) return null;
  return <section aria-labelledby="berkeley-journal" className={styles.journal}>
    <h2 id="berkeley-journal">Berkeley graduation sessions, in photographs</h2>
    <p>See how the light, the regalia and the people you bring change a portrait, even at the same gate.</p>
    <div className={styles.stories}>
      {posts.map(post => <Link prefetch={false} key={post.slug} href={`/blog/${post.slug}`}>
        {post.cover_image_url && <span className={styles.cover}>
          <OptimizedPhoto src={post.cover_image_url} alt={post.cover_image_alt || post.title}
            sizes="(max-width: 540px) 26vw, 136px" quality={75} objectPosition="50% 32%" />
        </span>}
        <span>{post.title}</span>
      </Link>)}
    </div>
  </section>;
}

function BerkeleySessions({ posts }: { posts: SchoolPosts }) {
  return <div className={`school-shell ${styles.sessions}`}>
    <Pricing />
    <Route />
    <Stories posts={posts} />
  </div>;
}

export const berkeleySessions = {
  Details: BerkeleySessions,
  pricingHref: "#pricing",
  offers: [
    ...singles.map(({ label, price, durationLabel }) => ({ name: label, price, description: `Base rate for a ${durationLabel}` })),
    ...groups.map(({ label, ratePerPerson }) => ({
      name: `Group graduation session for ${label}`, price: ratePerPerson, unitText: "graduate", description: "Base rate per graduate",
    })),
  ],
};
