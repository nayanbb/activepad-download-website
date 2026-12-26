# Activepad Max continuity preview (not a production cutover)

This branch adds an authenticated Database Management section, public routing endpoint,
read-only membership comparison, and an independent APK link override. Existing live
APKs, original Supabase functions, website release controls and webhooks are unchanged.

## Preview configuration

Create a separate Vercel Edge Config/Global Config for preview, never the production control item.
Set these server-only Vercel environment variables for preview as appropriate:
- ACTIVEPAD_CONFIG_ID
- ACTIVEPAD_CONFIG_READ_TOKEN
- ACTIVEPAD_CONFIG_WRITE_TOKEN (restricted management credential)
- ACTIVEPAD_VERCEL_TEAM_ID (only for team-scoped config)
- ACTIVEPAD_ORIGINAL_SERVICE_KEY, ACTIVEPAD_ALTERNATIVE_SERVICE_KEY (both server only;
  use separate authorized isolated credentials; never NEXT_PUBLIC or commit)
- ACTIVEPAD_CONTINUITY_WRITES_ENABLED (leave unset/false for read-only preview; true only
  on a deliberately isolated preview store or explicitly approved deployment)

The config item is `activepad-routing-v1`. Test using an isolated config item:
```json
{"active":"alternative","epoch":1,"mode":"maintenance","publishDownload":false,"downloadUrl":"","releaseVersion":"","releaseName":""}
```
The public /api/backend-config endpoint returns only validated routing and release fields.
APK clients must allowlist backend projects, separate sessions and pin pending payment
orders to the backend that created them. Do not create orders when routing is unavailable.
Unconfigured routing returns 503, not a guessed backend.

For an independent download link without using a control store, explicitly configure
ACTIVEPAD_EMERGENCY_DOWNLOAD_ENABLED=true, ACTIVEPAD_EMERGENCY_DOWNLOAD_URL,
ACTIVEPAD_EMERGENCY_RELEASE_VERSION and ACTIVEPAD_EMERGENCY_RELEASE_NAME. Use only a
verified MediaFire APK file link and install-test the original ID and signing certificate.
This is an emergency deployment setting, not a routing switch. Do not set it before approval.
The normal original Supabase release routes remain unchanged when no explicit override exists.
When a control store is configured, it takes precedence; no stale env link is revived.

## Remaining gates (do not bypass)

- Original read/export and receive RPCs require separately reviewed and approved additive
  migration; the alternative already has them. Read-only sync preview returns counts only.
- A single active writer must be enforced on both payment order-creation endpoints.
  Old app versions ignore remote routing. Do not switch an old backend to standby
  only by changing the public config. Settle/reconcile pending payments while disabling
  new orders; preserve callback handling. Review concurrent renewals, refunds,
  cancellation and deletion tombstones. No sync/switch writes are exposed until verified.
- Review conflicts, test re-login and entitlements in both directions, test old-order
  reconciliation, preview the signed higher-version APK and independent download path.
- No production merge, deployment, payment change or APK distribution without owner approval.

Unit tests: `node --test lib/continuity/*.test.mjs`.

## Egress & quota monitor
The Database Management panel now shows both organization's cached and uncached egress separately. Both Free plans have a 5 GB allowance for each category; usage is organization-wide, not per project. The monitor queries the official (alpha) Supabase Management API for billing cycle and egress meters only. For live figures, set sensitive Production environment variables `ACTIVEPAD_ORIGINAL_BILLING_TOKEN` and `ACTIVEPAD_ALTERNATIVE_BILLING_TOKEN` to fine-grained, organization-scoped tokens with `billing_read` permissions. Database service keys cannot serve as billing tokens. No usage values are invented when the API is unavailable; the admin can record official dashboard snapshots locally in their browser. These are not live telemetry and are marked stale after 24 hours or reset date. This monitor does not change plans, payments, backend routing or cloud objects.
