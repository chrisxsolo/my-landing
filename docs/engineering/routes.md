# API review inventory

216 route files and 364 explicit handlers. Line numbers refer to the corresponding app/api route.ts file. Run `node scripts/route-inventory.mjs` to refresh.

The last column is a review guide inferred at file level. See adminBoundaries.test.ts for actual credential rejection tests. A guard name here cannot establish object ownership or prove the behavior of every branch.

| Path | Methods | Boundary |
|---|---|---|
| `/api/admin/about-photos` | GET L35, POST L71, PATCH L123, DELETE L198 | requireAdmin |
| `/api/admin/analytics` | GET L12, DELETE L41 | requireAdmin |
| `/api/admin/attention` | GET L6 | adminInvoiceRoute |
| `/api/admin/attribution` | GET L25 | requireAdmin |
| `/api/admin/availability` | GET L36, PUT L53, PATCH L84, DELETE L108 | requireAdmin |
| `/api/admin/batch-drafts` | POST L48 | requireAdmin |
| `/api/admin/blog-drafts/[id]/publish` | POST L18 | requireAdmin |
| `/api/admin/blog-drafts/[id]` | GET L26, PATCH L41, DELETE L68 | requireAdmin |
| `/api/admin/blog-drafts` | GET L20, POST L42 | requireAdmin |
| `/api/admin/blog-posts/images` | GET L38, DELETE L50, PATCH L66 | requireAdmin |
| `/api/admin/blog-posts/revisions` | GET L24, POST L36 | requireAdmin |
| `/api/admin/blog-posts` | GET L36, POST L53, PATCH L84, DELETE L123 | requireAdmin |
| `/api/admin/blog-seo` | POST L124 | requireAdmin |
| `/api/admin/booking-approvals` | GET L65, POST L88 | adminInvoiceRoute |
| `/api/admin/booking-bundles/[id]/email-draft` | GET L15 | adminInvoiceRoute |
| `/api/admin/booking-bundles/prepare` | POST L14 | adminInvoiceRoute |
| `/api/admin/booking-bundles` | GET L11, POST L24 | adminInvoiceRoute |
| `/api/admin/case-studies` | POST L23, PATCH L47, DELETE L80 | requireAdmin |
| `/api/admin/chat/conversations/[id]` | GET L8, PATCH L30 | requireAdmin |
| `/api/admin/chat/conversations` | GET L8, POST L24 | requireAdmin |
| `/api/admin/chat` | POST L101 | requireAdmin |
| `/api/admin/client-notes` | GET L13 | requireAdmin |
| `/api/admin/content-health` | GET L14 | requireAdmin |
| `/api/admin/contract-settings` | GET L11, PUT L15 | adminInvoiceRoute |
| `/api/admin/contract-templates/[id]` | GET L25, PUT L33, POST L41 | adminInvoiceRoute |
| `/api/admin/contract-templates` | GET L12, POST L16 | adminInvoiceRoute |
| `/api/admin/contracts/[id]/email` | POST L26 | adminInvoiceRoute |
| `/api/admin/contracts/[id]/pdf` | GET L16 | adminInvoiceRoute |
| `/api/admin/contracts/[id]` | GET L37, PUT L42, POST L54, DELETE L62 | adminInvoiceRoute |
| `/api/admin/contracts/[id]/sign` | POST L18 | adminInvoiceRoute |
| `/api/admin/contracts/[id]/status` | POST L23 | adminInvoiceRoute |
| `/api/admin/contracts/bookings` | GET L16 | adminInvoiceRoute |
| `/api/admin/contracts` | GET L23, POST L33 | adminInvoiceRoute |
| `/api/admin/couples-photos` | GET L43, POST L66, PATCH L133, DELETE L196 | requireAdmin |
| `/api/admin/couples-portfolio` | GET L55, POST L115, PATCH L139, PUT L164, DELETE L190 | requireAdmin |
| `/api/admin/couples-posing-guide` | GET L108, POST L118, PATCH L130, DELETE L176 | requireAdmin |
| `/api/admin/couples-posing-guide/sign` | POST L16 | requireAdmin |
| `/api/admin/couples-posing-prompts` | GET L34, POST L46, PATCH L74, DELETE L111 | requireAdmin |
| `/api/admin/document-reminders` | POST L10 | adminInvoiceRoute |
| `/api/admin/drafts` | GET L86, PUT L125, DELETE L170 | requireAdmin |
| `/api/admin/family-photos` | GET L42, POST L65, PATCH L132, DELETE L195 | requireAdmin |
| `/api/admin/followups` | GET L9, PATCH L14 | adminInvoiceRoute |
| `/api/admin/galleries/[id]/activity` | GET L6 | galleryRoute |
| `/api/admin/galleries/[id]/delivery/[draftId]` | GET L19, PATCH L44, POST L64 | galleryRoute |
| `/api/admin/galleries/[id]/delivery` | GET L7, POST L23 | galleryRoute |
| `/api/admin/galleries/[id]/favorites/[listId]/export` | GET L8 | galleryRoute |
| `/api/admin/galleries/[id]/favorites/[listId]` | PATCH L10 | galleryRoute |
| `/api/admin/galleries/[id]/favorites` | GET L6 | galleryRoute |
| `/api/admin/galleries/[id]/photos` | GET L11, POST L53, PATCH L72 | galleryRoute |
| `/api/admin/galleries/[id]/purge` | POST L8 | galleryRoute |
| `/api/admin/galleries/[id]` | GET L21, PATCH L40, POST L74 | galleryRoute |
| `/api/admin/galleries/[id]/sets` | POST L14, PATCH L28, DELETE L51 | galleryRoute |
| `/api/admin/galleries/[id]/share-email` | POST L14 | galleryRoute |
| `/api/admin/galleries/[id]/uploads/[photoId]/derivatives` | POST L6 | galleryRoute |
| `/api/admin/galleries/[id]/uploads/[photoId]` | POST L12 | galleryRoute |
| `/api/admin/galleries/maintenance` | POST L14, GET L20 | Cron GET, admin POST |
| `/api/admin/galleries/options` | GET L4 | galleryRoute |
| `/api/admin/galleries/presets` | GET L11, POST L16, DELETE L21 | galleryRoute |
| `/api/admin/galleries` | GET L7, POST L12 | galleryRoute |
| `/api/admin/galleries/storage` | GET L10, PUT L20, POST L27 | galleryRoute |
| `/api/admin/grad-poses` | POST L17, PATCH L43, DELETE L77 | requireAdmin |
| `/api/admin/guide-photo-library` | GET L70, POST L136 | requireAdmin |
| `/api/admin/image-library/promote` | POST L52 | requireAdmin |
| `/api/admin/image-library` | GET L135, POST L152 | requireAdmin |
| `/api/admin/inquiries/[id]/resources` | GET L12 | requireAdmin |
| `/api/admin/inquiries/reconcile` | POST L20 | requireAdmin |
| `/api/admin/inquiries/refresh` | POST L96 | requireAdmin |
| `/api/admin/inquiries` | GET L29, POST L62, PATCH L84, DELETE L117 | requireAdmin |
| `/api/admin/inquiry-follow-ups` | GET L62, PATCH L91 | requireAdmin |
| `/api/admin/invoice-settings` | GET L11, PUT L18 | adminInvoiceRoute |
| `/api/admin/invoices/[id]/duplicate` | POST L13 | adminInvoiceRoute |
| `/api/admin/invoices/[id]/email` | POST L26 | adminInvoiceRoute |
| `/api/admin/invoices/[id]/payment-reports` | POST L25 | adminInvoiceRoute |
| `/api/admin/invoices/[id]/payments` | POST L39 | adminInvoiceRoute |
| `/api/admin/invoices/[id]/pdf` | GET L11 | adminInvoiceRoute |
| `/api/admin/invoices/[id]` | GET L38, PUT L43, POST L55, DELETE L67 | adminInvoiceRoute |
| `/api/admin/invoices/[id]/status` | POST L35 | adminInvoiceRoute |
| `/api/admin/invoices/bookings` | GET L15 | adminInvoiceRoute |
| `/api/admin/invoices/export` | GET L11 | adminInvoiceRoute |
| `/api/admin/invoices` | GET L21, POST L33 | adminInvoiceRoute |
| `/api/admin/journal-review` | GET L68, POST L86 | requireAdmin |
| `/api/admin/library-images` | GET L19, POST L37, PATCH L62 | requireAdmin |
| `/api/admin/links` | POST L21, PATCH L51, DELETE L83 | requireAdmin |
| `/api/admin/location-library/[id]/actions` | POST L53 | requireAdmin |
| `/api/admin/location-library/[id]` | GET L27, PATCH L39, DELETE L54 | requireAdmin |
| `/api/admin/location-library` | GET L15, POST L25 | requireAdmin |
| `/api/admin/location-library/sync` | POST L18 | requireAdmin |
| `/api/admin/location-spots` | POST L18, PATCH L43, DELETE L78 | requireAdmin |
| `/api/admin/login` | GET L27, POST L33, DELETE L68 | Login, session probe, logout |
| `/api/admin/manual-payments` | GET L140, POST L168 | requireAdmin |
| `/api/admin/nav-config` | GET L20, PUT L41 | requireAdmin |
| `/api/admin/page-photos` | GET L39, POST L54, PATCH L84, PUT L106 | requireAdmin |
| `/api/admin/payment-staging` | GET L36, POST L68 | requireAdmin |
| `/api/admin/payments` | GET L22, PATCH L64 | requireAdmin |
| `/api/admin/photo-distribution` | GET L25, POST L55 | requireAdmin |
| `/api/admin/photo-sync` | GET L32, POST L43 | requireAdmin |
| `/api/admin/photo-tagging` | GET L89, POST L228 | requireAdmin |
| `/api/admin/portfolio-categories` | POST L17, PATCH L42, DELETE L74 | requireAdmin |
| `/api/admin/portfolio-image-description` | POST L87 | requireAdmin |
| `/api/admin/portfolio-images` | POST L19, PATCH L46, DELETE L79 | requireAdmin |
| `/api/admin/portrait-photos` | GET L43, POST L66, PATCH L133, DELETE L196 | requireAdmin |
| `/api/admin/practice` | GET L20, POST L27 | adminInvoiceRoute |
| `/api/admin/publication-schedules/[id]` | PATCH L34, DELETE L43, POST L86 | requireAdmin |
| `/api/admin/publication-schedules/health` | GET L10 | requireAdmin |
| `/api/admin/publication-schedules` | GET L17, POST L31 | requireAdmin |
| `/api/admin/record-final-payment` | POST L25 | requireAdmin |
| `/api/admin/revalidate` | POST L14 | requireAdmin |
| `/api/admin/review-queue` | GET L17 | requireAdmin |
| `/api/admin/school-spot-conditions` | GET L22, PUT L35 | requireAdmin |
| `/api/admin/school-spot-notes` | GET L19, PUT L32 | requireAdmin |
| `/api/admin/session-contacts` | GET L44 | requireAdmin |
| `/api/admin/session-content/analytics` | GET L9 | requireAdmin |
| `/api/admin/session-content/generate` | POST L20 | requireAdmin |
| `/api/admin/session-content/generate/skip` | POST L11 | requireAdmin |
| `/api/admin/session-content/items/[id]` | PATCH L10 | requireAdmin |
| `/api/admin/session-content/items/[id]/status` | POST L12 | requireAdmin |
| `/api/admin/session-content/jobs` | POST L46, GET L78, DELETE L112 | requireAdmin |
| `/api/admin/session-content/journal-photos` | POST L16, GET L76, DELETE L90, PATCH L118 | requireAdmin |
| `/api/admin/session-content/packages` | POST L14 | requireAdmin |
| `/api/admin/session-content/photos/[id]` | PATCH L12 | requireAdmin |
| `/api/admin/session-content/photos/analyze` | POST L19 | requireAdmin |
| `/api/admin/session-content/photos/curate` | POST L14 | requireAdmin |
| `/api/admin/session-content/photos/finalize` | POST L17 | requireAdmin |
| `/api/admin/session-content/photos` | GET L12, DELETE L37 | requireAdmin |
| `/api/admin/session-content/photos/sign` | POST L15 | requireAdmin |
| `/api/admin/session-content/publish` | POST L15 | requireAdmin |
| `/api/admin/session-content/reconcile` | GET L12, POST L27 | requireAdmin |
| `/api/admin/session-content/schools` | GET L14, POST L25 | requireAdmin |
| `/api/admin/session-content/sessions/[id]/email-facts` | POST L35, GET L81 | requireAdmin |
| `/api/admin/session-content/sessions/[id]/location` | GET L26, POST L42 | requireAdmin |
| `/api/admin/session-content/sessions/[id]/permissions` | PATCH L29 | requireAdmin |
| `/api/admin/session-content/sessions/[id]` | GET L16, PATCH L66 | requireAdmin |
| `/api/admin/session-content/sessions` | GET L13, POST L32 | requireAdmin |
| `/api/admin/session-content/takedown` | POST L11 | requireAdmin |
| `/api/admin/sessions` | GET L138, POST L161, PATCH L194, DELETE L289 | requireAdmin |
| `/api/admin/sessions/sync-gmail` | POST L76 | requireAdmin |
| `/api/admin/sessions/sync-sent-invoices` | POST L25 | requireAdmin |
| `/api/admin/site-settings` | GET L25, PUT L45, DELETE L77 | requireAdmin |
| `/api/admin/storage/sign` | POST L14 | requireAdmin |
| `/api/admin/sync-tone-from-sent` | POST L99 | requireAdmin |
| `/api/admin/testimonials` | GET L33, PATCH L68, DELETE L137 | requireAdmin |
| `/api/admin/users` | GET L7, DELETE L26 | requireAdmin |
| `/api/ai-blog-from-photos` | POST L86 | requireAdmin |
| `/api/ai/examples` | GET L19, POST L38 | requireAdmin |
| `/api/ai/learn` | POST L135 | requireAdmin |
| `/api/ai/rules` | GET L26, POST L62 | requireAdmin |
| `/api/ai/session/latest` | GET L12 | requireAdmin |
| `/api/ai/usage` | GET L20 | requireAdmin |
| `/api/auth/me` | GET L7 | Verified Supabase user |
| `/api/auth/provision-session` | POST L12 | Verified Supabase user |
| `/api/availability` | GET L84 | Public input or public projection |
| `/api/booking/[token]/questionnaire` | POST L12 | Private document capability |
| `/api/calendar/sessions` | GET L66 | Private calendar feed credential |
| `/api/check-payment` | POST L206 | requireAdmin |
| `/api/client-document-recovery` | POST L12 | Public input or public projection |
| `/api/client-sessions` | GET L147 | Verified Supabase user |
| `/api/contact` | POST L104 | Public input or public projection |
| `/api/content-engine/worker` | GET L57, POST L82 | Worker credential or authorized manual path |
| `/api/content-publishing/worker` | GET L81, POST L86 | Worker credential or authorized manual path |
| `/api/contract-notifications/worker` | GET L23, POST L27 | Worker credential or authorized manual path |
| `/api/contract/[token]/decline` | POST L14 | Private document capability |
| `/api/contract/[token]/pdf` | GET L16 | Private document capability |
| `/api/contract/[token]/sign` | POST L21 | Private document capability |
| `/api/contract/[token]/verify` | POST L5 | Private document capability |
| `/api/contract/[token]/viewed` | POST L16 | Private document capability |
| `/api/crm/dot` | POST L32 | Dedicated CRM credential |
| `/api/detect-session-date` | POST L39 | requireAdmin |
| `/api/draft-reply` | POST L126 | requireAdmin |
| `/api/extension/detect-date` | OPTIONS L22, POST L52 | Extension credential, CORS preflight |
| `/api/extension/inquiries` | GET L6, OPTIONS L32 | Extension credential, CORS preflight |
| `/api/extension/invoice-draft` | OPTIONS L17, POST L21 | Extension credential, CORS preflight |
| `/api/followups/worker` | GET L9 | Worker credential or authorized manual path |
| `/api/galleries/[slug]/access` | POST L11 | Gallery access or gallery challenge |
| `/api/galleries/[slug]/downloads/[jobId]/photo` | POST L9 | Gallery access or gallery challenge |
| `/api/galleries/[slug]/downloads/[jobId]` | GET L10 | Gallery access or gallery challenge |
| `/api/galleries/[slug]/downloads` | POST L11 | Gallery access or gallery challenge |
| `/api/galleries/[slug]/favorites/[listId]` | PATCH L12 | Gallery access or gallery challenge |
| `/api/galleries/[slug]/favorites` | GET L19, POST L37 | Gallery access or gallery challenge |
| `/api/galleries/[slug]/photos/[photoId]/download` | POST L5 | Gallery access or gallery challenge |
| `/api/galleries/[slug]/photos/[photoId]` | GET L5 | Gallery access or gallery challenge |
| `/api/galleries/[slug]/photos` | GET L7 | Gallery access or gallery challenge |
| `/api/galleries/[slug]` | GET L6 | Gallery access or gallery challenge |
| `/api/generate-contract` | POST L256 | requireAdmin |
| `/api/gmail/auth` | GET L22 | requireAdmin |
| `/api/gmail/blocked-senders` | GET L11, POST L24, DELETE L41 | requireAdmin |
| `/api/gmail/callback` | GET L16 | Admin session and OAuth state |
| `/api/gmail/inbox` | GET L65 | requireAdmin |
| `/api/gmail/mark-read` | POST L11 | requireAdmin |
| `/api/gmail/message` | GET L43 | requireAdmin |
| `/api/gmail/send` | POST L23 | requireAdmin |
| `/api/gmail/similar-sent` | GET L54 | requireAdmin |
| `/api/gmail/status` | GET L17, DELETE L43 | requireAdmin |
| `/api/gmail/thread` | GET L37 | requireAdmin |
| `/api/inquiry-digest` | GET L31 | Worker credential or authorized manual path |
| `/api/inquiry-follow-ups/worker` | GET L51, POST L56 | Worker credential or authorized manual path |
| `/api/invoice-payment-reports/worker` | GET L43, POST L48 | Worker credential or authorized manual path |
| `/api/invoice/[token]/payment-reports` | POST L61 | Private document capability |
| `/api/invoice/[token]/pdf` | GET L16 | Private document capability |
| `/api/invoice/[token]/viewed` | POST L14 | Private document capability |
| `/api/links/click` | POST L3 | Public input or public projection |
| `/api/links/view` | POST L3 | Public input or public projection |
| `/api/payment-confirmation` | POST L78 | requireAdmin |
| `/api/reminder-templates` | GET L17, POST L38 | requireAdmin |
| `/api/send-email` | POST L61 | requireAdmin |
| `/api/session-reminders` | POST L103 | requireAdmin |
| `/api/sync-payments` | POST L551 | requireAdmin |
| `/api/testimonials` | POST L26 | Public input or public projection |
| `/api/track-event` | POST L19 | Public input or public projection |
| `/api/track-visitor` | POST L25 | Public input or public projection |
| `/api/train-ai` | POST L93 | requireAdmin |
| `/api/transcribe` | POST L13 | requireAdmin |
| `/api/update-blog-images` | POST L8 | requireAdmin |
| `/api/vault` | GET L47, POST L62 | requireAdmin |
| `/api/vault/sync` | POST L77 | requireAdmin |
| `/api/vault/update-rules` | POST L52 | requireAdmin |
| `/api/void-payment` | POST L19 | requireAdmin |
