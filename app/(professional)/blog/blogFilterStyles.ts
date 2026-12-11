export const BLOG_FILTER_CSS = `
  .blog-filters { display: flex; align-items: center; justify-content: space-between; gap: 12px; margin-bottom: 16px; }
  .blog-filter-pills { display: flex; flex-wrap: wrap; gap: 6px; }
  .journal-category-select { display: none; }
  .blog-filter-pill, .blog-empty-action { min-height: 44px; border: 1px solid var(--draft-line); padding: 0 14px; color: var(--draft-ink); background: var(--draft-white); font: inherit; font-size: 14px; cursor: pointer; }
  .blog-filter-pill[aria-pressed="true"], .blog-empty-action { background: var(--draft-ink); color: var(--draft-white); border-color: var(--draft-ink); }
  .blog-filter-pill:hover { border-color: var(--draft-ink); }
  .blog-filter-count { font-size: 12px; margin-left: 6px; font-variant-numeric: tabular-nums; }
  .blog-empty-action { margin-top: 14px; }
  .blog-sr-only { position: absolute; width: 1px; height: 1px; margin: -1px; clip-path: inset(50%); overflow: hidden; white-space: nowrap; }
  @media (max-width: 700px) {
    .blog-filters .blog-filter-pills { display: none; }
    .journal-category-select { display: block; width: 100%; min-width: 0; min-height: 44px; border: 1px solid var(--draft-line); padding: 0 8px; font: inherit; }
  }
  @media (max-width: 350px) {
    .blog-filters { flex-wrap: wrap; }
  }
`;
