# TrueStay Property Location, Listing, Inspection, QR Verification and Payment Workflow

## 1. Purpose and non-negotiable rules

This document defines the complete target workflow for property listing location capture and paid inspections across TrueStay Web and Mobile.

1. An agent/landlord must pin the actual property position on a Google Map before submitting a listing.
2. The pin is draggable and the agent can also search an address/place and refine the pin manually.
3. TrueStay stores exact latitude/longitude as private property data. Public listing responses must never contain exact coordinates, a precise map URL, or an address that reveals the exact building.
4. Public visitors see only the approved neighbourhood/area and an approximate map position (or no map pin, depending on product policy).
5. Exact coordinates are disclosed only to the tenant who owns an accepted inspection booking after the payment provider has confirmed the tenant's payment is held/secured.
6. An inspection is not considered complete merely because an agent scans a QR code. The tenant and agent/landlord must each confirm attendance.
7. Funds must not be released merely because both parties clicked a button. A real payment provider must support the required delayed settlement/conditional payout in the operating country. Until that provider integration exists, the application must show payment/release as unavailable or simulated—not held in escrow.
8. The platform fee is a fixed ₦1,000 per paid inspection. The agent/landlord sets the inspection fee. Tenant total = agent inspection fee + ₦1,000 platform fee. Store money as integer kobo.

## 2. Listing creation: Google Maps GPS pin

### Agent/landlord experience

Add a required **Property location** step to both listing forms (`apps/web` and `apps/mobile`). It must contain:

- Country, state, city/LGA, neighbourhood/area and optional street/estate text fields.
- A Google Places search input for finding an address, estate, landmark or nearby place.
- An interactive Google Map centred on the selected city/area.
- A draggable pin labelled **Exact property location**.
- A **Use my current location** action (browser/device location permission is requested only after the user taps it).
- A **Confirm pin location** action.
- A coordinate readout for the listing owner (latitude and longitude), plus a clear privacy notice that exact coordinates are not public.
- A manual correction option: search, tap map, or drag pin. The pin position—not the search result's text address—is the authoritative exact coordinate.

### Required behaviour

1. The user selects/enters country, state, city and neighbourhood.
2. The map opens around the selected area. Do not default all Nigerian listings to one city; use the user's selected locality or a neutral Nigeria overview until a location is chosen.
3. Search selection moves the map and pin to the selected place. It does not silently submit the listing.
4. Tapping the map or dragging the pin updates `latitude` and `longitude` immediately in local form state.
5. The UI displays the latest coordinates and reverse-geocoded human-readable address when available. Reverse-geocoding failure must not erase valid coordinates.
6. The agent confirms the pin and continues. Prevent submission if either coordinate is missing, out of range, or not confirmed.
7. Save the exact coordinates through an authenticated server action/RPC into the private property location record. Never write exact coordinates to a public view, search index, analytics event, public API response, or client-side listing card payload.
8. Editing an existing listing loads the saved private pin only for an authorized manager. A user without permission must not receive the exact values in the page's initial HTML, API response, or network payload.

### Coordinate validation

- Latitude must be numeric and between -90 and 90.
- Longitude must be numeric and between -180 and 180.
- Reject `(0, 0)` as a likely unset/default coordinate.
- Require an explicit user confirmation after the last pin movement.
- Keep coordinates as decimal numbers (PostgreSQL `double precision` or `numeric`); do not round the private values before storage.
- Store a `location_verified_at` timestamp and `location_set_by` user id for auditability.
- Do not infer the precise pin from a typed address alone. The user must visually confirm it on the map.

## 3. Google Maps Platform implementation

Use the current Maps JavaScript API with the Places library (new Places APIs) and Advanced Markers. Do not start new work with deprecated `google.maps.Marker`, legacy `PlacesService`, or legacy `Autocomplete` APIs.

Required Google Cloud configuration:

- Enable Maps JavaScript API.
- Enable Places API (New) for autocomplete/place selection if using it.
- Create a JavaScript map ID for production Advanced Markers.
- Configure billing and usage quotas/alerts in the Google Cloud project.
- Create a browser API key restricted by HTTP referrer to the TrueStay production and approved preview domains, and restrict its API access to only the APIs required by the app.
- The browser key is not a server secret. Do not put service-account credentials or unrestricted keys in `VITE_*`, `NEXT_PUBLIC_*`, source control, or mobile bundles.

Environment variable convention (adapt to the existing env loader):

- Web: `NEXT_PUBLIC_GOOGLE_MAPS_API_KEY` and `NEXT_PUBLIC_GOOGLE_MAP_ID`.
- Vite mobile: `VITE_GOOGLE_MAPS_API_KEY` and `VITE_GOOGLE_MAP_ID`.
- Keep the same key only if its referrer restrictions safely cover both web and the mobile WebView origin. Otherwise create separate restricted keys.

Implementation details:

- Load the Maps JavaScript API once, asynchronously, and reuse the loader. Avoid injecting multiple scripts on route changes.
- Import `maps`, `marker`, and `places` libraries as needed with `google.maps.importLibrary`.
- Use `google.maps.marker.AdvancedMarkerElement` for the draggable pin and provide the required production map ID.
- Use the new `PlaceAutocompleteElement` or the current Places Autocomplete Data API. Follow Google's current attribution and session-token requirements.
- On map click or marker drag end, update the controlled form state with the exact `lat` and `lng`.
- Use the Geocoding API only where reverse-geocoding is needed and enabled. Treat returned formatted addresses as display hints, not proof of exact property identity.
- Handle denied location permission, unavailable GPS, no search results, quota/billing errors, slow network, and map-load failures. The user must still be able to set a pin manually when map tiles load.
- Never use an approximate public map pin as the private source of truth.

Official references:
- Maps JavaScript API overview: https://developers.google.com/maps/documentation/javascript/overview
- Advanced Markers: https://developers.google.com/maps/documentation/javascript/advanced-markers
- Add a marker: https://developers.google.com/maps/documentation/javascript/advanced-markers/add-marker
- New Place Autocomplete: https://developers.google.com/maps/documentation/javascript/place-autocomplete-new

## 4. Data model and privacy boundary

The current project already has a private property-details concept and a `can_view_property_private` authorization function. Reuse that established boundary rather than adding exact coordinates to a public `properties` row or public listing view.

Target private location fields (use existing equivalent columns if present; do not create duplicates):

- `property_id` (primary/foreign key)
- `latitude` (required exact decimal)
- `longitude` (required exact decimal)
- `formatted_address` (private exact address, nullable)
- `country`, `state`, `city`, `neighbourhood` (public-safe administrative area fields; validate what is safe to display)
- `google_place_id` (optional; not a substitute for coordinates)
- `location_set_by`, `location_verified_at`, `updated_at`

Public listing projection should contain only safe locality fields such as city, neighbourhood and a deliberately generalized map centre. If an approximate map is shown, calculate/store a separate approximate coordinate with a documented privacy offset or use a neighbourhood centroid. Never derive the public map position in the browser from the private exact coordinate.

Authorization requirements:

- Listing owner/authorized agent/landlord can read and update private location data for properties they manage.
- Tenant can read exact location only when there is a matching inspection booking for that tenant, the booking is in an accepted state, and payment state is verified as held/secured by a trusted server-side payment webhook.
- Public/anonymous users cannot read exact coordinates.
- Admin/support access must be explicitly role-controlled and audited.
- The policy must be enforced in Postgres RLS and server-side functions, not only by hiding a map marker in React.
- Avoid broad `select *` queries against private tables. Use explicit columns and server-side authorization.
- Test that anonymous users, another tenant, a logged-out visitor and an unrelated agent cannot obtain exact coordinates by querying Supabase directly.

The existing `can_view_property_private(property_id, user_id)` function can be extended to check the booking/payment rule, but its definition and every caller must be reviewed together. Do not weaken existing manager checks.

## 5. Listing publication lifecycle

1. Draft created by authorized agent/landlord.
2. Required listing fields completed.
3. Exact map pin placed and confirmed.
4. Private location saved.
5. Listing submitted for moderation/verification if required by current product rules.
6. Listing published only when all required details and pin validation pass.
7. Public listing/search results return safe locality only.
8. Owner can update the pin; record who changed it and when. If the pin changes after a booking is accepted, preserve an audit event and notify affected parties where appropriate.

## 6. Inspection fee settings

The property manager sets an inspection fee for each property (or explicitly chooses a zero-fee inspection if the business rules allow it). Show the fee in Naira before a tenant requests an inspection.

- `agent_fee_minor`: snapshot of the fee at booking creation/acceptance.
- `platform_fee_minor`: exactly `100000` kobo (₦1,000).
- `total_due_minor`: `agent_fee_minor + platform_fee_minor`.
- Snapshot the fee on the booking so later property fee edits do not change an existing booking.
- Validate fee values server-side; never trust a total calculated by the browser.
- Display a transparent breakdown: agent/landlord inspection fee, TrueStay platform fee, total.

## 7. Tenant inspection booking lifecycle

Recommended states (keep a single authoritative state machine; do not let clients write arbitrary state strings):

`requested → accepted | rejected | cancelled`

`accepted → awaiting_payment → paid_held → inspection_in_progress → awaiting_confirmations → completed → ready_for_release → released`

Exceptional states: `payment_failed`, `payment_expired`, `cancelled`, `disputed`, `refund_pending`, `refunded`, `no_show_review`.

Detailed sequence:

1. Tenant selects preferred inspection date/time and submits a request.
2. Agent/landlord receives notification and can accept, reject or propose a different time.
3. Tenant accepts a proposed time if applicable.
4. Server snapshots agent fee, applies ₦1,000 platform fee, calculates total and creates a payment attempt.
5. Tenant pays through the selected payment provider.
6. Only a verified, signed provider webhook may set `payment_state = paid_held`. A browser redirect or client callback is never sufficient.
7. After verified payment, the booking becomes eligible to reveal the exact location to that tenant. The app fetches the private coordinates from an authorized server-side endpoint/RPC; do not include them in public listing cache data.
8. Before the appointment, generate a cryptographically random, one-time QR token. Store only a hash of the token, bind it to the booking and assigned agent, and give the raw token only to the tenant's booking screen (or an approved secure channel). Expire it at a defined time and allow controlled regeneration.
9. At the meeting, the assigned agent scans the tenant's QR code while authenticated. Server validates booking, agent identity, payment state, expiry and one-time-use status. A successful scan records an audit event; it does not itself prove attendance or release funds.
10. Tenant and agent/landlord independently confirm the inspection took place. Record separate user IDs/timestamps and prevent one account from confirming for both sides.
11. When both confirmations exist, mark the booking `ready_for_release` only. The payment provider's payout/settlement operation must then be invoked by a trusted backend after all release checks pass.
12. If either party disputes, reports no-show, or does not confirm by the defined deadline, freeze release and route to review. Do not automatically release disputed funds.
13. Record every state transition, webhook, QR scan, confirmation, dispute, refund and payout in an append-only audit/event table.

## 8. Payment hold and release: important provider limitation

A database flag named `paid_held` does not hold money. TrueStay must select a payment provider and product that legally and technically supports the intended collection, delayed settlement and conditional payout in Nigeria. Confirm provider terms, KYC requirements, marketplace/beneficiary onboarding, settlement timing, refund handling and dispute rules before enabling this feature.

Until integration is complete:

- Do not label the transaction “escrow” or claim TrueStay is holding funds.
- Do not accept live inspection payments into an ordinary merchant balance while promising conditional release.
- Keep payment and payout actions disabled or clearly marked as test mode.
- Add signed webhook verification, idempotency keys, duplicate-event protection, reconciliation and provider reference storage before launch.

The release amount and platform fee accounting must be defined with the provider. Do not assume that charging ₦1,000 as a platform fee automatically routes the remainder to the agent.

## 9. QR and attendance security

- Generate tokens using a cryptographically secure random generator on the server.
- Store only a strong hash; never store the raw QR token.
- Bind token to booking ID, assigned agent ID, expiry and one-time-use flag.
- Require authenticated agent identity and server-side authorization at scan time.
- Rate-limit invalid scans; log scan attempts without logging raw tokens.
- Do not put personal data, property coordinates or payment details inside the QR payload.
- QR scan confirms the agent reached the verification step, not that the tenant attended. Require both independent confirmations.
- Provide a controlled fallback for camera permission failure (manual secure booking code plus server validation), not a bypass.

## 10. Required screens and parity

### Agent/landlord
- Create/edit listing: address fields + Google Map pin picker.
- Listing detail: private exact map for authorized manager.
- Inspection fee settings.
- Inspection requests: accept/reject/propose time.
- Upcoming paid inspections: tenant-safe details and QR scan action.
- Attendance confirmation and dispute response.
- Inspection earnings/payout status only when provider integration supports it.

### Tenant
- Public property detail: locality/approximate location only.
- Request inspection: date/time selection and fee breakdown.
- Booking status timeline and payment state.
- After verified payment: exact map location and directions entry point.
- QR booking pass (if tenant carries QR for agent to scan).
- Confirm inspection, report no-show or open dispute.
- Payment/refund/payout status with clear wording.

### Admin/support
- Audit timeline, payment provider references, webhook status, disputes and manual review actions.
- Exact coordinates access restricted to authorized support roles and audited.
- No manual “release funds” action unless the provider operation and dual-control policy are implemented.

Web and mobile must expose the same capabilities, labels, state transitions and permission rules. The map picker must be usable on narrow mobile screens, support touch dragging, and have an accessible non-drag alternative (search + tap map + coordinate confirmation).

## 11. Notifications

Send in-app and email/push notifications for: request received, accepted/rejected/proposed time, payment required, payment verified, exact location unlocked, upcoming inspection reminder, QR scan recorded, both confirmations received, dispute/no-show opened, refund decision and payout status. Notifications must not include exact coordinates unless delivered to the authorized tenant after payment verification through an authenticated channel.

## 12. Required tests and launch gates

### Map and listing
- Search a known address and select it.
- Drag pin and verify coordinates change.
- Tap map to reposition pin.
- Deny GPS permission and verify manual pin still works.
- Simulate map/API failure and ensure no false success.
- Reject missing, invalid and `(0,0)` coordinates.
- Confirm saved coordinates reload correctly for listing owner.
- Confirm public listing APIs never return exact coordinates or exact address.

### Privacy and authorization
- Anonymous user cannot read private coordinates.
- Unrelated tenant cannot read them.
- Tenant with requested but unaccepted booking cannot read them.
- Accepted but unpaid tenant cannot read them.
- Tenant with verified paid-held booking can read them only for that property/booking.
- Cancelled, refunded or revoked booking follows the configured access-revocation policy.
- Agent can read coordinates only for properties they manage.

### Booking and money
- Fee snapshot and fixed ₦1,000 platform fee calculate correctly.
- Client cannot alter fee, total or payment state.
- Duplicate webhook is idempotent.
- Invalid webhook signature is rejected.
- Payment success redirect without verified webhook does not unlock location.
- QR expires and cannot be reused.
- Wrong agent cannot scan.
- One party cannot submit both attendance confirmations.
- One confirmation alone cannot release funds.
- Dispute/no-show blocks release.
- Provider payout failure leaves booking unreleased and retryable with idempotency.

### Release gates

Do not mark this workflow production-ready until: map picker is integrated into both apps; private coordinate RLS tests pass; all booking UI states are wired; payment provider is selected and verified for conditional settlement in Nigeria; signed webhook and reconciliation are deployed; QR issuance and scan flows are complete; dispute/refund and payout operations are tested; and the full flow passes on real Android/iOS devices and desktop browsers.

## 13. Implementation order

1. Audit current schema and existing private-location columns; reuse rather than duplicate.
2. Add/verify location metadata and server-side save/read functions.
3. Build shared location types/validation and Google Maps picker for web and mobile.
4. Integrate picker into both listing creation/edit flows and ensure public DTOs exclude exact location.
5. Add automated RLS/API privacy tests.
6. Wire inspection fee settings and tenant booking UI/state machine.
7. Select and integrate a provider that supports the actual delayed settlement model; add signed webhooks and reconciliation.
8. Add QR issuance, agent scan, two-party confirmations, disputes and payout operations.
9. Add notifications, audit views and end-to-end tests.
10. Roll out behind feature flags; enable live payment only after provider and legal/compliance review.

## 14. Definition of done

An agent can create a listing, search for the property, place and confirm a precise Google Maps pin, and save it privately. Public users see only a safe area-level location. A tenant can request an inspection, receive an accepted time, pay the disclosed agent fee plus the fixed ₦1,000 platform fee, and see exact coordinates only after a verified payment event. The agent can scan a booking-bound QR code at the meeting; both parties separately confirm attendance; disputes stop release; and a verified payment provider performs the actual conditional payout. The same workflow and security rules work on web and mobile.
