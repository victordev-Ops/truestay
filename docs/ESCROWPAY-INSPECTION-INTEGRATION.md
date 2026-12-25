# TrueStay inspection booking and EscrowPay integration

## Scope

This patch changes the inspection workflow on both web and mobile:

1. A tenant requests an inspection and supplies an availability window (from/until) within the next 90 days.
2. The listing manager accepts, rejects, or proposes another time, and can add appointment terms/instructions for the tenant.
3. Once accepted, the tenant pays the property inspection fee when the listing says it is available, plus TrueStay's fixed ₦1,000 commission.
4. When no property inspection fee is available, the tenant pays only the ₦1,000 TrueStay commission.
5. EscrowPay confirms funding through a signed webhook. The browser return URL is never treated as proof of payment.
6. The tenant receives a one-time QR pass. The assigned listing manager scans it.
7. The manager's device submits GPS coordinates. The server compares the reported position to the property's private saved pin (within 150 metres, reported accuracy at most 100 metres). Only distance and accuracy are stored; the raw device coordinates are not retained.
8. Tenant and manager separately confirm the inspection.
9. A manager/admin can request EscrowPay release only after verified funding, QR scan, GPS verification and both confirmations. EscrowPay payout webhooks determine final settlement state.

## Important payment-provider distinction

This integration uses **EscrowPay's own escrow funding and checkout API**. It does not use Paystack or Flutterwave for the inspection payment. EscrowPay's API documentation describes funding through its hosted checkout using bank transfer, with funds held by its banking partner and release/refund controlled by the marketplace. A payment collected separately through Paystack is not part of that EscrowPay escrow transaction and must not be represented as escrow-protected.

Official documentation:

- API reference: https://docs.escrowpay.app/
- Marketplace flow: https://docs.escrowpay.app/guides/marketplace.md
- Single-beneficiary services flow: https://docs.escrowpay.app/guides/services-escrow.md
- Webhook signature/delivery: https://docs.escrowpay.app/guides/webhooks.md
- Provider overview: https://api.escrowpay.app/

Provider API host in the published docs: `https://production-business-api.escrowpay.app/api/v1`. Test and live keys use the same host; the key environment determines the book. Secret keys use the `X-API-Key` header. Amounts are integer kobo, the minimum transaction is ₦1,000 (`100000` kobo), and money-changing calls require `Idempotency-Key`.

EscrowPay documentation says its API uses a bank-transfer funding flow. Do not route an escrow booking payment through Paystack or another processor. Keep Paystack for a separate non-escrow product only if that is later approved and clearly disclosed.

## Fee calculation

All values are integer kobo:

- TrueStay inspection commission: `100000` (₦1,000).
- Manager fee available: `agent_fee_minor + 100000`.
- Manager fee unavailable: `0 + 100000`.

The manager fee is snapshotted when the tenant submits the request; the listing manager can add appointment instructions but cannot silently change the existing fee snapshot. The manager fee and TrueStay fee are separate beneficiaries in EscrowPay. When a manager fee exists, the transaction has two beneficiaries. When there is no manager fee, TrueStay is the single beneficiary. This avoids pretending that a fixed ₦1,000 commission is a percentage commission.

EscrowPay also has its own funding and payout fees. Its dashboard controls who bears the funding fee. Those provider charges are not TrueStay's ₦1,000 commission and must be reviewed and disclosed before enabling live payments. The hosted checkout should show the actual amount the payer must transfer.

## New/changed source files

- `supabase/migrations/20261225060000_inspection_escrowpay_gps.sql`
- `supabase/functions/inspection-payments/index.ts` (now creates EscrowPay transaction + hosted checkout)
- `supabase/functions/escrowpay-webhook/index.ts` (HMAC signature verification, event deduplication and payment/payout state updates)
- `supabase/functions/inspection-gps/index.ts` (server-side GPS distance validation)
- `supabase/functions/inspection-escrowpay-release/index.ts` (release gating and EscrowPay release requests)
- `apps/web/src/components/inspection-qr-scanner.tsx`
- `apps/mobile/src/InspectionQrScanner.tsx`
- Both listing flows now collect inspection-fee availability and amount.
- Both inspection panels now show the optional fee, EscrowPay checkout, QR scanning, GPS verification, manager activity and Realtime refresh.

## EscrowPay identity and recipient mapping

The server expects a provider party and verified payout-account reference for the tenant and for a manager who is due an inspection fee. The platform's own EscrowPay party and payout-account IDs are configured as Edge Function secrets.

The migration adds `public.escrowpay_party_links`. It stores only provider identifiers and verification states. It must never contain raw NIN, BVN, date of birth, bank account number, or identity-document data. The table is service-role-only; clients cannot write to it.

EscrowPay requires buyer/seller identity verification and verified recipient payout details for payouts. This is an operational onboarding dependency, not something the patch bypasses. The business owner or an authorized adult/business representative must complete the provider's business agreement, KYC and recipient onboarding through the provider's approved process. TrueStay should store only the provider's party/payout IDs and status.

Until those mappings are present, the payment function deliberately returns a setup error rather than taking money without a valid escrow beneficiary.

For an authorized database operator, provider IDs can be linked after EscrowPay confirms verification. This is a server-side administrative operation; replace the placeholders and never put raw identity or bank details in this table:

```sql
insert into public.escrowpay_party_links
  (user_id, party_id, payout_account_id, party_status, payout_account_status)
values
  ('<truestay-user-uuid>', 'PAR_verified_party', 'PAC_verified_payout_account', 'verified', 'verified')
on conflict (user_id) do update set
  party_id = excluded.party_id,
  payout_account_id = excluded.payout_account_id,
  party_status = excluded.party_status,
  payout_account_status = excluded.payout_account_status,
  updated_at = now();
```

For a tenant payer who is not receiving a payout, `payout_account_id` may be `NULL` and `payout_account_status` may remain `pending`; the payer still needs `party_status='verified'`. A manager receiving an inspection fee needs both party and payout account verified. The TrueStay platform party and payout account are server secrets rather than rows in this table.

## Supabase Edge Function secrets

Set the following as **Supabase Edge Function secrets only**. Never add these to `apps/web/.env.local`, `apps/mobile/.env.local`, browser code, GitHub source, or the public `.env.example` values.

- `ESCROWPAY_API_KEY` — server-only EscrowPay secret key. Keep the test key for UAT.
- `ESCROWPAY_WEBHOOK_SECRET` — full `whsec_...` endpoint signing secret, kept exactly as issued.
- `ESCROWPAY_WEBHOOK_SECRET_PREVIOUS` — optional previous signing secret during EscrowPay’s 24-hour rotation overlap; remove it after the overlap ends.
- `ESCROWPAY_PLATFORM_PARTY_ID` — verified TrueStay platform party ID.
- `ESCROWPAY_PLATFORM_PAYOUT_ACCOUNT_ID` — verified TrueStay payout account ID.
- `ESCROWPAY_INSPECTION_ENABLED` — `false` until all sandbox tests and production approvals pass; then enable deliberately.
- `APP_BASE_URL` — deployed TrueStay web origin used for checkout return URLs.
- `INSPECTION_ALLOWED_ORIGIN` — reserved for deployments that replace the permissive native/web CORS default with a strict origin allow-list. The functions still require a valid Supabase bearer token; CORS is not authorization.

Client feature flags are public only:

- Web: `NEXT_PUBLIC_ESCROWPAY_ENABLED=false`
- Mobile: `VITE_ESCROWPAY_ENABLED=false`

Only set a client flag to `true` after the server-side function and provider configuration are ready. The server-side `ESCROWPAY_INSPECTION_ENABLED` flag remains authoritative.

## Deployment commands

After the patch is merged and the target Supabase project is linked, an authorized project operator can review/apply the migration and deploy the functions:

```bash
pnpm install --no-frozen-lockfile
pnpm exec supabase db push
pnpm exec supabase functions deploy inspection-payments
pnpm exec supabase functions deploy inspection-gps
pnpm exec supabase functions deploy inspection-qr
pnpm exec supabase functions deploy inspection-escrowpay-release
pnpm exec supabase functions deploy escrowpay-webhook --no-verify-jwt
```

Set secrets separately; do not commit them:

```bash
pnpm exec supabase secrets set \
  ESCROWPAY_API_KEY='[server-only test key]' \
  ESCROWPAY_WEBHOOK_SECRET='[full webhook signing secret]' \
  ESCROWPAY_PLATFORM_PARTY_ID='[verified TrueStay party ID]' \
  ESCROWPAY_PLATFORM_PAYOUT_ACCOUNT_ID='[verified TrueStay payout account ID]' \
  ESCROWPAY_INSPECTION_ENABLED='false' \
  APP_BASE_URL='https://your-production-domain.example'
```

Do not enable the server flag until sandbox funding, signed webhooks, QR/GPS verification, split release, payout completion and refund/dispute handling have been exercised. Provider identity and business onboarding must be handled by the authorized business representative; the code does not bypass KYC.

## Webhook registration

Register the deployed `escrowpay-webhook` function URL in the EscrowPay business dashboard. Subscribe at least to:

- `transaction.funded`
- `transaction.partially_funded`
- `transaction.overpaid`
- `transaction.expired`
- `transaction.cancelled`
- `charge.failed`
- `charge.reversed`
- `release.completed`
- `release.failed`
- `payout.completed`
- `payout.failed`
- `refund.completed`
- `refund.failed`
- `refund.requires_action`

The webhook function verifies `EscrowPay-Signature` using the full `whsec_` secret as UTF-8, the exact raw request body, HMAC-SHA256, a 300-second timestamp tolerance, and constant-time comparison. It can also accept the previous secret during the documented 24-hour rotation overlap. It deduplicates using the immutable event ID. Funding is additionally checked against the live transaction endpoint before the booking is marked paid.

## Apply and test

1. Install the added web/mobile packages and refresh the lockfile:
   `pnpm install --no-frozen-lockfile`
2. Apply the new migration through the approved Supabase migration process. Do not paste it into production without reviewing the target database and backup/rollback plan.
3. Deploy `inspection-payments`, `escrowpay-webhook`, `inspection-gps`, `inspection-escrowpay-release`, and `inspection-qr`.
4. Set server-only Edge Function secrets, using sandbox credentials first.
5. Register the webhook endpoint and verify a signed test delivery. EscrowPay documents a 300-second timestamp tolerance and a 24-hour overlap for webhook-secret rotation.
6. Populate provider party links only after the provider reports each party and payout account verified.
7. Keep both public feature flags and the server flag disabled until sandbox end-to-end tests pass.
8. Test tenant, manager, unrelated user and anonymous access with RLS enabled.
9. Run:
   - `pnpm typecheck`
   - `pnpm test`
   - `pnpm --filter @truestay/web build`
   - `pnpm --filter @truestay/mobile build`
10. Test camera permissions, QR scanning and GPS on real Android and iOS devices. The Android manifest now declares CAMERA and location permissions. If an iOS target is added, include `NSCameraUsageDescription` and `NSLocationWhenInUseUsageDescription` in its `Info.plist`. Run `npx cap sync android` after dependency installation. Browser GPS and QR scanning are device/browser dependent.

## Production limitations and required UAT

This source patch is not a substitute for provider account activation or real-money certification. Before live use, confirm with EscrowPay support and the signed API Services Agreement:

- The API account is approved for the property-inspection business model.
- The provider permits the manager/platform split used by TrueStay.
- The platform party and manager recipients are verified and eligible for payout.
- The configured provider fee payer and all checkout charges are clear to tenants.
- The business wallet can cover the payout fees. EscrowPay's docs describe release and bank payout as distinct steps; automatic payout can fail if the wallet cannot cover the payout fee.
- Partial funding, overpayment, expired transactions, duplicate webhooks, payout failures, refunds and disputes are exercised in sandbox.
- The provider's 90-day escrow hold resolution is understood. This patch requests buyer-side resolution for any residual funds, but live account settings and contract terms must be verified.

GPS is proximity evidence, not cryptographic proof of physical presence; device location can be inaccurate or manipulated. The workflow therefore requires QR, GPS, and separate confirmations from both parties. For high-value or disputed cases, retain a manual review path.

The current release function submits provider release requests. The webhook is authoritative for payout completion. Failed payout retry/refund administration and a complete admin dispute console remain follow-up production work; do not enable automatic live settlements until those operational procedures are tested.
