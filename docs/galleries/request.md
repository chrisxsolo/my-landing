
# SoloXSnaps — Native Client Gallery and Photography Hosting System

## Project Objective

Build a complete, production-ready client gallery management and image delivery system directly into the existing SoloXSnaps website and administrative dashboard.

The objective is to eventually replace Pixieset Client Gallery with our own independently managed photography delivery platform.

The system must provide:

- A professional administrative gallery manager.
- A premium client-facing gallery experience.
- Cloudflare R2 image hosting.
- Full-resolution photography downloads.
- Client favorites and proofing workflows.
- Gallery privacy and security controls.
- Integration with existing clients, bookings, invoices, and contracts.
- Scalable storage without an artificial storage cap.

Use Pixieset Client Gallery as the primary visual and functional reference.

Match its overall usability, layout, navigation patterns, and premium photography experience as closely as practical using independently implemented components and SoloXSnaps branding.

Do not build a generic photo album application.

---

# 1. Existing Application Integration

Before implementing anything:

- Inspect the existing repository and application architecture.
- Review existing database schemas and authentication.
- Review the current administrative dashboard.
- Review the existing booking, client, invoice, and contract systems.
- Reuse existing components, design tokens, authentication, and database infrastructure where appropriate.
- Identify reusable services and avoid duplicating existing client records.

Add a new primary navigation item to the administrative dashboard:

**Client Galleries**

Do not interfere with existing:

- Booking functionality
- Invoice functionality
- Contract functionality
- Portfolio management
- Content Engine
- Photography pricing
- Existing email integrations

Client gallery images must remain completely separate from public portfolio images and the Content Engine unless I explicitly authorize an image for public use.

---

# 2. Administrative Gallery Dashboard

Create a Pixieset-inspired gallery management dashboard.

The administrative interface should be clean, modern, minimal, and primarily white.

## Dashboard Summary

Display:

- Total galleries
- Published galleries
- Draft galleries
- Archived galleries
- Total photographs
- Total storage consumed
- Estimated monthly storage cost
- Recent gallery activity

## Gallery Collections

Display galleries as visually attractive cards with large cover photographs.

Each gallery card should include:

- Gallery cover image
- Gallery name
- Client name
- Session date
- Session category
- Number of photographs
- Storage consumed
- Publication status
- Expiration date, if applicable
- Last updated date
- Quick action menu

Provide both grid and list viewing modes.

## Gallery Filters

Include:

- All galleries
- Drafts
- Published
- Delivered
- Archived
- Expired
- Practice galleries

Allow filtering by:

- Client
- Photography category
- Session date
- Gallery creation date
- Gallery status
- Year

Include search by client name, gallery title, or email address.

## Gallery Actions

Each gallery should support:

- Edit
- Preview
- Publish
- Unpublish
- Share
- Copy gallery link
- Duplicate gallery structure and settings
- Archive
- Restore
- Delete
- Download photographs

Destructive actions must require confirmation.

---

# 3. Gallery Creation Workflow

Add a prominent "New Gallery" button.

When creating a gallery, provide:

- Gallery title
- Existing client selection
- Existing booking selection
- Client name
- Client email
- Session date
- Session location
- Photography category
- Custom URL slug
- Welcome message
- Gallery preset
- Privacy settings

If an existing booking is selected, automatically populate available information from the booking.

Automatically associate the gallery with the relevant client, invoice, contract, and session records where those relationships exist.

Allow standalone galleries without requiring an existing booking.

New galleries must always begin in Draft status.

Creating a gallery must not automatically publish it or notify the client.

## Photography Categories

Reuse the website's existing photography categories.

Examples:

- Graduation
- Couples
- Engagement
- Proposal
- Wedding
- Elopement
- Family
- Maternity
- Portrait
- Event

---

# 4. Individual Gallery Management Interface

Create a dedicated management page for each gallery.

Use a layout inspired by the Pixieset collection editor.

## Persistent Top Navigation

Include:

- Gallery title
- Publication status
- Preview button
- Publish button
- Share button
- More actions menu

## Gallery Sidebar

Include the following sections:

### Photos

Upload, organize, reorder, and manage photographs.

### Design

Customize the client-facing gallery.

### Settings

Manage gallery information, privacy, downloads, and expiration.

### Favorites

Review client favorites and proofing selections.

### Activity

Review gallery visits, downloads, and client interactions.

### Delivery

Manage gallery delivery emails and delivery history.

---

# 5. Photo Upload System

The upload experience must be designed for professional photographers uploading hundreds or thousands of high-resolution photographs at once.

Support:

- Drag-and-drop uploads
- Multiple file selection
- Folder uploads where supported
- JPEG, PNG, and WebP
- Large high-resolution JPEG files
- Configurable concurrent uploads
- Per-file progress indicators
- Overall upload progress
- Upload speed
- Estimated remaining time
- Cancel and retry controls
- Automatic retries for temporary network errors
- Resumable uploads for supported workflows
- Recovery from interrupted upload sessions

Preserve the original filenames.

Detect potential duplicate files using appropriate checksums and metadata.

Do not silently overwrite existing photographs.

The administrator must be able to continue working in other dashboard sections while uploads are in progress, where technically practical.

Do not falsely indicate that uploads can continue after the browser is closed.

Display separate processing states:

- Queued
- Uploading
- Processing
- Ready
- Failed

Only successfully processed photographs should become available to clients.

---

# 6. Cloudflare R2 Object Storage

Use Cloudflare R2 as the primary storage provider for client photographs.

Do not store full-resolution images directly inside PostgreSQL, the application repository, or the application's deployment filesystem.

The database should store image metadata and storage object references.

## Architecture

Use:

- Existing SoloXSnaps frontend and backend
- Existing database infrastructure
- Cloudflare R2 Standard storage
- S3-compatible SDK
- Secure direct-to-R2 uploads
- Background image processing
- Authorized image delivery

Use Cloudflare R2 Standard storage by default because client galleries may be accessed frequently.

## Storage Organization

Use a predictable structure based on immutable gallery and photo identifiers.

Example:

client-galleries/
  {gallery-id}/
    originals/
      {photo-id}.jpg
    previews/
      {photo-id}.webp
    thumbnails/
      {photo-id}.webp
    web-downloads/
      {photo-id}.jpg

gallery-downloads/
  {gallery-id}/
    {download-job-id}.zip

Preserve original filenames in database metadata.

Do not use client names or email addresses as public storage identifiers.

## Upload Architecture

The intended upload workflow:

1. Administrator selects photographs.
2. Backend verifies administrative permissions.
3. Backend creates pending image records.
4. Backend generates authorized, short-lived upload URLs.
5. Browser uploads photographs directly to Cloudflare R2.
6. Backend verifies uploaded object size and metadata.
7. Background worker processes image derivatives.
8. Database records are updated.
9. Photographs become available in the gallery.

Avoid routing large image uploads through the main web application server.

Support multipart uploads when appropriate.

Configure R2 CORS to allow only necessary origins, methods, and headers.

## Environment Variables

Use secure environment variables or platform-managed secrets.

Suggested configuration:

R2_ACCOUNT_ID
R2_ACCESS_KEY_ID
R2_SECRET_ACCESS_KEY
R2_BUCKET_NAME
R2_ENDPOINT

Never expose storage credentials to the frontend.

Use separate development and production storage configurations.

## Official Documentation

https://developers.cloudflare.com/r2/

https://developers.cloudflare.com/r2/api/s3/presigned-urls/

https://developers.cloudflare.com/r2/buckets/cors/

https://developers.cloudflare.com/r2/pricing/

---

# 7. Image Processing and Optimization

Preserve the uploaded original photographs without recompressing, resizing, or otherwise modifying them.

Generate separate image derivatives for browsing.

Suggested derivatives:

| Version | Long Edge | Purpose |
|---|---:|---|
| Original | Original resolution | Full-resolution download |
| Fullscreen preview | 2560px | Client lightbox |
| Gallery preview | 1200px | Gallery grid |
| Thumbnail | 400px | Administrative thumbnails |
| Web download | 2048px | Social media and sharing |

Treat these dimensions as configurable defaults.

Use WebP or another appropriate optimized format for browsing derivatives.

Use high-quality JPEG for client web-size downloads.

Requirements:

- Preserve original aspect ratios.
- Respect EXIF orientation.
- Preserve accurate color reproduction.
- Properly handle embedded color profiles.
- Convert browsing derivatives to sRGB where appropriate.
- Remove sensitive GPS metadata from browsing derivatives.
- Do not upscale smaller photographs.
- Avoid noticeable compression artifacts.
- Generate derivatives without blocking the main application.

Evaluate Sharp/libvips or an equivalent image processing service compatible with the existing deployment architecture.

Do not perform large image processing workloads inside request handlers with restrictive execution limits.

## Performance

Implement:

- Lazy loading
- Responsive image sizes
- Progressive gallery loading
- Image placeholders
- Pagination or virtualization
- Background preloading of nearby lightbox photographs
- Appropriate caching
- Limited concurrent image requests

A gallery containing 1,000 photographs must not attempt to download all 1,000 full-resolution files when opened.

---

# 8. Photo Management and Sets

Allow photographs to be organized into sets within each gallery.

Example wedding gallery:

- Getting Ready
- First Look
- Ceremony
- Couple Portraits
- Reception
- Details

Example graduation gallery:

- Campus Portraits
- Cap and Gown
- Individual Portraits
- Family Photographs

Provide:

- Create, rename, and delete sets
- Drag-and-drop photo ordering
- Bulk selection
- Move photographs between sets
- Copy references to additional sets without duplicating originals
- Sort by filename
- Sort by capture date
- Sort by upload date
- Manual sorting
- Set gallery cover photograph
- Set individual collection cover photographs
- Hide selected photographs
- Replace photographs with edited versions
- Download selected photographs

Replacing an existing photograph should preserve client favorites and photo associations whenever possible.

Provide keyboard shortcuts for common administrative actions.

---

# 9. Client-Facing Gallery Design

The client-facing experience should be inspired by the premium visual experience of Pixieset.

It must feel like a luxury photography delivery platform rather than a standard web application.

## Design Language

Use:

- White or warm-white backgrounds
- Black and charcoal typography
- Elegant serif headings
- Minimal sans-serif interface text
- Generous whitespace
- Thin, subtle borders
- Minimal iconography
- Large photography
- Restrained transitions
- Responsive layouts

Avoid:

- Excessive gradients
- Dashboard-style cards
- Heavy shadows
- Bright accent colors
- Excessive rounded corners
- Unnecessary text
- Distracting animations
- Generic SaaS aesthetics

Photography must remain the primary visual focus.

Use SoloXSnaps branding, not Pixieset branding.

## Gallery URL

Support a dedicated gallery route.

Example:

/gallery/{gallery-slug}

Also support a future branded subdomain:

gallery.soloxsnaps.com

Do not require a separate application deployment unless technically necessary.

---

# 10. Gallery Cover Page

When a client opens their gallery, display an elegant cover experience.

Include:

- Large cover photograph
- Client or gallery name
- Session date
- Subtle SoloXSnaps branding
- "View Gallery" action

Support multiple cover styles:

- Fullscreen photograph
- Centered editorial cover
- Split image and typography
- Minimal photographic cover
- No cover

Allow customization of:

- Cover photograph
- Image focal point
- Title alignment
- Typography
- Overlay opacity
- Text color
- Cover height

Ensure portrait and landscape photographs both display correctly.

---

# 11. Gallery Browsing Experience

After entering the gallery, display a clean navigation bar.

Include:

- Gallery name
- Photo set navigation
- Favorites
- Download
- Share
- Optional slideshow

Support the following gallery layouts:

- Vertical masonry
- Horizontal justified grid
- Editorial grid
- Uniform grid

Use a masonry or justified layout as the default so portrait and landscape photographs can coexist naturally.

Allow the administrator to configure:

- Image spacing
- Thumbnail size
- Desktop column count
- Mobile column count
- Background color
- Typography
- Navigation style

Photos must not be unnecessarily cropped when browsing the gallery.

---

# 12. Fullscreen Photo Viewer

Clicking a photograph should open an immersive lightbox.

Include:

- Large high-quality photograph
- Previous and next controls
- Keyboard navigation
- Mobile swipe navigation
- Favorite button
- Download button
- Photo counter
- Close button
- Optional slideshow

Preload adjacent photographs intelligently.

On mobile, ensure smooth gestures and proper orientation support.

Allow the image to be viewed without distracting interface elements.

---

# 13. Client Download Experience

Support:

- Download an individual photograph
- Download selected photographs
- Download an individual set
- Download the entire gallery
- Download a favorites list

Allow clients to select:

- Original resolution
- Web resolution

Original-resolution downloads must contain the actual uploaded files without additional recompression.

Preserve the original filenames.

## Download All

Large galleries must support asynchronous ZIP generation.

Requirements:

- Generate ZIP archives using a suitable background worker.
- Stream data rather than loading an entire gallery into memory.
- Store completed ZIP files temporarily in Cloudflare R2.
- Display download preparation progress.
- Support retrying failed download jobs.
- Reuse valid completed archives when appropriate.
- Invalidate archives after photographs are changed.
- Automatically expire temporary ZIP files.
- Split very large archives into manageable parts where necessary.
- Authorize access before issuing download URLs.

Do not attempt to generate multi-gigabyte ZIP archives inside short-lived serverless request handlers.

## Download Settings

Allow the administrator to configure:

- Enable or disable downloads
- Enable individual downloads
- Enable full gallery downloads
- Enable original-resolution downloads
- Enable web-resolution downloads
- Require a download PIN
- Require email identification
- Restrict downloads to designated clients

---

# 14. Favorites and Client Proofing

Clients must be able to favorite photographs by selecting a heart icon.

Provide:

- Persistent favorites
- Named favorite lists
- Favorites-only viewing
- Selection counts
- Optional photo-specific notes
- Submit selections to photographer
- Download favorites when permitted

Use optional email identification or secure client access tokens to associate favorites with the correct client without requiring a traditional account.

## Proofing Mode

Create a dedicated proofing gallery preset.

The administrator should be able to configure:

- Maximum number of selections
- Optional selection deadline
- Whether downloads are disabled
- Whether watermarks are enabled
- Whether clients can modify submitted selections
- Whether photo notes are enabled

Example:

A client must select exactly 30 photographs for final editing.

Display:

"18 of 30 photographs selected"

Make submission requirements configurable.

## Photographer Proofing Workflow

The administrator should be able to:

- View submitted favorite lists
- View individual selected photographs
- Review client notes
- Export selected filenames
- Copy filenames for Lightroom Classic
- Export selections as CSV
- Create a new set from selected images
- Mark a selection as reviewed
- Lock or reopen a submitted list

The Lightroom Classic filename export is particularly important because it must eliminate the need to manually locate client-selected photographs.

---

# 15. Gallery Privacy and Security

Client photography must be treated as private by default.

Keep all original photographs and private browsing derivatives in non-public R2 buckets.

Do not make an entire client gallery bucket publicly accessible.

## Privacy Options

Support:

- Unlisted galleries
- Password-protected galleries
- Email-verified client access
- Client-only galleries
- Separate guest access where necessary
- Public galleries only when explicitly enabled

Unlisted galleries must clearly indicate that anyone with the link may access them unless additional protection is enabled.

## Security Requirements

- Use secure, short-lived signed URLs or an authenticated media delivery service.
- Verify gallery permissions before issuing image or download access.
- Verify photo ownership and gallery membership server-side.
- Hash gallery passwords and download PINs.
- Rate-limit password and PIN attempts.
- Prevent cross-gallery unauthorized access.
- Use secure session cookies where appropriate.
- Prevent unauthorized administrative actions.
- Validate uploaded files.
- Enforce configurable upload size limits.
- Prevent directory traversal.
- Protect credentials from browser exposure.
- Avoid shared public caching of private photographs.
- Add appropriate audit logging.
- Exclude private galleries from sitemaps.
- Use noindex and nofollow directives.

Ensure expired, archived, and unpublished galleries cannot receive new media authorization.

Document the limited remaining validity of previously issued signed URLs.

Do not treat hidden URLs, robots.txt, or disabled right-clicking as actual security mechanisms.

---

# 16. Gallery Delivery and Email Integration

Integrate with the existing SoloXSnaps email system.

Create a "Deliver Gallery" workflow.

The administrator should be able to:

- Select the client email address
- Preview the email
- Edit the subject
- Edit the message
- Include the gallery cover photograph
- Include the gallery link
- Include access instructions
- Include download instructions
- Include expiration information when applicable

Create a beautiful, branded gallery delivery email.

Example:

Subject: Your photos are ready!

Hi [Client First Name],

Your gallery is officially ready! Thank you so much for letting me be a part of your session.

You can view and download your photographs using the link below.

[View Your Gallery]

I hope you love the photos!

Use the existing SoloXSnaps branding and email signature configuration.

## Strict Email Safety Rule

Never automatically send an email when:

- Creating a gallery
- Uploading photographs
- Publishing a gallery
- Generating a download
- Editing gallery settings
- Testing functionality

Always create a draft for review when initiating client gallery delivery.

Never send client emails without explicit authorization through the approved email workflow.

Track email delivery status only when actual delivery has been confirmed.

---

# 17. Gallery Activity and Analytics

Add a dedicated activity section.

Track meaningful interactions, including:

- First gallery visit
- Most recent visit
- Total visits
- Identified client visits
- Favorite selections
- Proofing submissions
- Individual download requests
- Full gallery download requests
- Download completion when verifiable
- Gallery delivery history

Distinguish verified clients from anonymous visitors.

Avoid intrusive tracking and unnecessary personal data collection.

Display a chronological activity timeline.

---

# 18. Storage Management

Add a dedicated storage management page.

Show:

- Total R2 storage used
- Original image storage
- Preview image storage
- Thumbnail storage
- Temporary ZIP storage
- Storage per gallery
- Storage per client
- Monthly storage growth
- Estimated monthly hosting costs

Allow sorting galleries by storage consumption.

Display configurable cost alerts.

Examples:

- 500 GB
- 1 TB
- 2 TB
- $25 monthly estimated storage cost
- $50 monthly estimated storage cost

Make pricing configurable instead of hard-coding R2 pricing permanently.

Include separate estimates for:

- Storage
- Object operations
- Image processing
- Background compute

Do not impose an arbitrary 100 GB gallery storage limit.

---

# 19. Gallery Expiration, Archiving and Deletion

Allow configurable gallery expiration dates.

By default, do not automatically expire or delete client galleries.

Support:

- Never expires
- 30 days
- 90 days
- 6 months
- 1 year
- Custom expiration date

Distinguish between:

- Published: accessible to authorized clients.
- Expired: access disabled, files retained.
- Archived: access disabled, files retained.
- Deleted: scheduled for permanent removal.

Provide a trash system with a configurable recovery period, initially 30 days.

Permanent deletion must:

- Require explicit confirmation.
- Remove all relevant database records or references safely.
- Remove unreferenced original photographs.
- Remove associated derivatives.
- Remove temporary ZIP archives.
- Avoid deleting images still referenced elsewhere.
- Record the deletion in an audit log.

Implement orphaned-object detection and cleanup.

Never silently delete client photographs to reduce hosting costs.

Document an independent backup and disaster recovery strategy.

Cloudflare R2 is gallery hosting, not a replacement for my local photography archives and separate backups.

---

# 20. Database Architecture

Review the existing schema before creating new tables.

Potential entities:

- client_galleries
- gallery_sets
- gallery_photos
- gallery_photo_sets
- gallery_settings
- gallery_presets
- gallery_access_sessions
- gallery_favorite_lists
- gallery_favorite_items
- gallery_activity
- gallery_download_jobs
- gallery_delivery_records
- gallery_upload_jobs
- gallery_storage_metrics

Use appropriate:

- UUIDs
- Foreign keys
- Database indexes
- Unique constraints
- Access policies
- Timestamps
- Audit records
- Transaction boundaries

Store image metadata such as:

- Original filename
- R2 object key
- Image dimensions
- File size
- MIME type
- Checksum
- Capture date
- Sort position
- Processing status
- Derivative object keys
- Version information

Use the existing clients and bookings tables wherever appropriate.

Avoid creating a second independent client database.

---

# 21. Gallery Presets

Allow reusable gallery configuration presets.

Create initial presets for:

- Standard client delivery
- Graduation
- Couples
- Weddings
- Proofing
- Private delivery

Presets should include:

- Cover style
- Typography
- Grid layout
- Privacy settings
- Download permissions
- Favorites settings
- Watermark settings
- Expiration settings

Allow one preset to be selected as the default.

---

# 22. Watermarking

Provide optional watermarking for proofing galleries.

Support:

- Custom SoloXSnaps logo
- Text watermark
- Opacity
- Position
- Scale

Apply watermarks only to generated derivatives and designated download versions.

Never permanently modify the uploaded original photographs.

For standard final client delivery, watermarking should be disabled by default.

---

# 23. Mobile Experience

Prioritize mobile usability for both clients and the administrator.

The client experience must work properly on:

- iPhone
- iPad
- Android
- Desktop browsers

Test:

- Touch navigation
- Fullscreen image viewing
- Favorites
- Downloading individual photographs
- Downloading ZIP archives
- Landscape and portrait orientation
- Slow mobile networks
- Password entry
- Gallery navigation

Provide appropriate download instructions for iOS and Android.

The administrative dashboard should allow basic gallery management and delivery from a mobile device.

---

# 24. Practice Galleries

Integrate with the existing practice-client workflow used by the invoice and contract systems.

Create a "Practice Gallery" option.

Requirements:

- Use the designated practice client.
- Clearly label practice galleries.
- Isolate practice galleries from real client metrics.
- Prevent accidental delivery to real clients.
- Support testing uploads.
- Support testing downloads.
- Support testing favorites.
- Support testing passwords.
- Support testing proofing submissions.
- Support testing gallery email drafts.

Provide an option to safely clear all practice galleries and their associated storage.

---

# 25. Existing Pixieset Gallery Migration

Provide a migration-friendly workflow for existing client galleries.

Support importing:

- Locally downloaded Pixieset gallery folders
- ZIP archives where appropriate
- Original filenames
- Existing client information
- Session dates
- Gallery names
- Organized photo sets

Provide bulk import capabilities in a later implementation phase.

Do not scrape private Pixieset galleries or rely on undocumented APIs.

Do not delete or modify existing Pixieset galleries during migration.

Existing Pixieset links should remain available until migration has been verified and I decide to retire them.

---

# 26. Implementation Priorities

## Phase 1 — Core Gallery System

- Database architecture
- R2 integration
- Administrative gallery dashboard
- Client and booking associations
- Gallery creation
- Photo upload
- Image processing
- Photo organization
- Client-facing gallery
- Privacy controls
- Individual image downloads
- Full gallery ZIP downloads
- Practice gallery testing

## Phase 2 — Professional Client Experience

- Gallery cover customization
- Gallery presets
- Favorites
- Proofing
- Lightroom filename exports
- Branded delivery email drafts
- Gallery activity
- Storage analytics
- Gallery expiration and archiving

## Phase 3 — Workflow Optimization

- Bulk gallery migration
- Advanced watermarking
- Additional gallery design templates
- Advanced storage management
- Automated cleanup of temporary files
- Performance improvements
- Optional Lightroom Classic upload integration

## Out of Scope

Do not implement the following unless requested later:

- Print storefront
- Print fulfillment
- Payment processing
- Client subscriptions
- AI facial recognition
- Video hosting
- RAW photography delivery
- Multi-photographer SaaS accounts

This is a photography delivery platform for my own business, not a commercial SaaS product.

---

# 27. Testing and Acceptance Criteria

Test the following before considering the system production-ready:

- Creating galleries from existing bookings.
- Creating standalone galleries.
- Uploading a gallery containing 100 photographs.
- Uploading a gallery containing 1,000 photographs.
- Upload interruption and recovery.
- Duplicate filename handling.
- Accurate color reproduction.
- Portrait and landscape image rendering.
- Original-resolution download integrity.
- Web-resolution downloads.
- Large ZIP archive generation.
- Mobile gallery browsing.
- Favorites persistence.
- Proofing submission limits.
- Gallery password security.
- Download PIN security.
- Unauthorized cross-gallery access attempts.
- Expired gallery access.
- Unpublished gallery access.
- Practice gallery isolation.
- Accurate storage calculations.
- Email draft creation without sending.
- Recovery of deleted galleries.
- Permanent deletion and storage cleanup.
- Existing booking, invoicing, and contract functionality.

Use browser-based end-to-end testing in addition to unit and integration tests.

Do not report functionality as verified unless it has actually been tested.

Clearly identify any functionality that requires my authenticated browser or manual configuration.

---

# 28. Deployment and Implementation Rules

Start by auditing the existing architecture.

Identify:

- Existing application framework
- Hosting environment
- Database infrastructure
- Authentication system
- Current email integration
- Background processing limitations
- Deployment constraints
- Required Cloudflare configuration

Propose a technical implementation plan based on the actual repository.

Then implement Phase 1 on a dedicated feature branch.

Requirements:

- Preserve all existing application functionality.
- Use version-controlled database migrations.
- Avoid destructive production schema changes.
- Use isolated development and testing environments.
- Keep credentials out of source control.
- Document required Cloudflare setup steps.
- Provide rollback instructions.
- Run automated tests.
- Perform visual and functional QA.

Do not deploy to production, alter production data, or send real client communications without my explicit approval.

If Cloudflare credentials or account configuration are missing, continue implementing all parts that can be built and tested locally using an appropriate storage adapter.

Do not pretend that mock storage is a verified Cloudflare integration.

---

# Final Product Vision

The finished system should feel like SoloXSnaps has its own native version of Pixieset Client Gallery.

The workflow should be:

Client inquiry
→ Booking
→ Invoice
→ Contract
→ Photography session
→ Gallery creation
→ Photo upload
→ Gallery delivery
→ Client downloads
→ Favorites and proofing
→ Archiving

Everything should be accessible from one integrated administrative dashboard.

The client should never feel like they are being redirected to an unrelated third-party photography platform.

The experience should be premium, fast, private, elegant, reliable, and unmistakably SoloXSnaps.

Prioritize the client experience, photography quality, security, and long-term maintainability over unnecessary features.
