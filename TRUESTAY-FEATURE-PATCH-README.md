# TrueStay feature patch

This is a source patch for the TrueStay repository snapshot supplied for this task.
It replaces the matching files in your existing repository; it is not a full repository
and does not include `.env` files, credentials, `node_modules`, or Git history.

## Included changes

1. **Property location module**
   - Adds a standalone `PropertyLocationPicker` component with a typed prop interface.
   - Google Places autocomplete is restricted to Nigeria (`country: ng`).
   - Supports manual address entry, map pin placement/dragging, and browser geolocation.
   - Saves latitude and longitude into the existing private `property_private_details`
     row. These coordinates are not added to public property data.
   - No database migration is needed because the existing table already has nullable
     `latitude` and `longitude` columns.

2. **Header role switcher**
   - Adds a compact three-dot menu for Tenant, Agent, and Landlord.
   - Reuses TrueStay's existing `activateSelfServiceRole` flow and role destinations.
   - Keeps the existing full role-management page available.

3. **Per-photo upload progress**
   - Replaces the uploading text chip with a circular percentage ring on each photo.
   - Uses XMLHttpRequest upload progress events for actual byte progress, then displays 100%
     only after the Storage request succeeds.

## Google Maps setup

The interactive map requires a Google Maps browser API key. In your local web environment
file (`apps/web/.env.local`), add:

    NEXT_PUBLIC_GOOGLE_MAPS_API_KEY=YOUR_RESTRICTED_BROWSER_KEY

Add the same variable in Vercel Project Settings -> Environment Variables, for the
environments you deploy. Enable **Maps JavaScript API** and **Places API** in Google Cloud.
Restrict the key by HTTP referrer to your TrueStay domains and local development origin.
Do not use a service-account key or any private server key in this browser variable.

If the key is not configured, manual address entry remains available; the map and Places
autocomplete show an explanatory message.

## Apply in Termux

Assuming the downloaded ZIP is in Android's Download folder:

    cd ~/projects/truestay
    unzip -o /sdcard/Download/truestay-feature-patch.zip -d .

If Termux cannot read `/sdcard/Download`, run `termux-setup-storage` once and allow access.
If your downloaded filename differs, change only the ZIP path in the command.

## After applying

Run:

    cd ~/projects/truestay
    pnpm --filter @truestay/web typecheck
    pnpm --filter @truestay/web build

The patch adds no package dependencies and no database migration. Review the changed files
before committing or pushing. The patch was syntax-transpiled, but a full Next.js build and
live Google Maps/Supabase upload test were not run in this environment.
