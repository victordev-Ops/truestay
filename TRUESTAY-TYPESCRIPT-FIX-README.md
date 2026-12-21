# TrueStay TypeScript fixes

This patch fixes the TypeScript errors reported by `pnpm --filter @truestay/web build`:
- imports the property location picker and explicitly types its callbacks;
- types the Google Maps loader promise and handles its nullable cache;
- reads the public Supabase URL and publishable key from the documented `NEXT_PUBLIC_` environment variables instead of protected Supabase client fields.

No database migration or new dependency is required. Ensure `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` are configured in `apps/web/.env.local` and in Vercel.
