// Copy for the couples guide hub (/couples-guide) — "The Ultimate Bay Area
// Couples Photography Guide". Business facts are derived, never typed in:
// prices, session lengths, and image minimums come from PRICING_CATALOG.couples,
// the delivery window from PRICING_CATALOG.standardTurnaroundDays, and FAQ
// answers from couplesFaqData (the same source as /couples-guide/faq).
// Examples (outfits, prompts, light) describe published couples sessions — the
// same galleries and journal posts clients see — not hypothetical ones.

import { PRICING_CATALOG } from "@/lib/pricingCatalog";
import { formatCurrency } from "@/lib/pricing";
import { FAQS } from "@/app/(professional)/couples-guide/faq/couplesFaqData";

const couples = PRICING_CATALOG.couples;
export const TURNAROUND_WEEKS = PRICING_CATALOG.standardTurnaroundDays / 7;

export const GUIDE_SECTIONS = [
  { id: "approach", label: "My approach" },
  { id: "what-to-expect", label: "What to expect" },
  { id: "locations", label: "Best locations" },
  { id: "what-to-wear", label: "What to wear" },
  { id: "best-time", label: "Best time" },
  { id: "posing", label: "How I help you pose" },
  { id: "pricing", label: "Pricing" },
  { id: "faq", label: "FAQ" },
] as const;

export const APPROACH_POINTS = [
  { title: "Genuine interactions", text: "Real reactions to each other, not smiles held for the camera." },
  { title: "Natural movement", text: "Walking, spinning, and leaning in keep the photos loose and alive." },
  { title: "Playful moments", text: "Silly prompts that get you laughing — the laugh is the photo." },
  { title: "Relaxed posing", text: "Simple direction, so you always know what to do with your hands." },
  { title: "Authentic connection", text: "Quiet in-between moments that look like your relationship." },
  { title: "Bay Area scenery", text: "Bridge views, eucalyptus groves, city piers, formal gardens, and coastal bluffs, chosen to fit the two of you." },
];

export const EXPECT_STEPS = [
  {
    title: "Planning the session",
    text: "You send a date idea and what you're celebrating. I reply with availability and help you pick the session length that fits.",
  },
  {
    title: "Choosing a location",
    text: "We pick a spot together based on the mood you want, how much privacy you'd like, and practical things like walking and parking. Some couples add a second stop: trees at Lovers' Lane first, then Crissy Field or Pier 7 for sunset.",
  },
  {
    title: "Picking outfits",
    text: "I help you coordinate colors and textures with the location, and I'm happy to look at outfit options before the day.",
  },
  {
    title: "Arriving on the day",
    text: "We meet a few minutes early, say hi, and walk the location together while you settle in. No pressure to be \"on\" right away.",
  },
  {
    title: "Guided posing and natural interaction",
    text: "I give clear, simple prompts — walk, lean in, go for a lift or a dip — so you're never standing there wondering what to do. Some of the couples in my portfolio were on their first photoshoot together.",
  },
  {
    title: "Candid moments",
    text: "Between prompts I keep shooting. The laughs, glances, and resets are often the favorite photos in a gallery.",
  },
  {
    title: "Your edited gallery",
    text: `Your professionally edited photos arrive in a private online gallery within ${TURNAROUND_WEEKS} weeks, ready to download, share, and print.`,
  },
];

export const WEAR_PRINCIPLES = [
  { title: "Coordinate, don't match", text: "Pick two or three colors that work together instead of identical outfits. One of you can carry a color while the other wears a neutral." },
  { title: "Neutral and complementary palettes", text: "Most couples in my portfolio chose neutral earth tones: white or cream dresses with tan, brown, rust, and dark trousers. They hold up in warm sunset light and under grey skies alike." },
  { title: "Clothes you can move in", text: "You'll walk, spin, sit, and probably get lifted. Flowing dresses, relaxed trousers, and shoes you can actually walk in make the movement prompts work." },
  { title: "Dress for the location", text: "Black, white, and cream stood out against the stone at the Palace of Fine Arts; rust and cream blended into the dry grass at Mori Point. Bring a layer — the Bay is often cooler and windier than you expect." },
  { title: "Skip busy patterns", text: "Small, high-contrast prints and big logos pull focus. Texture — knit, linen, satin — adds interest without distracting." },
  { title: "Let it look like you", text: "The best outfit is one you'd happily wear on a date together. If you feel like yourselves, it shows." },
];

export const WEAR_BY_SETTING = [
  { setting: "Coast", tips: "At Shark Fin Cove and Mori Point, flowing white dresses, linen shirts, and rust or cream tones caught the breeze and the warm light. Plan on flats, sneakers, or bare feet for sand and bluff trails." },
  { setting: "City and waterfront", tips: "At Pier 7 a white dress next to a dark brown jacket gave clean contrast against the skyline; at Crissy Field a floral dress and a grey sweater read clearly under an overcast sky. Pick shoes that handle planks, gravel, and grass." },
  { setting: "Wooded", tips: "At Lovers' Lane, white and cream stand out against the eucalyptus bark, with burgundy, brown, or khaki to ground them. Wear shoes you can walk a dirt path in." },
  { setting: "Garden", tips: "At Montalvo Arts Center, a white mini dress with ivory heels and a tan sweater with black trousers stood out against the cypresses and hedges. Brick and stone paths make dressier shoes workable." },
];

export const LIGHT_POINTS = [
  { title: "Softer, directional light", text: "When the sun is low, light comes from the side and wraps around faces instead of beating down from above." },
  { title: "Warmer color", text: "Golden hour adds a natural warmth to skin tones and scenery that's hard to recreate in editing." },
  { title: "Fewer harsh shadows", text: "No squinting and no dark shadows under the eyes — just easy, flattering light." },
  { title: "Overcast days work too", text: "Clouds act like a giant softbox. An overcast session at Lovers' Lane gave even skin tones with no color cast, and a cloudy Pier 7 evening turned gold once the sun dipped under the cloud line." },
];

// Prompts that appear in the published couples galleries.
export const POSING_EXAMPLES = [
  "Walking hand in hand and glancing at each other",
  "A lift or a carry",
  "A dip, usually mid-laugh",
  "A piggyback ride",
  "Spinning each other around",
  "Running across the sand together",
  "Sitting close on a bench or a fallen log",
  "Small, quiet moments: foreheads together, a kiss on the temple",
];

export type GuidePackage = { key: string; label: string; detail: string; price: string };

export const GUIDE_PACKAGES: GuidePackage[] = Object.entries(couples.packages).map(([key, pkg]) => ({
  key,
  label: pkg.label,
  detail: `${pkg.durationLabel} · ${pkg.minimumImages}+ edited images`,
  price: key === "proposal" ? `from ${formatCurrency(pkg.price)}` : formatCurrency(pkg.price),
}));

export type GuideAddOn = { key: string; label: string; price: string };

export const GUIDE_ADD_ONS: GuideAddOn[] = Object.entries(couples.addOns).map(([key, addOn]) => ({
  key,
  label: addOn.label,
  price: "price" in addOn ? `+${formatCurrency(addOn.price)}` : addOn.displayPrice,
}));

// The questions the hub answers inline, by exact text in couplesFaqData.
const HUB_FAQ_QUESTIONS = [
  "What if we feel awkward in front of the camera?",
  "What should we wear?",
  "Can we bring our dog?",
  "What happens if it rains?",
  "How far in advance should we book?",
  "Can we choose the location?",
  "Can we bring a second outfit?",
  "When will we receive the gallery?",
  "How do we book?",
];

const ALL_FAQ_ITEMS = FAQS.flatMap((group) => group.items);

export const HUB_FAQS = HUB_FAQ_QUESTIONS.map((question) => {
  const item = ALL_FAQ_ITEMS.find((faq) => faq.q === question);
  if (!item) throw new Error(`Couples FAQ is missing: ${question}`);
  return item;
});
