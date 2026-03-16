# Researchbase — Product Development Baseline (v2)

## 1) Product Positioning
Researchbase is a **multi-tenant, web-first SaaS platform** for universities and colleges to manage research performance across papers, patents, grants, and consultancy.

It is designed as a **modular institutional operations platform** with hierarchy-aware structures, controlled access, auditable changes, and low-friction operational workflows.

## 2) Frozen Product Decisions (Non-Negotiable)
The following are fixed unless explicitly re-approved at product governance level:

- 1 tenant = 1 organization
- Billing remains outside the platform
- Soft-stop policy is used for limit control
- Tenant receives 15-day read-only grace access after expiry
- Parent-child tenant model is not supported
- One organization may have multiple campuses
- Campuses are part of hierarchy, not separate tenants
- Tenant branding supports logo and slogan/tagline
- Platform is integration-ready, not integration-dependent
- Single-parent hierarchy only in Phase 1
- User provisioning is admin-controlled (no unrestricted public sign-up)

## 3) Phase-1 Module Sequence (Build in Order)
Implementation sequence is mandatory:

1. **Module 0:** Authentication, Account Access, Session Management
2. **Module 1:** Tenant and Subscription Management
3. **Module 2:** Organization Structure and Hierarchy Management
4. **Module 3:** User Master and Appointment Mapping
5. **Module 4:** Organizational Role Taxonomy and Assignment
6. **Module 5:** Workforce Lifecycle (Transfer, Resignation, Relieving, Attribution)

No downstream business modules should be started before these foundations are stable.

## 4) Module Boundaries (Do Not Mix Concerns)
- **Module 0** handles authentication/session/account activation only.
- **Module 1** handles tenant/subscription/entitlement/state only.
- **Module 2** handles organization units/hierarchy/history only.
- **Module 3** handles user master/membership/appointments/excel upload only.

Do **not** introduce:
- role/permission logic into Module 3
- KPI/target logic into Module 2
- approval workflow logic into Module 3
- achievement counting logic into Module 1

## 5) Recommended Technology Direction
Use this implementation baseline:

- Next.js
- Node.js
- PostgreSQL
- Prisma
- component-based UI system
- Excel import/export utilities
- API-ready backend architecture

Architecture must support future mobile clients via shared APIs, without requiring a dedicated mobile app in Phase 1.

## 6) Core UX Intent
The product UI must feel **minimalist, modern, calm, and intelligent**.

Every major screen must answer:
1. What am I viewing?
2. What action is possible or pending?
3. What happened after my action?

UX behavior standards:
- clear status visibility near relevant objects
- immediate, explicit feedback for key actions
- restrained visual style and low-noise forms
- predictable navigation and interaction patterns
- readable data-heavy screens with practical filtering

## 7) Module 0 Baseline — Authentication & Session
### Purpose
Secure access, activation, login, identity linkage, and session lifecycle.

### Required capabilities
- invite-based account activation
- login (email/password)
- forgot password / reset password
- logout
- session timeout and secure invalidation
- social login (initially Google; Microsoft later)
- social-account linkage to existing institutional users
- account status enforcement (invited/active/inactive/blocked)
- tenant-aware authentication

### Critical business rules
- no unrestricted public registration
- account must pre-exist (admin-provisioned) before activation
- one login identity maps to one institutional user record
- social login must not auto-create unauthorized institutional accounts by default
- reset links must be time-bound and single-use
- blocked/inactive accounts cannot sign in

## 8) Module 1 Baseline — Tenant & Subscription
### Purpose
Tenant onboarding, lifecycle state, access continuity, entitlements, and usage controls.

### Required capabilities
- tenant creation with unique tenant ID and unique tenant code
- tenant profile with name, contact details, timezone, logo, slogan/tagline
- states: Draft, Active, Grace, Suspended, Expired, Archived
- one active subscription record at a time
- subscription history preservation (append-only changes)
- plan entitlements + tenant-level overrides
- activation gating (requires subscription + bootstrap admin)
- 15-day read-only grace after expiry
- soft-stop behavior for limits
- strict tenant-level data isolation

### Integration stance
The platform must run standalone and remain integration-ready via APIs, external IDs, imports/exports, and event hooks.

## 9) Module 2 Baseline — Organization Hierarchy
### Purpose
Represent institutional structure for reporting scope and future operational mapping.

### Design principle
Use a **generic org-unit model**; do not hardcode a single academic pattern.

### Required capabilities
- exactly one institution root per tenant
- support multiple campuses under same tenant
- configurable unit types (institution/campus/faculty/school/college/department/center/lab/cell/office/program/etc.)
- variable hierarchy depth
- single active parent per unit at a time
- circular hierarchy prevention
- central shared units directly under institution
- effective-dated hierarchy changes and preserved history
- unit lifecycle states: Active, Inactive, Closed, Archived
- future-dated parent movement support

### Reporting behavior expectation
Support institution-wide, campus-wise, school/faculty-wise, and department-wise roll-up with explicit handling of shared central units.

## 10) Module 3 Baseline — User Master & Appointment Mapping
### Purpose
Maintain users, multi-unit memberships, primary-unit assignment, appointment history, and Excel onboarding.

### Design principle
One person = one user record. Do not duplicate users by department/campus/role.

### Required capabilities
- user master with institutional identifiers and profile fields
- internal + external user categories
- membership mapping across one or many units
- exactly one active primary unit per effective period
- appointment/membership records with effective dates and status
- status model (active/inactive/on leave/retired/relieved/external-temp)
- Excel create/update/upsert flow
- pre-import validation + preview + row-level error reporting
- clear create vs update vs skipped outcomes

### Upload validations (minimum)
- reject invalid unit codes
- reject new assignments to inactive/closed units
- block duplicate active employee IDs
- block duplicate active primary mappings in overlapping periods

## 11) Shared Foundation Requirement — Minimal Audit Trail (Mandatory Now)
Across Modules 0–3, log critical create/update/state-change actions with:
- actor
- timestamp
- entity
- action summary

Minimum covered events include:
- account invite/activation/status changes
- tenant state/subscription changes
- hierarchy create/update/re-parent/lifecycle changes
- user create/update/upload operations


## 11A) Module 4 Baseline — Organizational Role Taxonomy
### Purpose
Define institutional roles (e.g., department head/member), allowed unit-type role mappings, and role order constraints.

### Required capabilities
- role master with role codes and rank order
- unit-type role policies with max active holders
- effective-dated user role assignments
- validation that role is allowed for selected unit type

## 11B) Module 5 Baseline — Workforce Lifecycle
### Purpose
Track transfers, resignations, relieving events, and historical attribution for downstream achievements/reports.

### Required capabilities
- transfer workflow with effective-dated closure/opening of primary membership
- resignation workflow with status update and membership closure
- movement event history
- attribution resolver by event date (old unit vs new unit)

## 12) Cross-Module Dependency Rules
- Module 0 depends on tenant context and user records but remains logically separate from user master management.
- Module 1 must be completed before Module 2.
- Module 2 must be completed before Module 3.
- Module 3 must be completed before Module 4.
- Module 4 must be completed before Module 5.
- Module 5 must be completed before targets/achievement workflows.

## 13) Deferred by Design (Not In Scope Yet)
The following are intentionally postponed:
- permissions/authorization engine
- KRA/KPI and target allocation
- achievement request engine
- papers/patents/grants/consultancy modules
- approval workflow engine
- evidence/document management
- notifications/escalations
- dashboards/analytics
- full audit/compliance reporting

## 14) Definition of Done for Foundation Work
A foundation feature is complete only if it:
- respects tenant isolation
- enforces hierarchy and effective-date rules
- enforces module boundary rules
- includes explicit status transitions
- records minimal audit trail entries
- provides clear validation and user feedback
- supports historical traceability where applicable

## 15) Decision Filter for Any New Work
Approve a proposal only if it:
1. increases institutional clarity,
2. reduces operational friction,
3. preserves tenant safety and auditability,
4. scales across campuses/units,
5. respects the module sequencing and boundaries above.

If any condition fails, redesign before implementation.


## Module 6 — Policy Engine (Phase 1 baseline)

Purpose: define configurable, versioned, governing-date-based policy resolution for achievements.

Phase-1 scope:
- policy family and policy version setup
- achievement-policy binding with governing date field
- qualification rules and fixed/tier benefits
- policy simulation and explainable trace
- snapshot immutability per evaluation run

Guardrails:
- no achievement-type hardcoding in rule engine
- governing date always controls policy-version resolution
- active overlap requires explicit precedence
- snapshots preserve historical outcomes
