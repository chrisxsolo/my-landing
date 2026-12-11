// Keep download widths aligned with the public site's actual grid breakpoints.
// Capped desktop widths avoid downloading full-monitor images for small cards.
export const PUBLIC_PHOTO_SIZES = {
  homeHero: "(max-width: 1000px) calc(100vw - 40px), (max-width: 1520px) 46vw, 688px",
  homeSession: "(max-width: 380px) 88vw, (max-width: 1100px) 44vw, (max-width: 1600px) 22vw, 340px",
  homeWork: "(max-width: 700px) 44vw, (max-width: 1600px) 24vw, 370px",
  splitHero: "(max-width: 1000px) calc(100vw - 40px), (max-width: 1360px) 46vw, 612px",
  blogFeatured: "(max-width: 960px) calc(100vw - 40px), (max-width: 1228px) 54vw, 650px",
  blogCard: "(max-width: 600px) calc(100vw - 40px), (max-width: 960px) 47vw, (max-width: 1228px) 32vw, 386px",
  locationCard: "(max-width: 700px) calc(100vw - 40px), (max-width: 1164px) 48vw, 560px",
  gradGallery: "(max-width: 620px) 46vw, (max-width: 984px) 31vw, 306px",
  guideSpot: "(max-width: 680px) calc(100vw - 44px), (max-width: 984px) 48vw, 470px",
  contact: "(max-width: 800px) calc(100vw - 40px), (max-width: 1228px) 32vw, 400px",
  lightbox: "(max-width: 600px) calc(100vw - 32px), (max-width: 1712px) calc(100vw - 112px), 1600px",
} as const;
