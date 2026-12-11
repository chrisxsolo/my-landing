# Dot CRM connection

Dot's local MCP server exposes five tools: connection status, booking search, one-booking lookup, draft options, and atomic invoice/contract draft creation. It calls the production website's dedicated `POST /api/crm/dot` endpoint. Nothing in this interface sends email, issues documents, signs agreements, modifies payments, deletes records, or publishes galleries.

## User workflow

Say: “Dot, use this client's confirmed details to prepare the invoice and contract for my review.” Dot looks up the exact inquiry, reads available templates, collects confirmed date/time/timezone/location/service/price and the payment schedule, then creates linked drafts. Negotiated prices are supported without replacing them with catalog prices. The existing contract wording stays intact. Drafts retain a review requirement in the admin editors.

Existing live documents cause a conflict with instructions to open their review links. This first connection deliberately does not edit existing documents. Repeating an identical request ID returns the original records. A changed payload with that ID is rejected. Missing contract variables are returned for review; saving drafts does not mean they are ready to issue.

## Installation and credentials

1. Apply `supabase/migrations/20261211022419_dot_crm_drafts.sql` to the intended database. The request table uses RLS and grants no access to public/anon/authenticated roles. The function is executable only by `service_role`; it runs with invoker privileges.
2. Generate a random 32-byte token encoded as 64 lowercase hex characters. Store it as `DOT_CRM_TOKEN` in a private `.env` file outside the repository, with mode `0600`, under the user's Codex credentials directory. Never paste it into chat or commit it.
3. Set the SHA-256 of that token (hex digest) as Vercel production `DOT_CRM_TOKEN_SHA256`, then deploy `main`. Only the hash is stored on the website. Admin cookies and the CRM token are not interchangeable.
4. Register a local STDIO server named `soloxsnaps-crm` with `codex mcp add`, launching Node with the repository's installed `tsx` CLI, its absolute `--tsconfig` path and `scripts/dot-crm/server.ts`. Set `DOT_CRM_CREDENTIAL_FILE` to the private credential path. This configuration contains the path, not the token.
5. Restart the MCP connection in the desktop app if necessary and call `soloxsnaps_connection_status` followed by `soloxsnaps_get_draft_options`.

The launcher requires the checkout and its installed dependencies to remain available on this Mac. It uses the pinned MCP SDK development dependency. Its HTTP destination is fixed to `https://www.soloxsnaps.com/api/crm/dot`; redirects are rejected to avoid credential forwarding. It does not load Supabase or admin secrets on the Mac.

Codex host MCP configuration is shared by the desktop app and CLI, as documented in the [official MCP setup guide](https://learn.chatgpt.com/docs/extend/mcp). This local connection does not install a hosted web/mobile plugin.

## Revocation and rotation

Remove or replace production `DOT_CRM_TOKEN_SHA256` and deploy to revoke the old credential. A missing or malformed hash denies every CRM request. Disable/remove the `soloxsnaps-crm` entry in the local MCP settings to stop Dot using it. Rotation requires replacing the private token and production hash together and restarting the MCP connection. Do not reuse the admin password or session secret.

## Verification

Run `npx vitest run tests/unit/dotCrm`, `npx tsc --noEmit`, and lint the changed code. The unit tests cover authentication, strict operation scope, monetary consistency, confirmed facts, preserved template wording and an MCP client/server exchange. Run `tests/integration/dotCrm.verify.sql` against a local test database after the migration; it rolls back synthetic records and checks linked drafts, full transaction rollback, retry/duplicate protection, recipient/template conflicts and anonymous access restrictions.

Live checks should use status and draft options (read-only) and verify that unauthenticated and unsupported operations fail. Do not create a real client invoice simply to test installation. Send and sign continue through the existing reviewed website flow.

The endpoint applies bounded input, uncached responses and a best-effort per-instance rate limit. The credential grants access to the studio's CRM bookings, so keep its file private. Tool schemas enforce required fields and an explicit confirmation declaration; they cannot independently prove that the client actually agreed. Dot must verify that against Chris's conversation or the specific email thread.
