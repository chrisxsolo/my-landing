// Keep download widths aligned with the public site's actual grid breakpoints.
// Capped desktop widths avoid downloading full-monitor images for small cards.
export const PUBLIC_PHOTO_SIZES = {
  homeHero: "(max-width: 760px) calc(59.2vw - 22px), (max-width: 1714px) 62vw, 1059px",
  homeHeroSecondary: "(max-width: 760px) calc(40.8vw - 16px), (max-width: 1714px) 32.4vw, 552px",
  homeSession: "(max-width: 760px) calc(50vw - 24px), (max-width: 1714px) 22.4vw, 383px",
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
