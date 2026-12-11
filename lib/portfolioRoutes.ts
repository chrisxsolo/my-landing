export const GRAD_PORTFOLIO_PATH = "/portfolio/grads";
export const FAMILY_PORTFOLIO_PATH = "/portfolio/families";

export function galleryPath(category?: string) {
  if (category === "grads") return GRAD_PORTFOLIO_PATH;
  if (category === "families") return FAMILY_PORTFOLIO_PATH;
  return undefined;
}
