export const BLOG_INDEX_CSS = `
  .blog-page { color: var(--draft-ink); }
  .blog-shell { width: min(94.5%, 1360px); margin-inline: auto; }
  .journal-heading { display: grid; grid-template-columns: 1.3fr 1fr; align-items: end; column-gap: 8%; padding: clamp(35px, 4vw, 66px) 0 30px; border-bottom: 1px solid var(--draft-line); }
  .journal-heading h1 { margin: 0; }
  .journal-heading p { color: var(--draft-copy); max-width: 49ch; margin: 0 0 3px; }
  .blog-list { padding: 18px 0 clamp(56px, 7vw, 96px); }
  .blog-featured, .blog-card { text-decoration: none; color: inherit; }
  .blog-featured { display: grid; grid-template-columns: minmax(0, 1.48fr) minmax(0, 1fr); align-items: center; gap: clamp(26px, 4vw, 68px); margin: 0 0 48px; }
  .blog-featured-media, .blog-card-media { position: relative; overflow: hidden; background: var(--draft-soft); aspect-ratio: 4 / 3; }
  .blog-featured-media-empty, .blog-card-media-empty { height: 100%; display: grid; place-items: center; }
  .blog-featured-body { max-width: 52ch; }
  .blog-featured-label, .blog-card-date { font-size: 12px; color: var(--draft-muted); font-weight: 500; }
  .blog-featured-title { margin: 10px 0 12px; }
  .blog-featured-excerpt, .blog-card-excerpt { margin: 0; color: var(--draft-copy); }
  .blog-featured-meta { display: flex; gap: 9px; align-items: center; font-size: 13px; margin: 15px 0; color: var(--draft-muted); }
  .blog-featured-meta-dot { width: 3px; height: 3px; background: currentColor; border-radius: 50%; }
  .blog-featured-cta, .blog-card-cta { display: inline-flex; align-items: center; gap: 8px; }
  .blog-featured:hover h2, .blog-card:hover h2 { text-decoration: underline; text-decoration-thickness: 1px; text-underline-offset: 5px; }
  .blog-grid { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: clamp(20px, 2vw, 32px); }
  .blog-page .blog-card { display: block; padding-bottom: 14px; }
  .blog-card-date { display: block; margin: 0 0 8px; }
  main.blog-page .blog-grid h2.blog-card-title { font-size: clamp(26px, 2.4vw, 35px) !important; margin: 0; }
  .blog-card-excerpt { font-size: 15px; }
  .blog-card-cta { margin-top: 16px; }
  .blog-empty { text-align: center; padding: 40px 20px; background: var(--draft-soft); }
  .journal-crumbs, .journal-related { display: flex; align-items: center; flex-wrap: wrap; gap: 6px 10px; }
  .journal-crumbs { padding-top: 12px; font-size: 13px; color: var(--draft-muted); }
  .journal-crumbs a, .journal-related a { display: inline-flex; align-items: center; min-height: 44px; color: inherit; text-decoration: underline; text-underline-offset: 3px; }
  .journal-archive-heading { padding-top: 14px; }
  .journal-archive-grid { margin-block: 24px 46px; }
  .journal-related { gap: 8px 24px; border-top: 1px solid var(--draft-line); padding: 16px 0 48px; }
  @media (max-width: 960px) {
    .blog-shell { width: calc(100% - 32px); }
    .blog-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  }
  @media (max-width: 700px) {
    .journal-heading { display: block; padding: 24px 0 16px; }
    .journal-heading p { margin: 10px 0 0; }
    .journal-archive-heading { padding-top: 6px; }
    .blog-list { padding-top: 14px; }
    .blog-featured { display: block; margin-bottom: 30px; }
    .blog-featured-body { padding-top: 12px; }
    .blog-featured-title { margin-top: 4px; }
  }
  @media (max-width: 600px) {
    .blog-grid { grid-template-columns: minmax(0, 1fr); }
  }

  .blog-page .blog-featured { padding-bottom:clamp(28px, 4vw, 60px); border-bottom:1px solid var(--draft-line); }
  .blog-page .blog-featured-media { aspect-ratio:1.55; }
  .blog-page .blog-card-media { aspect-ratio:1.25; }
  .blog-card-body { max-width:54ch; }
  .blog-page .blog-card-excerpt { margin-top:10px; line-height:1.65; }
  .blog-page .journal-heading h1 { line-height:1.02; text-wrap:balance; }
  @media (hover:hover) and (prefers-reduced-motion:no-preference) {
    .blog-featured-media img, .blog-card-media img { transition: transform .55s cubic-bezier(.2,.7,.2,1); }
    .blog-featured:hover img, .blog-card:hover img { transform:scale(1.025); }
  }
`;
