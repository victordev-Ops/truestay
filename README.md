# TrueStay

TrueStay is a Nigeria-focused property marketplace and property-management platform, designed to connect tenants, buyers, landlords, agents, and property service providers.

## Project architecture

Read [`ARCHITECTURE.md`](./ARCHITECTURE.md) before making product or engineering changes. It is the authoritative system design and engineering constitution.

All AI coding assistants and contributors must also follow [`AGENTS.md`](./AGENTS.md).

## Technology stack

- Web: Next.js App Router, React, TypeScript
- Mobile: React, Vite, TypeScript, Capacitor
- Monorepo: pnpm workspaces and Turborepo
- Backend: Supabase (PostgreSQL, Auth, Storage, Realtime, Edge Functions as appropriate)
- Web hosting target: Vercel
- Mobile cloud builds: GitHub Actions

## Repository layout

```text
apps/
  web/       Next.js web application
  mobile/    Vite + Capacitor mobile application
packages/
  ui/
  design-system/
  types/
  validation/
  core/
  features/
  data-access/
  native/
supabase/
  migrations/
  functions/
  tests/
```

## Local development

Use Node.js and pnpm versions compatible with the root `package.json`.

Install dependencies:

```bash
pnpm install
```

Run the web application:

```bash
pnpm --filter @truestay/web dev
```

Run the mobile web client:

```bash
pnpm --filter @truestay/mobile dev
```

Build both applications:

```bash
pnpm --filter @truestay/web build
pnpm --filter @truestay/mobile build
```

### Google sign-in setup

The web and mobile auth screens include **Continue with Google** through Supabase Auth OAuth. The button needs backend/provider configuration before it can complete a sign-in:

1. Create an OAuth client in Google Cloud Console.
2. Add `https://<project-ref>.supabase.co/auth/v1/callback` as an authorized redirect URI.
3. Enable the Google provider in Supabase (Authentication → Providers) with the client ID and client secret.
4. Keep `http://localhost:3000/auth/callback`, `http://localhost:5173/auth/callback`, and `truestay://auth/callback` in the Supabase redirect allow list (the local values are already in `supabase/config.toml`). Add each deployed web origin’s `/auth/callback` before production use.

Never commit Google client secrets or other provider credentials. Production provider configuration requires project-owner authorization.

### Supabase Auth dashboard configuration required

The web and mobile clients call Supabase Auth directly and do not hardcode production URLs: web callbacks are built from the current browser origin (`/auth/callback`), and native mobile callbacks use the `truestay://auth/callback` deep link (including `?next=/reset-password` for password recovery). The hosted Supabase project must be configured by the project owner as follows:

1. **Authentication → URL Configuration**: set the production Site URL and add explicit Redirect URLs for every deployed web origin (`https://<web-origin>/auth/callback`), local development (`http://localhost:3000/auth/callback`, `http://localhost:5173/auth/callback`), and the mobile scheme (`truestay://auth/callback`). Avoid broad wildcards in production.
2. **Authentication → Providers → Email**: enable email confirmation for sign-up so clickable email links establish the callback session before onboarding. Keep email-change confirmation enabled so a new sign-in email becomes active only after the user confirms it; the account screen never writes the auth email through `public.profiles`.
3. **Email templates**: keep the confirmation, recovery, and email-change templates using the Supabase confirmation URL so the configured `redirectTo` callback is preserved.
4. **Password security**: enable leaked-password protection (HaveIBeenPwned check) and the desired minimum password length (the clients enforce at least 8 characters as a baseline). If **Secure password change** / reauthentication is enabled, users may be asked to sign in again before changing a password; the UI surfaces that guidance instead of bypassing it.
5. **Session settings**: keep refresh-token rotation enabled and use a reasonable JWT expiry. Native mobile relies on persisted PKCE session storage and processes `truestay://auth/callback` deep links.

The migration `supabase/migrations/20261216000100_auth_profile_recovery_and_hardening.sql` adds a restricted `ensure_own_profile` RPC and hardens onboarding/trigger function grants. It is committed as a migration only; apply it to the hosted project through the approved migration process before relying on profile recovery. Dashboard settings cannot be created by repository migrations and must be verified in the Supabase dashboard.

Run available workspace checks:

```bash
pnpm typecheck
pnpm lint
pnpm test
```

A workspace command may report that a task is not configured for a package that has not implemented that script yet. Do not treat an unconfigured task as a passing test.

## Development status

The initial Supabase database slice is applied to the hosted project. The web and mobile clients now include a public-property feed integration that reads the RLS-protected public views when publishable-key environment variables are configured. Authentication screens, listing creation workflows, media delivery UI, payments, verification providers, and production deployment remain separate implementation tasks.

## Important

- Do not commit secrets or `.env` files.
- Do not expose Supabase service-role keys or payment-provider secrets in client applications.
- Do not deploy or modify production resources without explicit authorization.
- Follow `ARCHITECTURE.md` for business rules, security, module boundaries, and unresolved decisions.

## Inspection booking workflow

See [`docs/ESCROWPAY-INSPECTION-INTEGRATION.md`](./docs/ESCROWPAY-INSPECTION-INTEGRATION.md) for the tenant booking, inspection-fee availability, fixed ₦1,000 TrueStay commission, EscrowPay funding/release, signed webhooks, QR/GPS verification, and production setup requirements. EscrowPay payments remain disabled until provider credentials, party mappings, webhook registration, sandbox UAT, and payout readiness are configured.
