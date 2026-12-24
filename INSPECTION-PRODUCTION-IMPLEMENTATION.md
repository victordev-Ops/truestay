# TrueStay inspection workflow implementation

This implementation extends the existing agent CRM appointment table without deleting legacy rows. It adds a tenant-request workflow, property-level inspection fees, Flutterwave checkout/webhook handlers, single-use inspection tokens, two-party attendance confirmation, dispute blocking, and private GPS access after verified payment.

## Implemented application flow

1. A property manager sets the inspection fee in the property detail page. Amounts are stored as integer kobo.
2. An authenticated account with the active `tenant` role requests an inspection for a published property.
3. The backend snapshots the manager's fee. The fixed TrueStay fee is always `100000` kobo (₦1,000), and total due is agent fee + platform fee.
4. The assigned manager accepts, rejects, or proposes another time. The tenant must accept a proposed time.
5. Payment initialization is handled server-side by `inspection-payments`. It uses the saved booking amount, creates a unique Flutterwave `tx_ref`, and returns the hosted checkout URL.
6. `flutterwave-webhook` verifies `verif-hash`, then independently verifies the transaction with Flutterwave's transaction verification API and checks transaction reference, successful status, currency and amount before marking the booking paid.
7. After verified payment, the tenant can request a short-lived, random, one-use check-in token from `inspection-qr`. The database stores only the token hash. The assigned manager verifies the token through the same Edge Function.
8. Tenant and manager independently confirm that the inspection took place. A dispute blocks the settlement workflow.
9. The exact address and GPS coordinates are only returned to a manager or a tenant with a verified paid inspection booking. Public property feeds continue to use approximate location.

## Critical payment safety switches

These switches are intentionally false by default:

```env
NEXT_PUBLIC_INSPECTION_PAYMENTS_ENABLED=false
VITE_INSPECTION_PAYMENTS_ENABLED=false
NEXT_PUBLIC_FLW_SETTLEMENT_APPROVED=false
VITE_FLW_SETTLEMENT_APPROVED=false
INSPECTION_PAYMENTS_ENABLED=false
FLW_SETTLEMENT_APPROVED=false
```

The server requires **both** `INSPECTION_PAYMENTS_ENABLED=true` and `FLW_SETTLEMENT_APPROVED=true` before it will initialize or process an inspection payment. Do not turn them on until:

- Flutterwave has issued and the operator has securely configured the production secret key and webhook secret hash.
- Flutterwave has confirmed in writing that TrueStay's specific account and marketplace arrangement may collect the inspection charge and delay beneficiary settlement until the inspection outcome.
- The manual settlement/payout arrangement, refund path, chargeback handling, fees, account ownership and beneficiary onboarding have been approved.
- Sandbox and production end-to-end tests have passed.

A booking's `settlement_state='pending_provider_approval'` is only a workflow marker. It does not mean money is in escrow or held by Flutterwave. No payout function is enabled in this implementation. The application must never display “paid to agent” until a provider-confirmed payout is reconciled.

Required Edge Function secrets once provider approval exists:

- `FLW_SECRET_KEY`
- `FLW_WEBHOOK_SECRET_HASH`
- `APP_BASE_URL`
- `INSPECTION_ALLOWED_ORIGIN`
- `INSPECTION_PAYMENTS_ENABLED`
- `FLW_SETTLEMENT_APPROVED`

Supabase supplies `SUPABASE_URL`, `SUPABASE_ANON_KEY`, and `SUPABASE_SERVICE_ROLE_KEY` to Edge Functions. Never add the service-role key or Flutterwave secret key to web/mobile `.env` files.

## Supabase migration and functions

Migration: `supabase/migrations/20261224000100_inspection_marketplace_workflow.sql`

Edge Functions:

- `inspection-payments` — authenticated checkout initialization; fails closed unless both payment switches are enabled.
- `flutterwave-webhook` — public webhook endpoint; verifies the Flutterwave secret hash and re-verifies the transaction server-side.
- `inspection-qr` — authenticated token issuance and assigned-agent token verification.

The `supabase/config.toml` function entries set JWT verification on for the two authenticated functions and off only for the signed Flutterwave webhook.

The production project was checked: the inspection workflow columns and Edge Functions are not yet present/deployed. The migration file is included in this archive but **has not been applied to production**. Before applying it to an existing production database, take a backup and review the migration against the current schema. Then apply it with the repository's Supabase migration workflow and verify the migration history. Do not run the old nested `truestay-inspection-update` migration; it is an earlier incomplete foundation and is not the active migration.

## Current limitations / production blockers

- Flutterwave credentials are not present, and settlement approval has not been verified. Therefore no real payment can be initiated and no payout is possible.
- The one-time QR token is currently presented as a text code and can be entered by the manager for server verification. A rendered QR image and in-app camera scanner still need a bundled QR encoder/scanner dependency and device permission testing; do not describe the current text token UI as a completed camera QR scanner.
- Refunds, provider transfer/payout calls, automated no-show adjudication, admin dispute-resolution screens, notification delivery, reconciliation jobs, and provider settlement reconciliation are not activated.
- Dependency installation and full Next/Vite builds could not be run in this environment because the package-manager download from npm registry failed. The changed TypeScript/TSX files passed syntax transpilation; the shared types package typecheck and four new workflow unit tests passed.

## Test coverage added

`packages/types/test/inspection-workflow.test.ts` verifies the fixed fee arithmetic, invalid amount rejection, QR eligibility gates and two-party confirmation gate. Further integration tests are required for Supabase RLS, Edge Functions, Flutterwave sandbox callbacks, retries, duplicate webhooks, refunds and settlement reconciliation.
