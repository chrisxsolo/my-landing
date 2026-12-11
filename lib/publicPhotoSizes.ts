// Keep download widths aligned with the public site's actual grid breakpoints.
// Capped desktop widths avoid downloading full-monitor images for small cards.
export const PUBLIC_PHOTO_SIZES = {
  homeHero: "(max-width: 760px) calc(59.2vw - 22px), (max-width: 1714px) 61.75vw, 1059px",
  // Share one download between the two graduation placements. The card is
  // wider on phones, the hero on desktop. Reserve height for a 2:3 portrait.
  homeHeroSecondary: "(max-width: 760px) max(168px, 50vw - 24px), (max-width: 1714px) max(294px, 32.2vw), 552px",
  homePortrait: "(max-width: 760px) calc(100vw - 80px), (max-width: 1714px) 42.3vw, 733px",
  homeSession: "(max-width: 760px) calc(50vw - 24px), (max-width: 1714px) 22.4vw, 383px",
  // A 3:2 photo needs 1.875 times a 4:5 frame's width to cover its height.
  // At 2x and above the normal candidates already cover that crop.
  sessionLandscape: "(max-resolution: 1.5dppx) and (max-width: 760px) calc(94vw - 44px), (max-resolution: 1.5dppx) min(42vw, 720px)",
  workLandscape: "(max-resolution: 1.5dppx) and (max-width: 760px) calc(91vw - 41px), (max-resolution: 1.5dppx) and (min-width: 1101px) min(49.2vw, 840px)",
  homeWork: "(max-width: 760px) calc(50vw - 23px), (max-width: 1100px) calc(47.25vw - 7px), (max-width: 1714px) 26.2vw, 447px",
  homeWorkSmall: "(max-width: 760px) calc(50vw - 23px), (max-width: 1100px) calc(47.25vw - 7px), (max-width: 1714px) 19.4vw, 331px",
  splitHero: "(max-width: 1000px) calc(100vw - 40px), (max-width: 1360px) 46vw, 612px",
  blogFeatured: "(max-width: 960px) calc(100vw - 40px), (max-width: 1228px) 54vw, 650px",
  blogCard: "(max-width: 600px) calc(100vw - 40px), (max-width: 960px) 47vw, (max-width: 1228px) 32vw, 386px",
  locationCard: "(max-width: 700px) calc(100vw - 40px), (max-width: 1164px) 48vw, 560px",
  gradGallery: "(max-width: 620px) 46vw, (max-width: 984px) 31vw, 306px",
  guideSpot: "(max-width: 680px) calc(100vw - 44px), (max-width: 984px) 48vw, 470px",
  contact: "(max-width: 800px) calc(100vw - 40px), (max-width: 1228px) 32vw, 400px",
  lightbox: "(max-width: 600px) calc(100vw - 32px), (max-width: 1712px) calc(100vw - 112px), 1600px",
} as const;
