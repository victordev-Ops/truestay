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

Run available workspace checks:

```bash
pnpm typecheck
pnpm lint
pnpm test
```

A workspace command may report that a task is not configured for a package that has not implemented that script yet. Do not treat an unconfigured task as a passing test.

## Development status

The initial web and mobile production builds have been verified in the local development environment. The Supabase backend, payment integrations, verification providers, and production deployment are not yet implemented.

## Important

- Do not commit secrets or `.env` files.
- Do not expose Supabase service-role keys or payment-provider secrets in client applications.
- Do not deploy or modify production resources without explicit authorization.
- Follow `ARCHITECTURE.md` for business rules, security, module boundaries, and unresolved decisions.
