> **Superseded:** this document records the earlier inspection workflow and Flutterwave-disabled payment state. For the current EscrowPay integration, fee-availability switch, QR camera scanner, GPS proximity verification and manager workspace, use [`../../../docs/ESCROWPAY-INSPECTION-INTEGRATION.md`](../../../docs/ESCROWPAY-INSPECTION-INTEGRATION.md).

# TrueStay inspection booking, fixed platform fee and QR confirmation

## Confirmed commercial rule

- The agent/landlord sets the inspection fee for the property.
- The tenant pays that fee **plus a fixed TrueStay fee of ₦1,000**.
- The TrueStay fee is not a percentage and does not change when the agent changes their fee.
- Currency is NGN; amounts are stored as integer kobo. `100000` means ₦1,000.
- Example: agent fee ₦5,000 (500,000 kobo) + TrueStay ₦1,000 (100,000 kobo) = tenant total ₦6,000 (600,000 kobo).

## Workflow represented by this patch

1. Tenant requests an inspection for a published property. The agent fee is snapshotted and total due is agent fee + ₦1,000.
2. Assigned agent/landlord accepts or rejects. Acceptance does not mean payment has succeeded.
3. Tenant pays the full amount. A trusted server verifies the payment provider transaction.
4. Only after verified payment does the trusted server mark the payment `paid_held` and issue a one-time QR token (store only its SHA-256 hash).
5. Tenant presents the QR at the agreed meeting. Assigned agent scans it using the authenticated `inspection-qr` Edge Function.
6. Agent and tenant independently call `confirm_inspection_attendance`.
7. Once both confirmations exist, the booking becomes `ready_for_release`. This is **not** a provider payout; an escrow/conditional-settlement provider must execute and confirm release.
8. A participant can report a dispute while the payment remains held. Disputed funds must not be released automatically.

## Exact property location

`can_view_property_private(property_id, user_id)` now grants access to managers as before, plus a tenant whose accepted inspection booking is paid and whose QR access window has not expired. Ordinary public visitors still do not receive exact coordinates.

## Files

- `supabase/migrations/20261223000200_inspection_booking_qr_workflow.sql`: booking workflow columns, fixed-fee snapshot, per-property inspection fee settings, event audit table, RLS, location access, and trusted RPCs.
- `supabase/functions/inspection-qr/index.ts`: authenticated, single-use QR scan endpoint.
- `packages/core/src/inspection-workflow.ts`: shared fee and workflow rules for web/mobile.

## Important integration requirements (not falsely marked complete)

This repository did not have a payment provider integration, payment transaction table, escrow account, payout workflow, or payment webhook. Therefore this patch deliberately does **not** pretend that funds are held or released. Before production payment activation:

1. Select a provider that contractually and technically supports holding funds and conditional beneficiary settlement in Nigeria.
2. Implement provider-specific payment initialization for `total_due_minor` and a signed webhook. Never trust a browser success redirect.
3. In the verified webhook only, generate a cryptographically random QR token, hash it with SHA-256, and call `mark_inspection_payment_held` using service-role credentials. Return the raw token only to the tenant once.
4. Ensure provider settlement recipient is the assigned agent/landlord and reconcile the platform fee of exactly 100,000 kobo separately. Do not release if either confirmation is missing or a dispute exists.
5. After provider confirms payout, update `release_state='released'` and append a `released` event through a server-only settlement function.
6. Implement refund/no-show/cancellation rules and provider-side refund handling before enabling payments.

## Remaining application wiring

The existing booking screens are not replaced in this patch because the repository's current booking UI is agent-CRM-oriented and does not yet provide a tenant booking flow. Wire both `apps/web` and `apps/mobile` to the same shared contract:

- Add a tenant booking form on property detail pages.
- Add agent/landlord accept/reject and schedule controls.
- Display a line-item fee breakdown: agent fee, TrueStay platform fee ₦1,000, total.
- Show the tenant QR after server-confirmed payment only.
- Add native/web QR scanner UI that invokes `inspection-qr`.
- Add independent “Inspection took place” confirmations for both participants.
- Show exact map coordinates only when the tenant's paid booking is eligible under RLS.
- Show pending release/dispute status; do not display “paid to agent” until provider confirms settlement.

## Apply safely

This is a source patch only. It has not been applied to the live Supabase project and no production data was changed. Review the migration against the target branch, then apply it through the project's migration workflow. Test RLS with tenant, assigned agent, unrelated authenticated user, anonymous user, and admin accounts before enabling the UI.
