# TRUESTAY
## Master System Architecture, Product Specification & Engineering Constitution

**Document type:** Authoritative engineering and product specification  
**Project:** TrueStay  
**Repository:** `victordev-Ops/truestay`  
**Architecture:** Modular monolithic application in a pnpm/Turborepo monorepo  
**Frontend:** Next.js + React/Vite + Capacitor  
**Backend:** Supabase  
**Primary market:** Nigeria, with an architecture that can support expansion across Africa  
**Status:** Active development

---

# 1. Purpose and authority

This document is the central source of truth for TrueStay product and engineering decisions. Every AI coding assistant, engineer, contractor, or contributor must read and follow it before making changes.

Its purpose is to prevent unapproved architectural changes, inconsistent business logic, duplicated implementations, security vulnerabilities, unnecessary infrastructure costs, conflicting database designs, and invented product requirements.

This document takes precedence over assumptions made by individual contributors. Contributors must inspect the repository before editing it, preserve working functionality, and ask the project owner before changing an established architectural decision. If a requirement is unclear, mark it unresolved; do not invent a permanent rule.

# 2. Product definition

TrueStay is a property marketplace and property-management platform focused initially on Nigeria, with the ability to expand to other African markets.

It connects:
- Tenants looking for rental properties.
- Buyers looking to purchase properties.
- Landlords.
- Real estate agents.
- Artisans and property service providers.
- Property managers and other authorized service providers.

TrueStay is more than a listing website. Its intended ecosystem includes property discovery, identity and property authorization verification, inspection booking, payments, communication, reviews, property management, bills, and related services.

Core objectives:
1. Make property discovery easier.
2. Reduce fake listings and fraudulent agents.
3. Allow legitimate agents to submit listings without requiring every landlord to register.
4. Distinguish identity verification from property authorization.
5. Make inspection booking and payment traceable.
6. Support rent transactions through a suitable escrow-capable provider.
7. Enable tenant, agent, and landlord communication.
8. Support reviews and reputation.
9. Provide property-management tools.
10. Support additional property-related services and monetization.

# 3. Non-negotiable technology decisions

Do not replace these technologies without the project owner's explicit approval.

| Layer | Selected technology |
|---|---|
| Web application | Next.js App Router |
| Web UI | React + TypeScript |
| Mobile application | React + Vite |
| Native mobile runtime | Capacitor |
| Shared language | TypeScript |
| Package manager | pnpm |
| Monorepo orchestration | Turborepo |
| Backend | Supabase |
| Database | PostgreSQL through Supabase |
| Authentication | Supabase Auth |
| File storage | Supabase Storage initially |
| Realtime | Supabase Realtime where appropriate |
| Server-side logic | Next.js server features and Supabase Edge Functions |
| Web hosting | Vercel |
| Source control | GitHub |
| Mobile cloud builds | GitHub Actions |

## Architecture pattern

Use a modular monolith:
- One coherent product and backend.
- Clearly separated business modules.
- Shared contracts and business logic.
- Explicit module boundaries.
- Independently testable modules.
- No unnecessary microservices.

Do not introduce microservices, Kubernetes, a dedicated VPS, Redis infrastructure, or additional backend platforms without a concrete technical justification, cost assessment, and project-owner approval. Keep development, deployment, maintenance, and infrastructure costs low.

# 4. Application architecture

TrueStay has two client applications sharing business logic and backend services.

## 4.1 Web — `apps/web`

Use Next.js App Router, React, TypeScript, SSR where useful, and static generation for suitable public content.

Responsibilities include public property pages, SEO, search and discovery, authentication, tenant/agent/landlord dashboards, listings, inspections, payment interfaces, messaging, property management, and administration.

Use server-side functionality for protected secrets and trusted authorization.

## 4.2 Mobile — `apps/mobile`

Use React, Vite, TypeScript, and Capacitor.

Responsibilities include property discovery, search, authentication, messaging, notifications, listings, inspections, payments, dashboards, and QR scanning where supported.

Build the mobile client with Vite and package it with Capacitor. Do not convert the entire Next.js application into a static export to make the mobile app. Do not duplicate business logic between web and mobile.

## 4.3 Shared packages

Both clients must consume shared packages. Property validation, roles, statuses, fee calculations, and reusable business rules must not be separately reimplemented in each client.

Shared frontend code is not an authorization boundary. The backend must enforce security-sensitive rules.

# 5. Monorepo structure and package responsibilities

Expected structure:

```text
truestay/
├── apps/
│   ├── web/
│   └── mobile/
├── packages/
│   ├── ui/
│   ├── design-system/
│   ├── types/
│   ├── validation/
│   ├── core/
│   ├── features/
│   ├── data-access/
│   └── native/
├── supabase/
│   ├── migrations/
│   ├── functions/
│   └── tests/
├── .github/
│   └── workflows/
├── AGENTS.md
├── ARCHITECTURE.md
├── README.md
├── package.json
├── pnpm-workspace.yaml
└── turbo.json
```

- `packages/types`: central TypeScript contracts for profiles, roles, properties, media, verification, inspections, payments, conversations, messages, reviews, bills, artisans, and notifications.
- `packages/validation`: shared input schemas; use Zod where appropriate. Validate untrusted input at trust boundaries.
- `packages/core`: framework-independent business logic such as fee calculations, eligibility, and state transitions. Keep it free of React/browser dependencies.
- `packages/features`: reusable feature workflows such as listings, discovery, inspections, messaging, reviews, bills, and artisan services.
- `packages/data-access`: centralized database and backend integration; avoid raw database calls scattered through UI components.
- `packages/ui`: reusable React UI components where technically appropriate.
- `packages/design-system`: centralized design tokens and visual standards.
- `packages/native`: Capacitor-specific integrations; do not put platform-specific code in shared business logic.

# 6. Design system and UX

NoBroker is the reference for general property-marketplace UX, not for copying its branding, proprietary assets, or implementation.

Prioritize clear property search, prominent location selection, readable cards, simple navigation, clean typography, clear pricing, useful property details, and consistent web/mobile experiences.

TrueStay must retain its own identity. Current blue palette and Roboto font are provisional, not verified final brand decisions. Centralize colors, typography, font sizes, spacing, radii, shadows, breakpoints, and component states. Do not create inconsistent module-specific design systems.

# 7. User roles and access control

Principal roles:
- Tenant.
- Agent.
- Landlord.
- Artisan.
- Administrator.

A person may need multiple roles/capabilities. Do not assume one person can only have one role.

Never trust a role or permission merely because the frontend reports it. Enforce authorization on the backend and with database RLS.

Tenant capabilities: search, view public information, unlock restricted details, contact eligible parties, book inspections, pay fees, make eligible rent payments, message, review eligible experiences, and use relevant services.

Agent capabilities: create/manage listings, manage assigned properties, set permitted inspection fees, respond to inquiries, manage inspections, message, complete identity verification, and submit authorization evidence.

Landlord capabilities: manage owned properties, authorize agents, manage tenants/properties, issue relevant announcements, and use property-management features.

Artisan capabilities: maintain a service profile, publish services, receive requests, communicate, and receive eligible payments.

Administrator capabilities: review users and evidence, moderate listings, manage disputes and reports, review payments, configure the platform, and inspect audit records. Administrative actions must be permission-controlled and audited.

# 8. Identity and property verification

Identity verification and property authorization are separate processes. Never treat them as equivalent.

Identity verification statuses may include `unverified`, `pending`, `verified`, and `rejected`. Verified identity does not prove property ownership.

Property authorization establishes whether a person has the right to advertise or manage a property. Evidence may include landlord authorization, ownership documentation, management agreements, or other approved evidence. Track identity status and authorization status independently.

## Agents listing for landlords who are not registered

Agents must be able to submit listings even when the actual landlord has no TrueStay account. Do not require every owner to register first.

The data model must distinguish:
- The TrueStay user who creates the listing.
- The actual property owner/ownership party.
- The person authorized to manage or advertise the property.

Do not make a landlord's TrueStay user ID mandatory when the landlord has no account. Represent an external owner/ownership party appropriately and retain authorization evidence. Keep listing onboarding simple while using review and moderation controls to reduce false claims.

## Listing restrictions

Prevent users from bypassing platform controls by placing personal phone numbers or external contact details in listing descriptions. Use validation, moderation, and reporting. Do not expose exact coordinates or sensitive location data publicly where doing so would enable inspection-fee bypass. Apply location disclosure rules consistently across clients, APIs, and database access.

# 9. Property marketplace

Support rentals and sales, residential and commercial properties, land, apartments, houses, duplexes, bungalows, and other approved categories.

Property information may include title, description, purpose, type, price, currency, address, state, city, bedrooms, bathrooms, toilets, amenities, media, availability, status, verification, and coordinates. Do not expose sensitive fields publicly.

Listing lifecycle may include:
- Draft.
- Pending review.
- Published.
- Rented.
- Sold.
- Rejected.
- Archived.

Only eligible listings appear in public discovery. Publication does not automatically mean a listing is verified.

Search/filtering should support location, purpose, type, price range, bedrooms, bathrooms, amenities, relevant verification state, and availability. Design efficient queries and indexes.

# 10. Discovery, location matching, and video

Discovery may consider user-selected or permitted location, property location, property type, budget, preferences, availability, listing quality, and verification information.

Do not collect or expose more location data than necessary. Recommendations must not silently override the user's explicit search criteria.

TrueStay intends to support a video-oriented property discovery feed with walkthroughs and relevant property content. The user has specified that these videos will not be listed publicly on YouTube. Do not assume YouTube is the hosting solution. Video hosting/delivery remains unresolved and must be evaluated for cost and technical suitability before selection. Use pagination, lazy loading, and efficient media delivery.

# 11. Monetization and business rules

Current commercial rules:

| Revenue source | Current rule |
|---|---:|
| Property detail/contact unlock | ₦1,000 one-time |
| Inspection | TrueStay takes 10% |
| Eligible rent transaction | TrueStay takes 1% |
| Agent verification | ₦1,500 one-time |

Payment-provider processing charges are additional and must be accounted for separately. These are business rules; contributors must not silently change them.

## Property unlock

The tenant pays ₦1,000 once to unlock restricted property details and contact access. Before implementation, define exactly which fields are public/restricted, whether unlock is permanent or time-limited, whether it is tied to the property and/or tenant, retry behavior, and how access is restored after confirmed payment. Do not introduce recurring charges without approval.

## Agent verification fee

The one-time ₦1,500 fee is intended to cover third-party verification costs. Payment does not guarantee successful verification. Verification depends on the provider/review outcome.

## Inspection fee

Authorized agents or property representatives may set inspection fees where permitted. Tenant pays through the platform. TrueStay's current revenue rule is 10%. Whether the fee is added on top or deducted from the agent's amount is unresolved and must be approved before implementation. Do not invent the calculation.

## Rent fee

TrueStay's current platform fee is 1% of eligible rent transactions. Track transaction amount, platform fee, provider charges, beneficiary, payment state, settlement state, refunds, disputes, and reconciliation.

# 12. Inspection booking and QR confirmation

Expected workflow:
1. Tenant selects a property and requests an inspection.
2. System calculates the inspection fee and applicable platform fee.
3. Tenant pays through the payment provider.
4. Backend verifies payment.
5. Booking is confirmed and a secure QR token is issued.
6. Authorized agent/landlord scans the QR.
7. Backend validates token, inspection, property, scanner permission, expiry, and state.
8. Inspection is recorded as attended/completed according to the approved workflow.
9. The appropriate financial outcome is processed.

QR codes must not contain payment credentials or confidential personal information. Use unpredictable tokens. Validate them server-side; enforce expiry and single-use behavior where required. Scanning is not proof of payment. Never rely on client-side validation.

Support auditable disputes: tenant no-show, agent no-show, conflicting attendance claims, expired QR, duplicate payment, or payment succeeding while booking confirmation fails. Evidence requirements, dispute timelines, and financial outcomes need project-owner approval. Never automatically release or refund funds solely because of a client action.

# 13. Rent payments and escrow

Rent payments are intended to use an external escrow-capable provider. Do not claim TrueStay provides escrow merely because it collects payments.

Before implementation, verify that the selected provider actually supports holding funds, conditional release, refunds, beneficiary settlement, transaction reporting, reconciliation, and applicable regulatory/operational requirements.

Paystack may be used for payment functions it actually supports, but ordinary collection must not be represented as escrow or delayed settlement. The final escrow provider is unresolved.

Potential transaction states include initiated, pending payment, paid, held by provider, awaiting release condition, released, refunded, disputed, and failed. Use only states that reflect the actual provider workflow. Never label funds “held” internally if they have already settled to an ordinary merchant account.

# 14. Messaging and communication

Support tenant-agent and tenant-landlord communication, property-related conversations, history, access control, unread indicators, notifications, and abuse reporting/moderation.

Messages must be associated with eligible users and, where appropriate, a property. Users must not read conversations they do not belong to. Use Supabase Realtime only where valuable; avoid excessive subscriptions and polling. Tenant group communication may be added with explicit membership and moderation rules.

# 15. Reviews and trust

Reviews should be tied to eligible platform interactions. Distinguish verified experiences from unverified opinions. Review subjects may include properties, agents, landlords, and artisans.

Implement eligibility, duplicate prevention, moderation, reporting, review status, and audit history. Do not allow a user to create a verified review without a qualifying interaction.

# 16. Property management and bills

The Bills module is intended for property management and may include rent obligations, utility bills, payment records, tenant charges, due dates, announcements, and property expenses.

Distinguish an invoice/bill/payment intention from an actual verified payment. Never mark a bill paid merely because a user clicks a button. Landlords and authorized managers may issue relevant tenant announcements. Tenant contributions for approved property expenses may be supported through a defined workflow.

# 17. Artisan marketplace

The Artisan Marketplace is a full product module connecting property users with service providers. Potential categories include plumbing, electrical work, painting, carpentry, cleaning, repairs, and installation.

Support artisan profiles, categories, descriptions, location, service requests, communication, reviews, and relevant payment records. Artisan verification/eligibility is distinct from ordinary identity verification.

# 18. Administration and moderation

Provide controlled administration for user/role management, identity and authorization review, listing moderation, reports, disputes, payment monitoring, review moderation, platform configuration, and audit logs.

Sensitive actions require server-side authorization. Hiding an admin button/page in the frontend is not security.

# 19. Notifications

Support in-app, push, relevant email, and SMS where commercially justified. Events may include messages, inspection confirmations/reminders, payment success/failure, refunds, verification/listing status, announcements, and disputes.

Generate notifications from trusted backend events. Use idempotent processing to avoid duplicates.

# 20. Backend and database architecture

Supabase is the selected managed backend:
- PostgreSQL.
- Supabase Auth.
- Supabase Storage.
- Supabase Realtime where appropriate.
- Supabase Edge Functions where appropriate.

Potential logical entities include profiles, user_roles, properties, property_owners/ownership_parties, property_media, property_verifications, property_authorizations, inspections, inspection_events, payments, payment_events, property_unlocks, conversations, conversation_members, messages, reviews, bills, bill_payments, artisan_profiles, artisan_services, service_requests, notifications, reports, disputes, and audit_logs.

These are logical concepts, not an instruction to create every table immediately. Design the final schema from confirmed workflows, relationships, constraints, and indexes.

Database principles:
- Use UUID identifiers where appropriate.
- Define foreign keys and suitable unique constraints.
- Enforce critical invariants with database constraints.
- Index common query patterns.
- Use consistent timestamps.
- Store money as integer minor units or another precisely defined representation.
- Never use floating-point arithmetic for financial calculations.
- Store currency explicitly.
- Preserve transaction references and relevant financial event history.
- Avoid unnecessary duplication.
- Use migrations; do not make undocumented production schema changes.

# 21. Security architecture

Security is mandatory.

- Authentication: Supabase Auth.
- Authorization: RLS and trusted server-side checks.
- Never expose service-role keys, payment secrets, private API credentials, verification secrets, or signing secrets in browser/mobile code or source control.
- Identity documents and sensitive files belong in private storage buckets with appropriate authorization and signed URLs.
- Verify payment webhook signatures.
- Validate transaction amounts and references.
- Check provider transaction status where necessary.
- Implement idempotency and duplicate protection.
- Record payment events and reconcile transactions.
- Never trust client-reported payment success.
- QR tokens must be unpredictable, expiring, and single-use where required.
- Audit verification approvals, authorization decisions, payment state changes, refunds, disputes, and administrative changes.
- Do not store unnecessary sensitive personal data.

# 22. Performance and cost

Prioritize efficient SQL, indexes, pagination, lazy loading, media optimization, safe caching, limited realtime subscriptions, appropriate file sizes, reusable components, and shared business logic.

Avoid N+1 queries, fetching entire tables, unnecessary polling/API calls, duplicate storage, excessive media downloads, unbounded realtime subscriptions, and unnecessary dependencies.

Any proposed infrastructure addition must have a documented technical reason, expected cost, and operational benefit.

# 23. Environments and deployment

Intended deployment:
- Web: Vercel.
- Backend: Supabase managed platform.
- Mobile builds: GitHub Actions.
- Source control: private GitHub repository.

Separate development, staging, and production environments are preferred. If budget requires fewer environments initially, document the isolation and risk trade-offs.

Never use production secrets in local development or commit secrets. Deployments, cloud resource creation, and production changes require explicit authorization. The project owner has explicitly authorized the initial GitHub code push; that authorization does not authorize Vercel deployment, Supabase project connection, or production setup.

# 24. Testing requirements

Important modules require:
- Type checking.
- Input validation tests.
- Unit tests.
- Integration tests.
- Database policy tests.
- Payment workflow tests.
- Authorization tests.
- Critical end-to-end tests.

Pay particular attention to unauthorized property access, unauthorized messaging, duplicate payments, invalid webhooks, invalid/reused QR scans, incorrect fees, unauthorized refunds, false verification claims, and listing-authorization bypasses.

A successful frontend build does not prove a feature is secure or operational.

# 25. Mandatory rules for AI coding assistants

Every AI assistant and contributor must:
1. Read this document before architectural or feature work.
2. Inspect the repository before creating or modifying files.
3. Preserve the selected technology stack.
4. Never replace technology without approval.
5. Avoid duplicate business logic.
6. Use shared packages where appropriate.
7. Avoid unnecessary dependencies and infrastructure.
8. Never invent business rules.
9. Never silently change fees or monetization.
10. Never assume payment-provider capabilities.
11. Never claim escrow unless provider capabilities are verified.
12. Never trust client-side authorization.
13. Never expose secrets or bypass RLS.
14. Never create unapproved database tables.
15. Avoid unrelated changes during a task.
16. Explain before removing working functionality.
17. Never claim a feature is complete when only its UI exists.
18. Run relevant tests/builds and report actual results.
19. Ask before changing unresolved product/architecture decisions.
20. Do not deploy or modify production without explicit authorization.

After substantial work, report:
- What was implemented.
- Files created and modified.
- Dependencies added.
- Database changes.
- Security considerations.
- Tests executed and actual results.
- Known limitations.
- Remaining work.

# 26. Current development status

The local project has established:
- Private GitHub repository.
- pnpm workspace and Turborepo.
- Next.js web application.
- React/Vite mobile application.
- Capacitor Android project generated.
- Shared design-system package and tokens.
- TypeScript types package initialized.
- Web production build verified.
- Mobile production build verified.

Development is taking place on Android Termux running Ubuntu ARM64. Keep the local environment lightweight. Do not require Android Studio, a local emulator, or local Docker-based Supabase on the phone. Mobile cloud builds are intended for later.

The project owner has now authorized the initial GitHub push. The following remain deferred until separately authorized:
- Vercel deployment and pipelines.
- Supabase project connection and backend implementation.
- Production infrastructure setup.

# 27. Unresolved decisions

Research and present options, but do not silently decide:
1. Identity-verification provider and workflow.
2. Property authorization evidence requirements.
3. Rent escrow provider and verified settlement capabilities.
4. Exact inspection-fee calculation and settlement policy.
5. Inspection no-show evidence and dispute rules.
6. Property-unlock duration and exact restricted-field policy.
7. Video hosting and delivery provider.
8. Notification providers and cost model.
9. Production environment arrangement.
10. Final app identifier and store-release configuration.
11. Final brand colors and typography.
12. Data-retention and privacy policies.

# 28. Implementation order

1. Engineering foundations: monorepo, TypeScript, design system, shared types, validation, core logic.
2. Identity/access: authentication, profiles, roles, permissions, RLS.
3. Marketplace: property model, listings, media, search, filtering, details.
4. Verification/trust: identity, property authorization, moderation.
5. Monetization: unlocks, payment integration, webhooks, transaction records, reconciliation.
6. Inspections: booking, fees, QR, completion, disputes, refunds.
7. Communication: conversations, messages, realtime, notifications.
8. Reviews/management: reviews, bills, announcements, contributions.
9. Artisan marketplace: profiles, services, requests, reviews, payments.
10. Discovery: location matching, recommendations, video feed, media optimization.
11. Administration: moderation, disputes, reports, audit logs, configuration.
12. Production readiness: security, performance, backups, monitoring, deployment, mobile builds, store release.

Do not skip foundational work or implement dependent modules before their contracts and security controls exist.

# 29. Final directive

TrueStay must remain one coherent, modular, secure, cost-conscious property platform.

Web and mobile are different interfaces to the same product. Shared packages define reusable contracts and business logic. Supabase is the selected managed backend. The backend is authoritative for permissions, transactions, verification, and sensitive operations.

No AI assistant or developer may independently redesign the architecture, change the stack, modify commercial rules, or introduce unapproved infrastructure.

**When a proposed implementation conflicts with this document, stop and explain the conflict before proceeding.**

**This document is the authoritative baseline for all TrueStay development.**
