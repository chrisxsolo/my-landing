import { normalizeCategoryTag } from "@/lib/blog/postCategories";
import {
  exploreLinksFor, isProposalStory, PROPOSAL_STORY_LINK, resolvePostService,
  type ServiceSignals, type SiteLink,
} from "@/lib/blog/postService";
import { buildBookingIntentParams } from "@/lib/bookingIntent";
import { builtInSchool } from "@/lib/contentEngine/schools";
import { blogSlugsInBody } from "@/lib/contentEngine/relatedPosts";
import type { ServiceType } from "@/lib/contentEngine/taxonomy";
import { couplesPackageInquiryHref } from "@/lib/couplesInquiry";
import { COUPLES_ENGAGEMENT_PATH } from "@/lib/couplesRoutes";
import { detectSchoolLink } from "@/lib/portfolioCategoryContent";
import type { BlogPost, BlogPostSummary } from "@/lib/professionalData";
import { inquirySessionTypeFor, PUBLIC_SERVICES } from "@/lib/serviceRegistry";

type Context = {
  services: Record<string, ServiceType>;
  locations: Record<string, SiteLink>;
};

function storyContext(post: BlogPostSummary, context: Context) {
  const signals: ServiceSignals = {
    categoryTags: [...(post.sites ?? []), post.category],
    engineService: context.services[String(post.id)],
    tagToCategory: tag => normalizeCategoryTag(tag)?.slug ?? null,
    text: `${post.title} ${post.slug}`,
  };
  const campus = detectSchoolLink(signals.text);
  const service = resolvePostService(signals) ?? (campus ? "grads" : null);
  const school = service === "grads" ? campus : null;
  const location = context.locations[String(post.id)];
  return { signals, service, school, location };
}

// A city can suggest a campus page, but only prefill the inquiry if the
// headline or URL names the school or one of its accepted abbreviations.
function namedCampus(school: SiteLink | null, text: string) {
  if (!school) return undefined;
  const data = builtInSchool(school.href.split("/").at(-1) ?? "");
  if (!data) return undefined;
  const normalize = (value: string) => " " + value.toLowerCase().replace(/[^a-z0-9]+/g, " ") + " ";
  const haystack = normalize(text);
  const aliases = [data.name, data.shortName, ...data.aliases];
  const matched = aliases.some(name => name && !["Berkeley", "Santa Clara"].includes(name) && haystack.includes(normalize(name)));
  return matched ? data.shortName ?? data.name : undefined;
}

function bookingLinks({ service, signals, school }: ReturnType<typeof storyContext>) {
  if (service === "couples" && isProposalStory(signals)) {
    return {
      heading: "Planning a surprise proposal?", link: PROPOSAL_STORY_LINK,
      inquiry: couplesPackageInquiryHref("proposal", "journal"),
    };
  }
  const topics = [signals.text, ...(signals.categoryTags ?? [])].join(" ").replace(/_/g, " ");
  if (service === "couples" && /\belop(?:e|ed|ing|ements?)\b/i.test(topics)) {
    const elopement = PUBLIC_SERVICES.find(item => item.id === "elopements")!;
    return {
      heading: "Planning your elopement?",
      link: { label: "Elopement photography", href: elopement.pricingPath },
      inquiry: `/contact?${buildBookingIntentParams({ sourcePage: "journal", sessionType: elopement.inquirySessionType })}`,
    };
  }
  if (service === "couples" && /\bengagements?\b/i.test(topics)) {
    return {
      heading: "Planning your engagement photos?",
      link: { label: "Engagement photography", href: COUPLES_ENGAGEMENT_PATH },
      inquiry: couplesPackageInquiryHref("engagement", "journal"),
    };
  }
  const name = namedCampus(school, signals.text);
  const sessionType = inquirySessionTypeFor(service);
  const entry = service && PUBLIC_SERVICES.find(item => item.serviceType === service);
  const topic = entry?.label.toLowerCase() ?? (service === "portraits" ? "portrait" : null);
  const params = buildBookingIntentParams({ sourcePage: "journal", sessionType: sessionType ?? undefined, school: name ?? undefined });
  return {
    heading: name ? `Planning graduation photos at ${name}?` : topic ? `Planning ${topic} photos?` : "Planning a photo session?",
    inquiry: sessionType ? `/contact?${params}` : "/contact",
    link: entry?.id === "events" ? { label: "Event pricing", href: entry.pricingPath } : null,
  };
}

// Start with the cached, public journal index (newest first). Prefer shared
// places, then the same service. Leave existing inline recommendations alone.
export function storyLinks(post: BlogPost, summaries: BlogPostSummary[], context: Context) {
  const current = storyContext(post, context);
  const { service, school, location } = current;
  const { heading, inquiry, link } = bookingLinks(current);
  const serviceLinks = exploreLinksFor(service, school, location);
  const explore = link ? [link, ...serviceLinks] : serviceLinks;
  const skip = new Set([post.slug, ...blogSlugsInBody(post.body)]);
  const related = summaries.flatMap(candidate => {
    if (candidate.id === post.id || skip.has(candidate.slug)) return [];
    const match = storyContext(candidate, context);
    const samePlace = Boolean(location && location.href === match.location?.href);
    const sameSchool = Boolean(school && school.href === match.school?.href);
    const sameService = service && service !== "other" && service === match.service;
    if (!sameService && !samePlace) return [];
    return [{ candidate, rank: Number(sameSchool) + Number(samePlace) + Number(Boolean(sameService)) }];
  }).sort((a, b) => b.rank - a.rank).slice(0, 2).map(({ candidate }) => candidate);
  return { heading, inquiry, explore, related };
}
