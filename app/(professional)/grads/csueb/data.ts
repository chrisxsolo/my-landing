import type { SchoolLandingData } from "@/app/components/SchoolLandingTemplate";

// Spots and outfits come from Chris's CSU East Bay portfolio photos and his
// own East Bay Sign note on /grad-guide/campus-spots. No view, wind, or
// commencement-date claims: none of them are backed by a session.
export const data: SchoolLandingData = {
  school: "CSU East Bay",
  schoolShort: "CSUEB",
  slug: "csueb",
  city: "Hayward, CA",
  metaTitle: "CSU East Bay Graduation Photographer | CSUEB",
  metaDescription:
    "Graduation portraits at CSU East Bay by Chris Solorzano. The East Bay sign, the Braddock Center, Meiklejohn Hall, and tree-lined campus paths, with guided posing and a private gallery.",
  canonicalPath: "/grads/csueb",
  heroTagline:
    "Graduation portraits at CSU East Bay with clear direction and a smooth, efficient session. I plan the campus route around light and timing so you're never standing around wondering what happens next.",
  bodyIntro:
    "At CSU East Bay, the East Bay letters sign is the one spot that says where you graduated at a glance. I've also photographed graduates outside the Braddock Center for Science and Innovation, on the concrete steps leading up to Meiklejohn Hall, and along the tree-lined paths between buildings, so one session can mix the sign, modern architecture, and greenery.",
  spots: [
    {
      name: "East Bay Sign",
      description:
        "The large East Bay letters are the cleanest, most recognizable graduation photo spot on campus. It's simple and bold, and it tells people where you graduated right away. I use it for a few strong, intentional shots instead of a long sequence.",
    },
    {
      name: "Braddock Center for Science and Innovation",
      description:
        "A modern building with dark panels and glass. I photographed a graduate here in her gown and stole, holding a bouquet of red roses, with low sun across the walkway.",
    },
    {
      name: "Steps to Meiklejohn Hall",
      description:
        "Concrete steps that lead up toward Alexander Meiklejohn Hall. They work for walking shots, like climbing the steps with your gown over your shoulder.",
    },
    {
      name: "Tree-Lined Paths",
      description:
        "Paths under tall trees give a softer background than the buildings. I use them for back shots that show off your stole and for quieter portraits.",
    },
  ],
  sessionNote:
    "Dates near commencement book first. Send an inquiry early if you need a specific date.",
  bestTime:
    "I plan CSU East Bay sessions for the last couple of hours before sunset, the same as most of my campus sessions. The low sun is softer on your face than midday light, and it adds long shadows and warm highlights around the buildings. Actual light always depends on the season, the weather, and shade.",
  whatToWear:
    "The CSUEB graduates in my portfolio wore black: a black dress with a serape stole, and the black gown with an orange and green stole. A dark outfit lets the stole colors stand out, so bring every stole and cord you've earned. Block heels or flats are the easier choice for the paths and steps.",
  faqs: [
    { q: "What are the main photo spots at CSU East Bay?", a: "The East Bay letters sign, the Braddock Center for Science and Innovation, the steps leading up to Meiklejohn Hall, and the tree-lined paths between buildings." },
    { q: "Which CSUEB spot should I prioritize?", a: "The East Bay sign. It's the clearest photo of where you graduated. It gives less variety than the buildings do, so I take a few strong frames there and spend the rest of the session at the other spots." },
    { q: "What should I bring to a CSUEB session?", a: "Every stole and cord you've earned. Graduates I've photographed here wore a serape stole, a First Generation stole, and an orange and green stole, and one brought a bouquet of red roses." },
    { q: "When should I book for CSUEB commencement?", a: "Dates near commencement book first, so send an inquiry early if you need a specific date during that window." },
  ],
};
