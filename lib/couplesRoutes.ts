// Couples service routes and keys shared by public pages, admin, and APIs.
// Pure constants — safe to import from client and server code.

export const COUPLES_CATEGORY_SLUG = "couples";
export const COUPLES_PORTFOLIO_PATH = "/portfolio/couples";
export const COUPLES_GUIDE_PATH = "/couples-guide";
export const COUPLES_PRICING_PATH = "/pricing/couples";
export const COUPLES_BOOKING_PATH = "/contact?sessionType=Couples+Session";
export const COUPLES_POSING_REFERENCE_PATH = "/admin/guides/couples-posing";

// Sections of the couples pricing page that CTAs deep-link to.
export const COUPLES_PACKAGES_ANCHOR = "packages";
export const COUPLES_ENGAGEMENT_ANCHOR = "engagement";
export const COUPLES_PROPOSAL_ANCHOR = "proposal";
export const COUPLES_PACKAGES_PATH = `${COUPLES_PRICING_PATH}#${COUPLES_PACKAGES_ANCHOR}`;
export const COUPLES_ENGAGEMENT_PATH = `${COUPLES_PRICING_PATH}#${COUPLES_ENGAGEMENT_ANCHOR}`;
export const COUPLES_PROPOSAL_PATH = `${COUPLES_PRICING_PATH}#${COUPLES_PROPOSAL_ANCHOR}`;

// Inquiry-form "Session type" values for the three couples paths. The form
// preselects these exactly, so each must be an option in INQUIRY_SESSION_TYPES.
export const COUPLES_SESSION_TYPE = "Couples Session";
export const ENGAGEMENT_SESSION_TYPE = "Engagement Session";
export const PROPOSAL_SESSION_TYPE = "Surprise Proposal";
