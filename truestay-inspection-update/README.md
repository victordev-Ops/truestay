> Legacy reference patch. The current implementation target is documented in [`../docs/ESCROWPAY-INSPECTION-INTEGRATION.md`](../../docs/ESCROWPAY-INSPECTION-INTEGRATION.md). The older files in this folder describe the earlier Flutterwave-gated/no-provider state and are not the current payment implementation.

# TrueStay inspection and property-location update

This package contains a database/edge-function foundation for the inspection booking workflow plus a detailed end-to-end specification for property GPS pinning, privacy, inspections, QR verification, payment and release.

## Included

- `supabase/migrations/20261223000200_inspection_booking_qr_workflow.sql` — inspection workflow schema/RPC foundation.
- `supabase/functions/inspection-qr/index.ts` — authenticated QR scan verification endpoint foundation.
- `packages/core/src/inspection-workflow.ts` — shared fee and release-gating helpers.
- `docs/INSPECTION_BOOKING_IMPLEMENTATION.md` — inspection implementation notes and remaining integration work.
- `docs/PROPERTY_LOCATION_AND_INSPECTION_SYSTEM.md` — complete target workflow, including Google Maps GPS pinning during listing creation, private coordinate storage, access rules, inspection booking, payment, QR and two-party attendance confirmation.

## Important status

This is an implementation foundation and technical specification, **not a completed end-to-end integration**. The Google Maps picker is specified here but has not been wired into the actual web/mobile listing forms in this package. The payment provider, signed payment webhook, actual conditional settlement/payout, QR issuance UI, and complete web/mobile screens are not integrated. Do not apply this migration to production or accept live inspection payments based only on this package.

The Google Maps implementation should use the current Maps JavaScript API, Places API (New), and Advanced Markers. Configure restricted browser API keys and a production map ID; see the system document for exact setup requirements.
