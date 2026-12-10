# Phase 2: professional client experience

Default operation uses browser preparation and bounded client ZIP parts with private R2 and existing Vercel/Supabase services; no extra paid worker is required. Both processing/download mode environment variables default to `browser`. See [storage.md](storage.md) for limits, explicit purge continuation and cleanup.

The editor includes Photos, Design, Settings, Favorites, Activity and Delivery. Archived/trash galleries retain read-only favorite review and draft/activity history; existing restoration and retention rules remain in force. The CRM inquiry timeline links to galleries by the exact inquiry foreign key.

## Design and presets

Cover modes: fullscreen, editorial, split, minimal, no cover. Controls include focal point, alignment, typography, shade, text tone and height. Photo layouts include masonry, aspect-ratio justified rows, editorial and uniform contain frames; browsing derivatives never become originals. Background, spacing, size, mobile/desktop columns and sticky navigation are configurable. Preview uses the administrator access boundary and cannot mutate client favorites.

Built-in Graduation, Couples, Weddings, Private delivery, Standard client delivery, Editorial, Quiet and Proofing presets are available. Saved presets snapshot only allowed design/proofing/privacy/download settings and relative expiration policy. They never contain client identities, passwords, tokens, photo IDs or absolute dates. Password-protected settings save as client-only secure-link access with an explicit notice. Applying a preset requires confirmation because it replaces these settings. A single default preset is maintained atomically. Existing galleries retain copied settings after a preset changes or is deleted.

Expiration offers Never, 30 days, 90 days, 6 months, 1 year and Custom. Calendar-month policies clamp month ends and leap days. Expiration disables new access; it does not delete originals.

## Favorites and proofing

A random HttpOnly browser-owner cookie is separate from gallery access. Only its SHA-256 hash is stored. An email supplied with a named list is a label, not verified identity or cross-device recovery. Clearing cookies loses access to that browser's lists; the photographer can still review them. The UI explains this boundary.

Favorites support named lists, hearts in browsing/lightbox, full-collection favorites, per-photo notes and submission. Proofing can enforce maximum or exact selection counts, deadlines and post-submission edit policy. Revision checks and gallery/list locks enforce concurrent edits atomically. Locked/reviewed lists require explicit reopening when changes are disallowed. A list supports at most 10,000 selections and a browser owner at most 20 lists per gallery.

Metadata is loaded in bounded pages without signing every photograph on each mutation. Visible thumbnails request fresh authorized media lazily and offer an explicit retry. Hidden/unavailable photographs are redacted for clients. Admin exports include filenames, Lightroom filenames and formula-safe CSV notes; repeated original filenames are flagged. Creating a photo set adds references rather than duplicating originals.

## Delivery drafts

Publishing never sends email. Delivery prepares an editable server-side draft with recipient, subject, personal message, optional cover/signature, private invitation link, permission-aware download instructions and expiration details. The preview is sandboxed. Exported/Gmail covers are MIME CID attachments, not short-lived signed image URLs.

The explicit Gmail action creates a draft only. It requires confirmation, claims the saved revision, records its external ID, and blocks automatic retries after ambiguous transport/408/5xx outcomes. Repeated confirmed requests return the existing draft. The user reviews and sends in Gmail; this workflow never calls Gmail messages.send or marks delivery complete. Content is frozen after a Gmail request to avoid diverging copies. Link expiry, access-version changes and slug renames require refreshing the draft link. Stale exported files already on a computer cannot be retroactively changed.

## Reporting boundaries

Visits are deduplicated per browser for 30 minutes; administrator preview is excluded. Invitation possession is distinguished from verified identity. Favorite additions/removals and submissions are transactional activity events. Download metrics count requests, not completed transfers. No IP address or owner token is stored in activity details.

Storage reports tracked originals, previews, thumbnails, web copies and known ZIP parts, including retained trash, separated for practice/client galleries. Per-contact totals group the saved email for reporting, never access control. Rates and operations/processing/compute budgets are manually configured estimates, not measured billing. Explicit daily observations produce dated monthly changes; missing history is not invented. Thresholds only display alerts and do not delete photos.

## Browser lifecycle

Keep the admin tab open while uploading and preparing metadata-stripped previews. Server validation precedes atomic Ready publication; R2 originals remain byte-for-byte immutable. Clients keep their tab open while building a selected ZIP STORE part (up to 64 MiB); oversized photographs download directly, and part retries obtain fresh access grants.

Permanent deletion continues through explicit admin API calls after retention and confirmation. Explicit maintenance retires expired browser attempts and revisits confirmed deleted prefixes for late objects. It preserves published/active references and does not delete unrelated originals. Migrations 09 and 10 add these browser processing/cleanup boundaries and have not been applied to production.
