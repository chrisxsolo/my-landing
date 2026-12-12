#!/usr/bin/env bash
# Run from a clean checkout after bootstrapping a disposable Supabase project.
set -euo pipefail
cd "$(dirname "$0")/.."
case "${1:-}" in
  admin|worker|browser|scale) suite="$1" ;;
  *) echo 'Expected admin, worker, browser or scale' >&2; exit 2 ;;
esac
if [[ ! "$SUPABASE_TEST_URL" =~ ^http://127\.0\.0\.1:(54321|56321|57321|55320)$ ]] ||
   [[ -f .env.local || -f .env || -f .env.development || -f .env.development.local ]]; then
  echo "Use a clean checkout and disposable loopback API." >&2
  exit 1
fi
unset RESEND_API_KEY ANTHROPIC_API_KEY OPENAI_API_KEY CLIENT_EMAILS_LIVE INVOICE_EMAILS_LIVE
unset GALLERY_BROWSER_TEST_STORAGE ADMIN_BROWSER_BASE_URL JOURNAL_TEST_URL
export NEXT_PUBLIC_SUPABASE_URL=http://127.0.0.1:55320
export SUPABASE_SERVICE_ROLE_KEY="${SUPABASE_TEST_SERVICE_KEY:?}"
export NEXT_PUBLIC_SUPABASE_ANON_KEY="${SUPABASE_TEST_ANON_KEY:?}"
export ADMIN_SESSION_SECRET=local-gallery-testing-only
export GALLERY_PRACTICE_EMAIL=practice@example.invalid
export GALLERY_STORAGE_DRIVER=local GALLERY_LOCAL_URL=http://127.0.0.1:7331
export GALLERY_LOCAL_ALLOWED_ORIGIN=http://localhost:3100
export GALLERY_PROCESSING_MODE=browser GALLERY_DOWNLOAD_MODE=browser
export NEXT_TELEMETRY_DISABLED=1 BROWSER_FIXTURES=1
if [[ "$suite" == worker ]]; then
  export GALLERY_PROCESSING_MODE=worker GALLERY_DOWNLOAD_MODE=worker
fi
GALLERY_LOCAL_ROOT=$(mktemp -d)
GALLERY_LOCAL_SECRET=$(openssl rand -hex 32)
export GALLERY_LOCAL_ROOT GALLERY_LOCAL_SECRET
pids=()
cleanup() {
  for pid in "${pids[@]}"; do kill "$pid" 2>/dev/null || true; done
  wait || true
}
# Refuse to reuse an unknown local listener, even if it has a healthy login page.
node -e 'for (const port of [55320,7331,3100]) {
  const server = require("node:net").createServer()
  server.listen(port, () => server.close())
}'
trap cleanup EXIT
if [[ "$suite" == admin ]]; then
  node --import tsx scripts/admin-test-api.ts &
elif [[ "$SUPABASE_TEST_URL" == http://127.0.0.1:55320 ]]; then
  node scripts/gallery-test-api.mjs &
else
  node scripts/gallery-test-api.mjs --gateway &
fi
pids+=("$!")
node --import tsx scripts/gallery-storage.ts &
pids+=("$!")
node node_modules/next/dist/bin/next dev --webpack -p 3100 >"$GALLERY_LOCAL_ROOT/server.log" 2>&1 &
pids+=("$!")
for attempt in {1..100}; do
  for pid in "${pids[@]}"; do kill -0 "$pid"; done
  if curl -s --max-time 4 http://localhost:3100/api/admin/login -o /dev/null -w '%{http_code}' | grep -q '^401$'; then break; fi
  if [[ "$attempt" == 100 ]]; then echo "Local application failed to start." >&2; exit 1; fi
  sleep 1
done

export ADMIN_BROWSER_BASE_URL=http://localhost:3100
case "$suite" in
  admin)
    if [[ "${ADMIN_VISUAL:-}" == compare || "${ADMIN_VISUAL:-}" == record ]]; then
      flags=(--update-snapshots=none)
      if [[ "$ADMIN_VISUAL" == record ]]; then flags=(--update-snapshots=all); fi
      npx playwright test --config playwright.admin.config.ts visual.spec.ts --project chromium "${flags[@]}"
    else
      npx playwright test --config playwright.admin.config.ts interactions.spec.ts document-tools.spec.ts workspaces.spec.ts contrast.spec.ts booking-approvals.spec.ts ai-operations.spec.ts inbox-assistant.spec.ts
    fi ;;
  worker)
    if [[ "${FULL_GALLERY_TESTS:-}" == true ]]; then
      npm run test:galleries
    else
      npm run test:galleries -- --exclude '**/load.test.ts'
    fi
    npm run test:galleries:browser -- gallery.spec.ts phase2.spec.ts --trace off --project chromium
    npm run test:galleries:browser -- gallery.spec.ts --trace off --project webkit --project firefox --grep "mobile portrait" ;;
  browser)
    specs=(cloud-file.spec.ts recovery.spec.ts upload-download.spec.ts)
    if [[ "${FULL_GALLERY_TESTS:-}" == true ]]; then specs+=(scale.spec.ts); fi
    npx playwright test --config playwright.gallery-browsermode.config.ts "${specs[@]}" --trace off ;;
  scale) npx playwright test --config playwright.gallery-browsermode.config.ts scale.spec.ts --trace off ;;
esac
