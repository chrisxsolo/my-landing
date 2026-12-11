import { getPortfolioData, getSiteSettings, getBlogPostSummaries } from "@/lib/professionalData";
import { ABOUT_PORTRAIT_SRC } from "@/lib/aboutFacts";
import { type FeaturedSession, FEATURED_SESSION_SETTING_KEYS } from "@/lib/homepageData";
import defaults from "./photos.json";

const SLOT_KEYS: Partial<Record<keyof typeof defaults, string[]>> = {
  hero: ["home_hero_primary", "home_cover_grads"],
  graduation: ["home_card_grads", "home_cover_grads"],
  couples: ["home_card_couples"],
  families: ["home_card_portrait", "home_cover_families"],
  recentGrad: ["home_story_1"], recentCouples: ["home_story_2"],
  recentFamily: ["home_story_3"], recentWedding: ["home_story_4"],
};

export async function getHomepagePhotos() {
  const [{ images }, settings] = await Promise.all([getPortfolioData(), getSiteSettings()]);
  const photos = Object.fromEntries(Object.entries(defaults).map(([key, fallback]) => {
    const src = SLOT_KEYS[key as keyof typeof defaults]?.map((slot) => settings[slot]).find(Boolean) || fallback.src;
    const published = images.find((image) => image.image_url === src);
    const alt = published?.alt?.trim();
    return [key, { src, alt: alt || (src === fallback.src ? fallback.alt : "Bay Area photography by SoloXSnaps") }];
  })) as typeof defaults;
  const closingSrc = settings.home_final_cta || photos.contactCouples.src;
  const closing = Object.values(photos).find(photo => photo.src === closingSrc) ?? {
    src: closingSrc,
    alt: images.find(image => image.image_url === closingSrc)?.alt?.trim() || "",
  };
  const posts = await getBlogPostSummaries("professional");
  const featured = Object.values(FEATURED_SESSION_SETTING_KEYS).map((key): FeaturedSession | undefined => {
    const post = settings[key] && posts.find((entry) => entry.slug === settings[key]);
    if (!post || !post.cover_image_url) return undefined;
    return { title: post.title, href: `/blog/${post.slug}`, imageUrl: post.cover_image_url,
      imageAlt: post.cover_image_alt || post.title, location: "Featured session", description: post.meta_description || "" };
  });
  return { photos, featured, closing, portrait: settings.home_about_portrait || ABOUT_PORTRAIT_SRC };
}
