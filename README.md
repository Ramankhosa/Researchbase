# Researchbase Foundation Modules (0–6)

This repository contains implementation scaffolding for Modules 0–6 from the SRS-aligned baseline.

## Implemented module capabilities

### Module 0 — Authentication
- invite-based account onboarding
- account activation with password set
- password login + session issue
- logout (session revoke)
- request password reset + reset token validation
- social login linking to existing accounts only (no unauthorized auto-create)

### Module 1 — Tenant & Subscription
- tenant draft creation
- unique tenant code enforcement
- activation gate requiring active subscription and bootstrap admin

### Module 2 — Org Hierarchy
- org unit creation with code uniqueness check
- single-parent active hierarchy enforcement
- circular hierarchy prevention

### Module 3 — User Master & Upload
- user creation with duplicate employee-id guard
- unit membership assignment validation (including primary overlap checks)
- Excel-style upload preview with row-level validation errors
- import gate that blocks submission when preview has errors
- advanced bulk onboarding preview with generated employee IDs, unit-code checks, and role-code checks

### Module 4 — Role Taxonomy & Assignment
- role master creation with rank order
- unit-type role policy definition with max holder limits
- role assignment with membership and policy checks

### Module 5 — Workforce Lifecycle
- transfer workflow (close current primary membership + open new primary)
- resignation workflow (close active mapping + set relieved status)
- movement event history and attribution helper by effective date

### Module 6 — Policy Engine (Phase-1)
- policy family + version management
- time-bound activation with overlap/precedence checks
- achievement-policy binding + governing-date resolution
- proof/evidence policy (mandatory attachments + allowed extensions like pdf/rar)
- resignation-aware claim eligibility policy (disallow, allow-anytime, allow-if-active-on-governing-date)
- qualification rules + fixed/tier benefit rules
- distribution models (equal, claimant-only, weighted first/corresponding author)
- cap rules (annual count/amount) with hold/reject/reduce actions
- simulation (non-persisted), override records, and evaluation trace snapshot
- duplicate-key blocking and explainable evaluation output

## Shared foundations
- Prisma schema for tenants, subscriptions, auth, hierarchy, users, roles, movement events, policy engine entities, and audit logs
- Shared minimal audit trail service
- API-ready handler stubs for auth, user upload, role, workforce, and policy evaluation flows

## Current scope note
This is a service-layer foundation intended to be wired to concrete DB repositories and framework routes.
