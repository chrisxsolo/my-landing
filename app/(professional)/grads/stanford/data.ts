import type { SchoolLandingData } from "@/app/components/SchoolLandingTemplate";

// Spots, timing, and outfits come from Chris's published Stanford sessions
// (journal post + portfolio photos). Landmarks he hasn't photographed yet are
// offered as requests, never described as spots he shoots.
export const data: SchoolLandingData = {
  school: "Stanford University",
  schoolShort: "Stanford",
  slug: "stanford",
  city: "Stanford, CA",
  metaTitle: "Stanford University Graduation Photographer",
  metaDescription:
    "Graduation portraits at Stanford University by Chris Solorzano. Golden hour sessions around the Main Quad arcades, Hoover Tower, and the palm-lined road, with guided posing and a private gallery.",
  canonicalPath: "/grads/stanford",
  heroTagline:
    "Graduation portraits around Stanford's Main Quad: the sandstone arcades, the lawn with Hoover Tower behind you, and the palm-lined road at golden hour. I guide every session so you always know what to do and the photos feel natural.",
  bodyIntro:
    "Stanford's sandstone arcades and palm trees give graduation portraits a warm look, especially late in the day. My Stanford sessions have centered on the Main Quad. A recent golden hour session started on the lawn with Hoover Tower behind the graduate, moved to the palm-lined road and the arcades, and finished at the gateway arch as the sun came through it. If you have other landmarks in mind, like Memorial Church or Palm Drive, tell me when you inquire and we'll plan the route around them.",
  spots: [
    {
      name: "Lawn with Hoover Tower",
      description:
        "Open grass with Hoover Tower rising behind you. I like starting here while the sky is still clear blue, just before golden hour, for wide frames with your stole or cap raised.",
      bestTime: "Just before golden hour",
    },
    {
      name: "Palm-Lined Road and Ivy-Covered Arch",
      description:
        "Tall palms on both sides lead the eye to an ivy-covered arch, so the symmetry does a lot of the work. It's a good place for movement, like twirling your stole overhead.",
      bestTime: "Golden hour",
    },
    {
      name: "Main Quad Arcades",
      description:
        "The long rows of sandstone arches make a leading line behind you, and the shade under them stays soft and even. I slow the session down here for quieter portraits, like leaning against a carved column.",
      bestTime: "Shaded all session",
    },
    {
      name: "Gateway Arch",
      description:
        "Late in the session the sun comes straight through the stone gateway and throws long shadows across the cobblestones. It's where I've photographed friends together and the look back over the shoulder.",
      bestTime: "Sunset",
    },
    {
      name: "Campus Fountain",
      description:
        "Sitting on the edge of a fountain gives you a relaxed, seated portrait with the water behind you. I've photographed graduates here at golden hour and at dusk, one of them holding her small dog.",
      bestTime: "Golden hour to dusk",
    },
  ],
  sessionNote:
    "Stanford's commencement is in June, and dates near it book first. Send an inquiry early if you have a specific date in mind.",
  bestTime:
    "Golden hour is when I plan a Stanford session. There's a window of about thirty minutes at the Main Quad when the light turns the sandstone the color of warm honey. I start a little before it on the open lawn, work the palm-lined road and the arcades as the light warms, and finish at the gateway arch when the sun is low enough to shine through it. The arcades stay shaded, so they work at any point in the session.",
  whatToWear:
    "The graduates I've photographed at Stanford wore a white dress or white gown with the cardinal stole, or a cardinal red dress, and both stood out against the sandstone. A long dress or a loose stole also gives you something to move with on the lawn and the palm-lined road. Wear shoes you can walk in: there's grass on the lawn and cobblestones at the gateway arch.",
  faqs: [
    { q: "Where do you take graduation photos at Stanford?", a: "My Stanford sessions have centered on the Main Quad: the lawn with Hoover Tower behind you, the palm-lined road, the sandstone arcades, the gateway arch, and a campus fountain. If you want other landmarks, such as Memorial Church or Palm Drive, tell me when you inquire and we'll build the route around them." },
    { q: "What's the best time of day for Stanford grad photos?", a: "Golden hour. The sandstone turns a warm honey color for about thirty minutes late in the day, and near sunset the sun shines straight through the gateway arch. The arcades are shaded, so they photograph well at any point in the session." },
    { q: "Can a friend or my dog be in some of the photos?", a: "Yes. A friend joined the end of one Stanford session for photos at the gateway arch, and another graduate held her small dog for portraits by the fountain. Tell me ahead of time so I can plan those frames into the route." },
    { q: "Can we shoot around Commencement?", a: "Yes. June is the busiest stretch at Stanford, so if you want photos near your ceremony date, inquire early to secure a time." },
  ],
};
