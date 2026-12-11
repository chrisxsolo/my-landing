// What the client portal shows for a session's invoice, contract and gallery
// when they come from the native records instead of hand-typed statuses.

/** One details tile: what to say, and where the client can open the document. */
export type PortalDocumentTile = {
  status: string;
  /** Site-relative path to the client's own document page; null when it no longer opens. */
  href: string | null;
  /** The link's wording, e.g. "View invoice". */
  action: string;
};

export type PortalDocuments = {
  invoice: PortalDocumentTile | null;
  contract: PortalDocumentTile | null;
  /** Site-relative path to the client's published gallery. */
  galleryHref: string | null;
};
