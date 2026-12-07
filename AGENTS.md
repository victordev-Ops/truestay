# TrueStay — AI and Contributor Instructions

## Mandatory first step
Before making any code, schema, dependency, infrastructure, or product change, read `ARCHITECTURE.md` in full. It is the authoritative source of truth for TrueStay.

## Repository rules
- Inspect the existing repository and current git status before editing.
- Preserve the established pnpm/Turborepo monorepo.
- Keep `apps/web` on Next.js App Router.
- Keep `apps/mobile` on React + Vite + Capacitor.
- Keep shared contracts and business logic in `packages/`.
- Keep Supabase as the selected managed backend.
- Do not introduce microservices, a VPS, Kubernetes, Redis, or another backend without documented justification and owner approval.
- Do not duplicate business logic across web and mobile.
- Do not make unrelated changes or remove working functionality without explaining why.

## Product and business rules
- Do not invent or silently change product behavior, monetization, fees, roles, or workflows.
- Current commercial rules are ₦1,000 one-time property unlock, 10% TrueStay inspection fee, 1% TrueStay eligible rent transaction fee, and ₦1,500 one-time agent verification fee. Payment processing charges are additional.
- The exact inspection-fee calculation/settlement policy remains unresolved; ask before implementing it.
- Agents must be able to submit a listing when the landlord has no TrueStay account. Model listing creator, owner/ownership party, and authorized representative separately.
- Identity verification and property authorization are separate.
- Do not claim escrow unless the selected provider's actual hold and conditional-release capabilities have been verified.
- Do not claim a feature is complete when only its UI exists.

## Security
- Backend authorization and Supabase RLS are mandatory; frontend role checks are not security.
- Never expose service-role keys, payment secrets, signing secrets, or other private credentials in browser/mobile code or source control.
- Validate all untrusted input.
- Verify payment webhooks, use idempotency, and reconcile transactions.
- Never trust client-reported payment success.
- QR validation must be server-side, with expiry and replay protection.
- Keep identity documents in private storage with controlled access.
- Do not create or alter production database structures without approved migrations and explicit authorization.

## Engineering standards
- TypeScript for application code.
- Reuse shared types, validation, and pure business logic.
- Avoid unnecessary dependencies and infrastructure.
- Use integer/precisely represented money values; never floating-point arithmetic for financial calculations.
- Add appropriate tests for business logic, permissions, payments, and critical workflows.
- Run relevant type checks, tests, and builds after changes.
- Report only tests and actions that were actually executed.

## Required implementation report
For substantial tasks, state:
1. What changed.
2. Files created/modified.
3. Dependencies added.
4. Database/security implications.
5. Tests and build commands actually run, with results.
6. Known limitations and remaining work.

## Approval boundaries
Ask the project owner before changing the architecture, technology stack, monetization, unresolved business rules, external providers, production configuration, or deployment setup.

The owner has authorized the initial GitHub code push. This does not authorize Vercel deployment, Supabase project connection, or production infrastructure changes.
