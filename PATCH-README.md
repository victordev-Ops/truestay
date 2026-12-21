# TrueStay refactor patch

This archive contains complete replacement files and new files for the TrueStay repository.
All paths are relative to the repository root (`truestay-main/` is not included as a folder).

## Apply

1. Sync your local checkout with the latest `main` branch.
2. Extract this ZIP into the repository root.
3. Allow the extracted files to overwrite files with matching paths.
4. Review the result with `git status` and inspect the diff before committing or pushing.

No changes have been pushed to GitHub. No Supabase project, database, migration, or storage configuration was modified.

## Included work

- Isolated GPS access behind the `@truestay/native` `LocationProvider` interface. A browser provider is included; no GPS usage was present elsewhere in the source tree, so no current screen was wired to request location.
- Removed quick role switching from the web header and dashboard. Role management remains available from the hamburger navigation menu. Replaced active-role text with a brand-red badge in web and mobile surfaces.
- Added a dashboard property feed for saved properties and matches from recent searches. It reuses the existing device-local saved-property key and stores recent searches locally under `truestay.property.recent-searches`.
- Removed the city-only shortcut row and the dashboard's redundant capability/planned-feature explanation block.
- Changed listing media selection into a separate review step with **Publish now** and **Save as draft** actions.
- Draft saving uses the existing `draft` property status and current access policies; no migration or schema change is included. Drafts may be saved without photos; publishing still requires at least one photo.
- Improved mobile-browser image previews with MIME normalization for common Android file-provider responses and a FileReader fallback when blob URLs cannot be created or rendered.
- Added tests for image MIME normalization, the listing review step, draft saving, recent searches, and saved-property handling.

## Verification and limitations

- 52 Node tests passed across `packages/data-access/test`, `apps/web/test`, and `apps/mobile/test` using Node 22's built-in TypeScript stripping. The data-access tests use mock Supabase clients; temporary local module stubs were used only in the test workspace and are not included in this ZIP.
- The standalone `packages/native` TypeScript check passed.
- A full Next.js build and full monorepo typecheck were not run because this workspace did not have `pnpm` or the project dependencies installed, and package registry access was unavailable.
- The mobile image-preview change still needs a real-device check in the target phone browser. The fallback and validation paths are covered by code inspection and unit tests, not a physical-device run.
- Saved properties and recent searches are device-local, not account-synced across devices.
- No new runtime dependency was added.
