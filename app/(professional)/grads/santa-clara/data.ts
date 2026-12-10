import type { SchoolLandingData } from "@/app/components/SchoolLandingTemplate";

// Spots, timing, and outfits come from Chris's Santa Clara portfolio photos,
// all taken around the Mission. Other parts of campus are offered as requests,
// never described as spots he shoots.
export const data: SchoolLandingData = {
  school: "Santa Clara University",
  schoolShort: "Santa Clara",
  slug: "santa-clara",
  city: "Santa Clara, CA",
  metaTitle: "Santa Clara University Graduation Photographer",
  metaDescription:
    "Graduation portraits at Santa Clara University by Chris Solorzano. Golden hour sessions at the Mission, its fountain, and the rose-lined garden path, with guided posing and a private gallery.",
  canonicalPath: "/grads/santa-clara",
  heroTagline:
    "Graduation portraits at Santa Clara University around the Mission: the fountain out front and the rose-lined path beside it, at golden hour. I guide every session so you always know what to do and the photos feel natural.",
  bodyIntro:
    "At Santa Clara, my sessions have centered on the Mission. The cream walls, tile roofs, palm trees, and rose beds give SCU portraits a warm look that suits golden hour, and the spots sit close together, so the time goes to photos instead of walking. If there's another part of campus you want in your gallery, tell me when you inquire and we'll plan the route around it.",
  spots: [
    {
      name: "Mission Fountain",
      description:
        "The tiered fountain in front of the Mission, with the church soft in the background. It's where I've photographed the champagne spray at golden hour.",
      bestTime: "Golden hour",
    },
    {
      name: "Rose-Lined Mission Path",
      description:
        "A paved path between rose beds that leads to an arched gateway with a cross above it. The roses add color on both sides, and it works well for a cap raise with a little movement.",
      bestTime: "Golden hour",
    },
  ],
  sessionNote:
    "Santa Clara's commencement is in June, and dates near it book first. Send an inquiry early if you have a specific date in mind.",
  bestTime:
    "Golden hour is when I've photographed Santa Clara graduates. Late in the day the low sun warms the Mission's cream walls and throws long shadows down the rose path, and the fountain sits in soft light for the champagne spray.",
  whatToWear:
    "The Santa Clara graduates in my portfolio wore white dresses with the red SCU stole, which stands out against the Mission's cream walls and the roses. The paths around the Mission are paved, so heels are workable.",
  faqs: [
    { q: "Where do you take graduation photos at Santa Clara University?", a: "Around the Mission. I've photographed graduates at the fountain in front of it and on the rose-lined path beside it. If you want other parts of campus in your photos, tell me when you inquire and we'll plan the route around them." },
    { q: "When's the best light at the Mission?", a: "Golden hour. The low sun warms the cream walls and adds long shadows on the rose path, and the fountain sits in soft light." },
    { q: "Can I pop champagne at my session?", a: "Yes, if you'd like that shot. I've photographed it beside the Mission fountain at golden hour. Bring the bottle, and I'll show you how to hold it and where to aim." },
    { q: "Can we shoot during SCU graduation season?", a: "Yes. June commencement is the busiest time, so reach out early if you'd like a session close to your ceremony date." },
    { q: "Can family and friends join the session?", a: "Of course. Group and family frames are part of most grad sessions, and I keep them quick and well-organized." },
  ],
};
