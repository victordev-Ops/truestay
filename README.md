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
