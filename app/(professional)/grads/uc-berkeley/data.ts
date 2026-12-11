import type { SchoolLandingData } from "@/app/components/SchoolLandingTemplate";
import { spotsGuide } from "./spotsGuide";
import { BOOKING_POLICY, PRICING_CATALOG, formatFee } from "@/lib/pricingCatalog";

const { packages, addOns } = PRICING_CATALOG.graduation;
const startingPrice = formatFee(packages.mini.price);

// Spots, timing, and route come from Chris's own UC Berkeley sessions.
// Spot keys match lib/schoolSpots.ts, which the photo tags are stored under.
export const data: SchoolLandingData = {
  school: "UC Berkeley",
  schoolShort: "Berkeley",
  slug: "uc-berkeley",
  city: "Berkeley, CA",
  metaTitle: "UC Berkeley Grad Photos & Session Pricing",
  metaDescription:
    `See UC Berkeley grad photos at Sather Gate, the Campanile and Doe Library. Compare solo base rates from ${startingPrice} and group pricing with Chris Solorzano.`,
  canonicalPath: "/grads/uc-berkeley",
  heroTagline:
    `I’m Chris Solorzano. I photograph Cal grads from Sather Gate to Doe Library, with time for the friends and family who got you here. Solo base rates start at ${startingPrice}.`,
  bodyIntro:
    "Start with the photo you’d most like to frame. If it’s the whole arch at Sather Gate, I’ll step back for the ironwork, then move in close for the details on your stole. We can get both without losing time walking across campus.",
  spots: [
    {
      key: "sather-gate",
      name: "Sather Gate",
      priority: "must-have",
      role: "Where I start",
      description:
        "One of Berkeley's most recognizable landmarks and my favorite place to begin. The historic gate immediately connects your photos to the university.",
      details: [
        "Sather Gate is one of the most recognizable landmarks at UC Berkeley and one of my favorite places to begin a graduation session. The historic entrance creates a distinctive backdrop that immediately connects your photos to the university.",
        "I like starting here because we can capture traditional graduation portraits and then ease into more natural, candid photos around the surrounding campus.",
      ],
      photoIdeas: [
        "Standing beneath Sather Gate",
        "Full-body graduation portraits",
        "Walking toward or away from the gate",
        "Relaxed smiling portraits",
        "Wider frames showing the architecture",
        "Straight-on and diagonal angles of the gate",
      ],
      tip: "Sather Gate is a popular photo spot, especially during graduation season. Starting here lets us photograph it early in the session before we continue through campus.",
    },
    {
      key: "doe-library-entrance",
      name: "Doe Library Front Entrance",
      priority: "must-have",
      role: "Where I finish, near sunset",
      description:
        "Columns and grand architecture for classic graduation portraits. I save it for the end of the session, around sunset, when the light is easier to balance.",
      details: [
        "Doe Library is one of my favorite graduation backdrops at Berkeley. Its columns and impressive architecture make it an excellent location for classic graduation portraits.",
        "My favorite time to photograph the outside of Doe Library is around sunset. Earlier in the day, the building behind you can be much brighter than you are, which makes it harder to keep both the architecture and your face looking good in the same photo.",
        "By finishing at Doe Library around sunset, I can often get a better balance between you and the background, so the details of the building stay visible while the light on you stays soft and flattering. Weather still plays a part, so I adjust on the day.",
      ],
      photoIdeas: [
        "Classic cap-and-gown portraits",
        "Full-body photos with the columns visible",
        "Portraits showcasing the front entrance",
        "Close-up graduation portraits",
        "Natural celebratory photos",
      ],
      tip: "I generally save Doe Library for the end of the session, especially around golden hour. That's an intentional lighting decision, not just a convenient place to stop.",
    },
    {
      key: "doe-library-ledge",
      name: "Doe Library Ledge",
      priority: "must-have",
      role: "Part of the finish",
      description:
        "A different view of Doe Library: a wider frame that brings in the library's architecture and adds variety without a trip across campus.",
      details: [
        "Another favorite composition is photographing graduates near the ledge at Doe Library. This viewpoint lets us bring the library's architecture into a wider background and gives a different perspective from the entrance portraits.",
        "It adds variety to your gallery without traveling to a completely different part of campus, and a few strong frames here often end up among the favorites of the whole gallery.",
      ],
      photoIdeas: [
        "Wide environmental portraits",
        "Graduation portraits with Doe Library behind you",
        "Relaxed standing or seated portraits, where allowed",
        "Celebratory photos",
        "Frames that bring in the surrounding campus",
      ],
      tip: "We stay on solid ground near the ledge. I never ask anyone to stand on an edge or climb the architecture, and we keep walkways clear for everyone else.",
    },
    {
      key: "campanile",
      name: "Campanile (Sather Tower)",
      priority: "highly-recommended",
      description:
        "Berkeley's iconic tower makes an instantly recognizable backdrop for wide, walking, and candid portraits.",
      details: [
        "The Campanile is one of Berkeley's most iconic landmarks and a fantastic location for graduation portraits. The tower is an instantly recognizable university backdrop, and it works in a variety of wider compositions.",
        "I especially like including the Campanile because it shows off the campus without every image being a traditional portrait directly in front of a building.",
      ],
      photoIdeas: [
        "Full-body portraits featuring the tower",
        "Low-angle portraits that keep the whole tower in frame",
        "Walking portraits",
        "Wide environmental photos",
        "Candid and celebratory images",
      ],
      tip: "The Campanile is one of my favorite stops between Sather Gate and Doe Library. We can adjust the exact order around the light and the crowds.",
    },
    {
      key: "hearst-mining",
      name: "Hearst Memorial Mining Building",
      priority: "recommended",
      description:
        "Beautiful classic architecture that looks different from the Campanile and Doe Library, for more variety in your gallery.",
      details: [
        "The Hearst Memorial Mining Building is another beautiful architectural location for Berkeley graduation photos. It offers a different background from the Campanile and Doe Library, which helps create variety throughout the session.",
        "I recommend it if you love classic campus architecture and want a mix of recognizable university landmarks.",
      ],
      photoIdeas: [
        "Graduation portraits in front of the building",
        "Wide architectural photos",
        "Formal cap-and-gown portraits",
        "Natural smiling portraits",
      ],
    },
    {
      key: "mining-circle",
      name: "Mining Circle and Rondo II",
      priority: "recommended",
      description:
        "A round pool and Bruce Beasley's Rondo II sculpture in front of Hearst Mining, for creative portraits with water and art.",
      details: [
        "In front of the Hearst Memorial Mining Building is Mining Circle, with a round pool at its center and a distinctive stainless steel sculpture, Rondo II, by sculptor and Berkeley alumnus Bruce Beasley.",
        "It has a different feel from the traditional campus buildings. The water, the sculpture, and the surrounding architecture make it a fun spot for more creative graduation portraits.",
      ],
      photoIdeas: [
        "Portraits beside the water",
        "Frames that include the sculpture",
        "Wide campus photos",
        "Creative portraits with reflections, when the water allows",
      ],
      tip: "This is a useful optional stop when we're already at Hearst Mining, since the two spots give you two different backgrounds in one place. The pool isn't always filled and areas can be closed, so I treat it as a bonus.",
    },
    {
      key: "cherry-blossoms",
      name: "Cherry Blossoms (seasonal)",
      priority: "seasonal",
      description:
        "In spring, cherry blossoms near some of the campus entrances add soft color and texture, when the trees are in bloom.",
      details: [
        "Spring is an especially beautiful time for graduation photos at Berkeley. When the trees are flowering, some areas near the campus entrances have cherry blossoms that make colorful, natural backgrounds.",
        "I love these spots for graduates who want something softer and more seasonal than traditional architectural portraits. The blossoms add color and texture to your gallery and pair well with the classic landmarks.",
      ],
      photoIdeas: [
        "Soft portraits framed by blossoms",
        "Close-up portraits with color in the background",
        "Relaxed, candid moments under the trees",
      ],
      tip: "March can be a good time to look for blossoms, but the bloom changes from year to year. Stay flexible: the flowers may not be out on your date, and we'll plan the rest of the session either way.",
    },
  ],
  sessionNote:
    "Tell me about the part of Cal you’ll miss. A winter session took us to Haas after the classic campus portraits. Your department building or the path you walked to class can mean just as much as the tower.",
  bestTime:
    "Choose sunrise if you’d like a quieter start at Sather Gate. For warm evening portraits, I like to finish at Doe Library around sunset, when the bright stone behind you and the light on your face are easier to balance. A cloudy morning works beautifully, too. On one doctoral shoot, the clouds kept the light soft all the way from the gate to the bronze bears.",
  whatToWear:
    "Try on your cap, gown, stole and cords together before the shoot. A solid color under the gown leaves room for Cal blue and gold. We can start in full regalia and then take the gown off for portraits in the same outfit with just the stole. If you’re wearing heels, pack flats for the walk to Doe.",
  faqs: [
    {
      q: "How early should I book spring graduation photos at Cal?",
      a: "For a date close to commencement, reach out at least three to four weeks ahead. If you can be flexible, a weekday earlier in spring usually means less waiting at Sather Gate. Send two possible dates and tell me when you need the finished photos.",
    },
    {
      q: "Can my parents or siblings join my solo session?",
      a: "Yes. Family can join for part of your session without counting toward the graduate headcount. Tell me who’s coming and which portrait you want together so we can choose a meeting spot and save time for it.",
    },
    {
      q: "My best friend and I are both graduating. What should we book?",
      a: "Choose a two-graduate session if you both want individual portraits and photos together. Bring your caps and stoles. We can start with separate portraits, then walk through the gate together and finish with a joint cap toss.",
    },
    {
      q: "Can we include my department or doctoral hood?",
      a: "Absolutely. Tell me which building and what details matter, like the velvet trim on your gown or the colors of your hood. I’ll plan a full-length portrait and a closer one, then work your department into the route if time allows.",
    },
    {
      q: "What if there’s a line at Sather Gate?",
      a: "We can take close portraits along the brick path while we wait, or return after another stop. If the gate is your first priority, tell me when you inquire so I can plan around it.",
    },
    {
      q: "Will my gallery be ready for graduation announcements?",
      a: `Allow up to ${PRICING_CATALOG.standardTurnaroundDays} days for the private gallery, then leave time for printing and mailing. If your deadline is closer, ask about ${addOns.expedited.label.toLowerCase()} for ${formatFee(addOns.expedited.price)} before booking.`,
    },
    {
      q: "How do I reserve a Berkeley session?",
      a: `Send your dates, number of graduates and must-have spots. ${BOOKING_POLICY.inquiryResponse} A ${BOOKING_POLICY.retainerPercent}% ${BOOKING_POLICY.retainerRefundability} retainer reserves the date. Complete the contract ${BOOKING_POLICY.contractDeadline} and pay the remaining balance ${BOOKING_POLICY.remainingBalanceDeadline}.`,
    },
  ],
  spotsGuide,
};
