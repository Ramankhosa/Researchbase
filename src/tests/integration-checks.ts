declare const process: { exit(code?: number): void };
import { AuditService, InMemoryAuditRepository } from "../core/audit.js";
import { DomainError } from "../core/errors.js";
import { AuthService, type AuthRepository, type UserLookupRepository } from "../modules/module0-auth/auth.service.js";
import type { AccountInvitation, AuthIdentity, PasswordResetToken, SessionRecord } from "../modules/module0-auth/auth.types.js";
import { TenantService, type SubscriptionRepository, type TenantRepository } from "../modules/module1-tenant/tenant.service.js";
import type { SubscriptionRecord, Tenant } from "../modules/module1-tenant/tenant.types.js";
import { OrganizationService, type OrganizationRepository } from "../modules/module2-org/org.service.js";
import type { HierarchyLink, OrganizationUnit } from "../modules/module2-org/org.types.js";
import { UserService, type OrgUnitLookupRepository, type UserRepository } from "../modules/module3-user/user.service.js";
import type { UserMaster, UserUnitMembership } from "../modules/module3-user/user.types.js";
import { UserUploadService } from "../modules/module3-user/user.upload.js";
import { UserBulkOnboardingService, type BulkOnboardingRepository } from "../modules/module3-user/user.bulk-onboarding.js";
import { RoleService, type RoleLookupRepository, type RoleRepository } from "../modules/module4-role/role.service.js";
import type { RoleMaster, UnitTypeRolePolicy, UserRoleAssignment } from "../modules/module4-role/role.types.js";
import { WorkforceLifecycleService, type WorkforceRepository } from "../modules/module5-workforce/workforce.service.js";
import type { UserMovementEvent } from "../modules/module5-workforce/workforce.types.js";
import { PolicyEngineService, type PolicyRepository } from "../modules/module6-policy/policy.service.js";
import type { BenefitRule, CapRule, DistributionRule, PolicyAchievementBinding, PolicyClaimContext, PolicyEvaluationRun, PolicyFamily, PolicyOverrideRecord, PolicyScope, PolicyVersion, QualificationRule } from "../modules/module6-policy/policy.types.js";

const results: { name: string; pass: boolean; detail?: string }[] = [];
const ok = (name: string, pass: boolean, detail?: string): void => {
  results.push({ name, pass, detail });
};

async function expectThrows(name: string, fn: () => Promise<unknown>, contains?: string): Promise<void> {
  try {
    await fn();
    ok(name, false, "Expected error, got success");
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    if (contains && !msg.includes(contains)) return ok(name, false, `Message mismatch: ${msg}`);
    ok(name, true);
  }
}

class InMemoryAuthRepo implements AuthRepository {
  identities = new Map<string, AuthIdentity>();
  invitations = new Map<string, AccountInvitation>();
  resetTokens = new Map<string, PasswordResetToken>();
  sessions = new Map<string, SessionRecord>();

  private key(tenantId: string, email: string): string {
    return `${tenantId}:${email.toLowerCase()}`;
  }

  async findIdentityByEmail(tenantId: string, email: string): Promise<AuthIdentity | null> {
    return this.identities.get(this.key(tenantId, email)) ?? null;
  }
  async findIdentityById(identityId: string): Promise<AuthIdentity | null> {
    for (const i of this.identities.values()) if (i.id === identityId) return i;
    return null;
  }
  async saveIdentity(identity: AuthIdentity): Promise<void> {
    this.identities.set(this.key(identity.tenantId, identity.email), identity);
  }
  async saveInvitation(invite: AccountInvitation): Promise<void> {
    this.invitations.set(invite.token, invite);
  }
  async findInvitationByToken(token: string): Promise<AccountInvitation | null> {
    return this.invitations.get(token) ?? null;
  }
  async saveProviderLink(): Promise<void> {}
  async savePasswordResetToken(token: PasswordResetToken): Promise<void> {
    this.resetTokens.set(token.token, token);
  }
  async findPasswordResetToken(token: string): Promise<PasswordResetToken | null> {
    return this.resetTokens.get(token) ?? null;
  }
  async saveSession(session: SessionRecord): Promise<void> {
    this.sessions.set(session.sessionKey, session);
  }
  async findSessionByKey(sessionKey: string): Promise<SessionRecord | null> {
    return this.sessions.get(sessionKey) ?? null;
  }
}

class InMemoryTenantRepo implements TenantRepository {
  byId = new Map<string, Tenant>();
  byCode = new Map<string, Tenant>();
  async findByCode(code: string): Promise<Tenant | null> { return this.byCode.get(code) ?? null; }
  async save(tenant: Tenant): Promise<void> { this.byId.set(tenant.id, tenant); this.byCode.set(tenant.code, tenant); }
  async findById(id: string): Promise<Tenant | null> { return this.byId.get(id) ?? null; }
}

class InMemorySubRepo implements SubscriptionRepository {
  active = new Map<string, SubscriptionRecord>();
  async findActiveByTenantId(tenantId: string): Promise<SubscriptionRecord | null> { return this.active.get(tenantId) ?? null; }
  async save(record: SubscriptionRecord): Promise<void> { this.active.set(record.tenantId, record); }
}

class InMemoryOrgRepo implements OrganizationRepository {
  units = new Map<string, OrganizationUnit>();
  links: HierarchyLink[] = [];
  key(t: string, c: string): string { return `${t}:${c}`; }
  async findByCode(tenantId: string, code: string): Promise<OrganizationUnit | null> { return this.units.get(this.key(tenantId, code)) ?? null; }
  async findById(tenantId: string, unitId: string): Promise<OrganizationUnit | null> {
    for (const u of this.units.values()) if (u.tenantId === tenantId && u.id === unitId) return u;
    return null;
  }
  async save(unit: OrganizationUnit): Promise<void> { this.units.set(this.key(unit.tenantId, unit.code), unit); }
  async findActiveParentLink(tenantId: string, childUnitId: string): Promise<HierarchyLink | null> {
    return this.links.find((l) => l.tenantId === tenantId && l.childUnitId === childUnitId && !l.effectiveTo) ?? null;
  }
  async saveLink(link: HierarchyLink): Promise<void> { this.links.push(link); }
  async isDescendant(tenantId: string, ancestorUnitId: string, maybeDescendantUnitId: string): Promise<boolean> {
    const queue = [ancestorUnitId];
    const visited = new Set<string>();
    while (queue.length) {
      const cur = queue.shift()!;
      if (cur === maybeDescendantUnitId) return true;
      if (visited.has(cur)) continue;
      visited.add(cur);
      for (const l of this.links) if (l.tenantId === tenantId && l.parentUnitId === cur && !l.effectiveTo) queue.push(l.childUnitId);
    }
    return false;
  }
}

class InMemoryUserRepo implements UserRepository, UserLookupRepository, OrgUnitLookupRepository {
  users = new Map<string, UserMaster>();
  memberships: UserUnitMembership[] = [];
  assignable = new Set<string>();
  key(t: string, id: string): string { return `${t}:${id}`; }
  async findByEmployeeId(tenantId: string, employeeId: string): Promise<UserMaster | null> {
    for (const u of this.users.values()) if (u.tenantId === tenantId && u.employeeId === employeeId) return u;
    return null;
  }
  async findById(tenantId: string, userId: string): Promise<UserMaster | null> { return this.users.get(this.key(tenantId, userId)) ?? null; }
  async saveUser(user: UserMaster): Promise<void> { this.users.set(this.key(user.tenantId, user.id), user); }
  async saveMembership(membership: UserUnitMembership): Promise<void> { this.memberships.push(membership); }
  async hasOverlappingPrimaryMembership(tenantId: string, userId: string, effectiveFrom: string, effectiveTo?: string): Promise<boolean> {
    const s = new Date(effectiveFrom).getTime();
    const e = effectiveTo ? new Date(effectiveTo).getTime() : Number.POSITIVE_INFINITY;
    return this.memberships.some((m) => {
      if (m.tenantId !== tenantId || m.userId !== userId || !m.isPrimary) return false;
      const ms = new Date(m.effectiveFrom).getTime();
      const me = m.effectiveTo ? new Date(m.effectiveTo).getTime() : Number.POSITIVE_INFINITY;
      return Math.max(s, ms) <= Math.min(e, me);
    });
  }
  async userExists(tenantId: string, userId: string): Promise<boolean> { return this.users.has(this.key(tenantId, userId)); }
  setUnitAssignable(tenantId: string, unitId: string, active: boolean): void {
    const k = `${tenantId}:${unitId}`;
    if (active) this.assignable.add(k);
    else this.assignable.delete(k);
  }
  async isUnitAssignable(tenantId: string, orgUnitId: string): Promise<boolean> { return this.assignable.has(`${tenantId}:${orgUnitId}`); }
}

class InMemoryRoleRepo implements RoleRepository, RoleLookupRepository {
  roles: RoleMaster[] = [];
  policies: UnitTypeRolePolicy[] = [];
  assignments: UserRoleAssignment[] = [];
  constructor(private readonly users: InMemoryUserRepo, private readonly org: InMemoryOrgRepo) {}

  async findRoleByCode(tenantId: string, roleCode: string): Promise<RoleMaster | null> {
    return this.roles.find((r) => r.tenantId === tenantId && r.roleCode === roleCode) ?? null;
  }
  async saveRole(role: RoleMaster): Promise<void> {
    const idx = this.roles.findIndex((r) => r.id === role.id);
    if (idx >= 0) this.roles[idx] = role;
    else this.roles.push(role);
  }
  async savePolicy(policy: UnitTypeRolePolicy): Promise<void> {
    const idx = this.policies.findIndex((p) => p.tenantId === policy.tenantId && p.unitType === policy.unitType && p.roleId === policy.roleId);
    if (idx >= 0) this.policies[idx] = policy;
    else this.policies.push(policy);
  }
  async findPolicy(tenantId: string, unitType: string, roleId: string): Promise<UnitTypeRolePolicy | null> {
    return this.policies.find((p) => p.tenantId === tenantId && p.unitType === unitType && p.roleId === roleId) ?? null;
  }
  async countActiveRoleHolders(tenantId: string, orgUnitId: string, roleId: string, effectiveFrom: string, effectiveTo?: string): Promise<number> {
    const s = new Date(effectiveFrom).getTime();
    const e = effectiveTo ? new Date(effectiveTo).getTime() : Number.POSITIVE_INFINITY;
    return this.assignments.filter((a) => {
      if (a.tenantId !== tenantId || a.orgUnitId !== orgUnitId || a.roleId !== roleId || a.status !== "ACTIVE") return false;
      const as = new Date(a.effectiveFrom).getTime();
      const ae = a.effectiveTo ? new Date(a.effectiveTo).getTime() : Number.POSITIVE_INFINITY;
      return Math.max(s, as) <= Math.min(e, ae);
    }).length;
  }
  async saveAssignment(assignment: UserRoleAssignment): Promise<void> { this.assignments.push(assignment); }

  async findUser(tenantId: string, userId: string): Promise<UserMaster | null> { return this.users.findById(tenantId, userId); }
  async findOrganizationUnit(tenantId: string, orgUnitId: string): Promise<OrganizationUnit | null> { return this.org.findById(tenantId, orgUnitId); }
  async hasUnitMembership(tenantId: string, userId: string, orgUnitId: string, effectiveFrom: string, effectiveTo?: string): Promise<boolean> {
    const s = new Date(effectiveFrom).getTime();
    const e = effectiveTo ? new Date(effectiveTo).getTime() : Number.POSITIVE_INFINITY;
    return this.users.memberships.some((m) => {
      if (m.tenantId !== tenantId || m.userId !== userId || m.orgUnitId !== orgUnitId) return false;
      const ms = new Date(m.effectiveFrom).getTime();
      const me = m.effectiveTo ? new Date(m.effectiveTo).getTime() : Number.POSITIVE_INFINITY;
      return Math.max(s, ms) <= Math.min(e, me);
    });
  }
}

class InMemoryWorkforceRepo implements WorkforceRepository {
  events: UserMovementEvent[] = [];
  constructor(private readonly users: InMemoryUserRepo) {}
  async findUser(tenantId: string, userId: string): Promise<UserMaster | null> { return this.users.findById(tenantId, userId); }
  async findActivePrimaryMembership(tenantId: string, userId: string): Promise<UserUnitMembership | null> {
    return this.users.memberships.find((m) => m.tenantId === tenantId && m.userId === userId && m.isPrimary && !m.effectiveTo) ?? null;
  }
  async findPrimaryMembershipAtDate(tenantId: string, userId: string, eventDate: string): Promise<UserUnitMembership | null> {
    const t = new Date(eventDate).getTime();
    return this.users.memberships.find((m) => {
      if (m.tenantId !== tenantId || m.userId !== userId || !m.isPrimary) return false;
      const s = new Date(m.effectiveFrom).getTime();
      const e = m.effectiveTo ? new Date(m.effectiveTo).getTime() : Number.POSITIVE_INFINITY;
      return t >= s && t <= e;
    }) ?? null;
  }
  async saveMembership(membership: UserUnitMembership): Promise<void> {
    const idx = this.users.memberships.findIndex((m) => m.id === membership.id);
    if (idx >= 0) this.users.memberships[idx] = membership;
    else this.users.memberships.push(membership);
  }
  async saveUser(user: UserMaster): Promise<void> { await this.users.saveUser(user); }
  async saveMovementEvent(event: UserMovementEvent): Promise<void> { this.events.push(event); }
  async isUnitAssignable(tenantId: string, unitId: string): Promise<boolean> { return this.users.isUnitAssignable(tenantId, unitId); }
}

class InMemoryBulkRepo implements BulkOnboardingRepository {
  private seq = 1000;
  constructor(private readonly users: InMemoryUserRepo, private readonly org: InMemoryOrgRepo, private readonly roles: InMemoryRoleRepo) {}
  async findUserByEmail(tenantId: string, email: string): Promise<UserMaster | null> {
    for (const u of this.users.users.values()) if (u.tenantId === tenantId && u.officialEmail.toLowerCase() === email.toLowerCase()) return u;
    return null;
  }
  async isUnitCodeAssignable(tenantId: string, unitCode: string): Promise<boolean> {
    const unit = await this.org.findByCode(tenantId, unitCode);
    return !!unit && unit.status === "ACTIVE" && this.users.assignable.has(`${tenantId}:${unit.id}`);
  }
  async roleCodeExists(tenantId: string, roleCode: string): Promise<boolean> {
    return !!(await this.roles.findRoleByCode(tenantId, roleCode));
  }
  async roleAllowedInUnitType(tenantId: string, roleCode: string, unitCode: string): Promise<boolean> {
    const unit = await this.org.findByCode(tenantId, unitCode);
    const role = await this.roles.findRoleByCode(tenantId, roleCode);
    if (!unit || !role) return false;
    return !!(await this.roles.findPolicy(tenantId, unit.unitType, role.id));
  }
  async generateNextEmployeeId(tenantId: string): Promise<string> {
    this.seq += 1;
    return `${tenantId.toUpperCase()}-EMP-${this.seq}`;
  }
}


class InMemoryPolicyRepo implements PolicyRepository {
  families: PolicyFamily[] = [];
  versions: PolicyVersion[] = [];
  scopes: PolicyScope[] = [];
  bindings: PolicyAchievementBinding[] = [];
  qualificationRules: QualificationRule[] = [];
  benefitRules: BenefitRule[] = [];
  distributionRules: DistributionRule[] = [];
  capRules: CapRule[] = [];
  runs: PolicyEvaluationRun[] = [];
  overrides: PolicyOverrideRecord[] = [];
  claimKeys = new Set<string>();

  async findPolicyFamilyByCode(tenantId: string, code: string): Promise<PolicyFamily | null> {
    return this.families.find((f) => f.tenantId === tenantId && f.code === code) ?? null;
  }
  async savePolicyFamily(family: PolicyFamily): Promise<void> {
    const idx = this.families.findIndex((f) => f.id === family.id);
    if (idx >= 0) this.families[idx] = family; else this.families.push(family);
  }
  async findPolicyVersionByCode(tenantId: string, policyFamilyId: string, versionCode: string): Promise<PolicyVersion | null> {
    return this.versions.find((v) => v.tenantId === tenantId && v.policyFamilyId === policyFamilyId && v.versionCode === versionCode) ?? null;
  }
  async savePolicyVersion(version: PolicyVersion): Promise<void> {
    const idx = this.versions.findIndex((v) => v.id === version.id);
    if (idx >= 0) this.versions[idx] = version; else this.versions.push(version);
  }
  async listActivePolicyVersions(tenantId: string, achievementType: string): Promise<PolicyVersion[]> {
    const ids = new Set(this.bindings.filter((b) => b.tenantId === tenantId && b.achievementType === achievementType).map((b) => b.policyVersionId));
    return this.versions.filter((v) => v.tenantId === tenantId && v.status === "ACTIVE" && ids.has(v.id));
  }
  async listPolicyScopes(policyVersionId: string): Promise<PolicyScope[]> {
    return this.scopes.filter((s) => s.policyVersionId === policyVersionId);
  }
  async savePolicyScope(scope: PolicyScope): Promise<void> { this.scopes.push(scope); }
  async saveAchievementBinding(binding: PolicyAchievementBinding): Promise<void> {
    const idx = this.bindings.findIndex((b) => b.id === binding.id);
    if (idx >= 0) this.bindings[idx] = binding; else this.bindings.push(binding);
  }
  async findBindingByAchievement(policyVersionId: string, achievementType: string): Promise<PolicyAchievementBinding | null> {
    return this.bindings.find((b) => b.policyVersionId === policyVersionId && b.achievementType === achievementType) ?? null;
  }
  async saveQualificationRule(rule: QualificationRule): Promise<void> { this.qualificationRules.push(rule); }
  async listQualificationRules(bindingId: string): Promise<QualificationRule[]> { return this.qualificationRules.filter((r) => r.policyBindingId === bindingId); }
  async saveBenefitRule(rule: BenefitRule): Promise<void> { this.benefitRules.push(rule); }
  async listBenefitRules(bindingId: string): Promise<BenefitRule[]> { return this.benefitRules.filter((r) => r.policyBindingId === bindingId); }
  async saveDistributionRule(rule: DistributionRule): Promise<void> {
    const idx = this.distributionRules.findIndex((r) => r.policyBindingId === rule.policyBindingId);
    if (idx >= 0) this.distributionRules[idx] = rule; else this.distributionRules.push(rule);
  }
  async findDistributionRule(bindingId: string): Promise<DistributionRule | null> { return this.distributionRules.find((r) => r.policyBindingId === bindingId) ?? null; }
  async saveCapRule(rule: CapRule): Promise<void> { this.capRules.push(rule); }
  async listCapRules(bindingId: string): Promise<CapRule[]> { return this.capRules.filter((r) => r.policyBindingId === bindingId); }
  async getClaimCountForClaimantInYear(tenantId: string, claimantUserId: string, year: number): Promise<number> {
    return this.runs.filter((r) => r.tenantId === tenantId && Number(r.createdAt.slice(0, 4)) === year && r.claimId.includes(`:${claimantUserId}:`)).length;
  }
  async getApprovedBenefitTotalForClaimantInYear(tenantId: string, claimantUserId: string, year: number): Promise<number> {
    return this.runs
      .filter((r) => r.tenantId === tenantId && Number(r.createdAt.slice(0, 4)) === year && r.claimId.includes(`:${claimantUserId}:`))
      .flatMap((r) => r.benefits)
      .reduce((sum, b) => sum + b.amount, 0);
  }
  async saveEvaluationRun(run: PolicyEvaluationRun): Promise<void> { this.runs.push(run); }
  async findEvaluationRunById(runId: string): Promise<PolicyEvaluationRun | null> { return this.runs.find((r) => r.id === runId) ?? null; }
  async saveOverrideRecord(record: PolicyOverrideRecord): Promise<void> { this.overrides.push(record); }
  async claimKeyExists(tenantId: string, achievementType: string, claimKey: string): Promise<boolean> { return this.claimKeys.has(`${tenantId}:${achievementType}:${claimKey}`); }
}

async function run(): Promise<void> {
  const auditRepo = new InMemoryAuditRepository();
  const audit = new AuditService(auditRepo);

  const authRepo = new InMemoryAuthRepo();
  const tenantRepo = new InMemoryTenantRepo();
  const subRepo = new InMemorySubRepo();
  const orgRepo = new InMemoryOrgRepo();
  const usersRepo = new InMemoryUserRepo();

  const auth = new AuthService(authRepo, usersRepo, audit);
  const tenants = new TenantService(tenantRepo, subRepo, audit);
  const org = new OrganizationService(orgRepo, audit);
  const users = new UserService(usersRepo, usersRepo, audit);
  const upload = new UserUploadService(usersRepo, usersRepo, audit);

  const roleRepo = new InMemoryRoleRepo(usersRepo, orgRepo);
  const roles = new RoleService(roleRepo, roleRepo, audit);

  const workforceRepo = new InMemoryWorkforceRepo(usersRepo);
  const workforce = new WorkforceLifecycleService(workforceRepo, audit);

  const bulkRepo = new InMemoryBulkRepo(usersRepo, orgRepo, roleRepo);
  const bulk = new UserBulkOnboardingService(bulkRepo, audit);

  const policyRepo = new InMemoryPolicyRepo();
  const policies = new PolicyEngineService(policyRepo, audit);

  const tenantId = "t1";
  const actor = "admin";

  // Module 1
  const t = await tenants.createDraftTenant({ id: tenantId, code: "TEN-1", name: "Tenant One" }, actor);
  ok("M1: create draft tenant", t.state === "DRAFT");
  await expectThrows("M1: activation blocked without subscription", () => tenants.activateTenant(tenantId, true, actor), "subscription");
  await subRepo.save({ id: "sub1", tenantId, planCode: "BASIC", startsAt: new Date().toISOString(), endsAt: new Date(Date.now() + 86400000).toISOString() });
  await expectThrows("M1: activation blocked without bootstrap admin", () => tenants.activateTenant(tenantId, false, actor), "bootstrap");
  await tenants.activateTenant(tenantId, true, actor);
  ok("M1: activation passes with preconditions", true);

  // Module 2 setup
  const now = new Date().toISOString();
  await org.createUnit({ id: "root", tenantId, code: "INST", name: "Institution", unitType: "Institution", status: "ACTIVE", effectiveFrom: now }, actor);
  await org.createUnit({ id: "dept1", tenantId, code: "CSE", name: "Computer Science", unitType: "Department", status: "ACTIVE", effectiveFrom: now }, actor);
  await org.createUnit({ id: "dept2", tenantId, code: "ECE", name: "Electronics", unitType: "Department", status: "ACTIVE", effectiveFrom: now }, actor);
  await org.assignParent({ id: "h1", tenantId, parentUnitId: "root", childUnitId: "dept1", effectiveFrom: now }, actor);
  await org.assignParent({ id: "h2", tenantId, parentUnitId: "root", childUnitId: "dept2", effectiveFrom: now }, actor);
  await expectThrows("M2: circular blocked", () => org.assignParent({ id: "h3", tenantId, parentUnitId: "dept1", childUnitId: "root", effectiveFrom: now }, actor), "Circular");
  ok("M2: hierarchy created", true);

  usersRepo.setUnitAssignable(tenantId, "dept1", true);
  usersRepo.setUnitAssignable(tenantId, "dept2", true);

  // Module 3
  await users.createUser({ id: "u1", tenantId, employeeId: "E-1", fullName: "Alice", officialEmail: "alice@u.edu", userType: "Faculty", status: "ACTIVE", startDate: now }, actor);
  await users.assignMembership({ id: "m1", tenantId, userId: "u1", orgUnitId: "dept1", isPrimary: true, effectiveFrom: now }, actor);
  await expectThrows("M3: overlap primary blocked", () => users.assignMembership({ id: "m2", tenantId, userId: "u1", orgUnitId: "dept2", isPrimary: true, effectiveFrom: now }, actor), "Overlapping");
  const pre = await upload.preview(tenantId, [
    { rowNumber: 1, fullName: "Bob", officialEmail: "bob@u.edu", userType: "Staff", status: "ACTIVE", startDate: now, primaryUnitId: "dept1" },
    { rowNumber: 2, fullName: "X", officialEmail: "x@u.edu", userType: "Staff", status: "ACTIVE", startDate: now, primaryUnitId: "invalid" },
  ]);
  ok("M3: upload invalid unit rejected", pre.errors.some((e) => e.code === "INVALID_UNIT"));

  // Module 0
  const inv = await auth.inviteUser(tenantId, "u1", "alice@u.edu", actor);
  await auth.activateAccount(inv.token, "pw1", actor);
  const ses = await auth.loginWithPassword(tenantId, "alice@u.edu", "pw1", actor);
  ok("M0: activate and login", !!ses.sessionKey);
  const ident = await authRepo.findIdentityByEmail(tenantId, "alice@u.edu");
  if (!ident) throw new DomainError("missing identity");
  ident.status = "BLOCKED";
  await authRepo.saveIdentity(ident);
  await expectThrows("M0: blocked user denied", () => auth.loginWithPassword(tenantId, "alice@u.edu", "pw1", actor), "not active");

  // Module 4: roles
  const deptHead: RoleMaster = {
    id: "r1", tenantId, roleCode: "DEPT_HEAD", roleName: "Department Head", rankOrder: 1, isLeadership: true, status: "ACTIVE", effectiveFrom: now,
  };
  await roles.createRole(deptHead, actor);
  await expectThrows("M4: duplicate role code blocked", () => roles.createRole({ ...deptHead, id: "r1b" }, actor), "already exists");

  await roles.defineUnitTypePolicy({ id: "p1", tenantId, unitType: "Department", roleId: "r1", maxActiveHolders: 1, isRequired: false }, actor);
  await roles.assignRole({ id: "ra1", tenantId, userId: "u1", orgUnitId: "dept1", roleId: "r1", effectiveFrom: now, status: "ACTIVE" }, actor);
  ok("M4: role assigned with valid policy and membership", true);

  await users.createUser({ id: "u2", tenantId, employeeId: "E-2", fullName: "Carol", officialEmail: "carol@u.edu", userType: "Faculty", status: "ACTIVE", startDate: now }, actor);
  await users.assignMembership({ id: "m3", tenantId, userId: "u2", orgUnitId: "dept1", isPrimary: true, effectiveFrom: now }, actor);
  await expectThrows(
    "M4: max holder rule enforced (single dept head)",
    () => roles.assignRole({ id: "ra2", tenantId, userId: "u2", orgUnitId: "dept1", roleId: "r1", effectiveFrom: now, status: "ACTIVE" }, actor),
    "limit",
  );
  await expectThrows(
    "M4: membership required before role assignment",
    () => roles.assignRole({ id: "ra3", tenantId, userId: "u2", orgUnitId: "dept2", roleId: "r1", effectiveFrom: now, status: "ACTIVE" }, actor),
    "belong",
  );

  // Module 5: workforce lifecycle
  await workforce.transferUser(tenantId, "u1", "dept2", now, actor, "INTERNAL_TRANSFER");
  const activeAfterTransfer = await workforceRepo.findActivePrimaryMembership(tenantId, "u1");
  ok("M5: transfer reassigns primary unit", activeAfterTransfer?.orgUnitId === "dept2");

  await expectThrows("M5: transfer to same unit blocked", () => workforce.transferUser(tenantId, "u1", "dept2", now, actor), "differ");
  await workforce.resignUser(tenantId, "u2", now, actor, "Personal reasons");
  const resigned = await usersRepo.findById(tenantId, "u2");
  ok("M5: resignation updates user status", resigned?.status === "RELIEVED");

  // attribution at date checks
  const attr = await workforce.resolveAttributionUnit(tenantId, "u1", now);
  ok("M5: attribution unit resolved by effective date", !!attr);

  // Advanced bulk onboarding by generated codes
  const bulkPreview = await bulk.preview(tenantId, [
    {
      rowNumber: 1,
      fullName: "Dan",
      officialEmail: "dan@u.edu",
      userType: "Faculty",
      status: "ACTIVE",
      primaryUnitCode: "CSE",
      secondaryUnitCodes: ["ECE"],
      roleCode: "DEPT_HEAD",
      roleUnitCode: "CSE",
      startDate: now,
    },
    {
      rowNumber: 2,
      fullName: "Eve",
      officialEmail: "eve@u.edu",
      userType: "Faculty",
      status: "ACTIVE",
      primaryUnitCode: "BAD",
      startDate: now,
    },
  ]);
  ok("Bulk: generated employee code for missing employeeId", bulkPreview.results.some((r) => r.rowNumber === 1 && r.employeeId.startsWith("T1-EMP-")));
  ok("Bulk: invalid unit code rejected", bulkPreview.errors.some((e) => e.rowNumber === 2 && e.code === "INVALID_UNIT_CODE"));
  await expectThrows("Bulk: commit blocked on preview errors", () => bulk.commit(tenantId, actor, bulkPreview), "Fix preview errors");

  // Module 6: policy engine
  await policies.createPolicyFamily({ id: "pf1", tenantId, code: "RIP", name: "Research Incentive", isActive: true }, actor);
  await expectThrows("M6: duplicate policy family blocked", () => policies.createPolicyFamily({ id: "pf2", tenantId, code: "RIP", name: "Dup", isActive: true }, actor), "already exists");

  const v2026: PolicyVersion = { id: "pv2026", tenantId, policyFamilyId: "pf1", versionCode: "2026-V1", versionName: "2026", effectiveFrom: "2026-01-01", effectiveTo: "2026-12-31", status: "DRAFT" };
  const v2026b: PolicyVersion = { id: "pv2026b", tenantId, policyFamilyId: "pf1", versionCode: "2026-V2", versionName: "2026b", effectiveFrom: "2026-06-01", effectiveTo: "2026-12-31", status: "DRAFT" };
  await policies.createPolicyVersion(v2026, actor);
  await policies.createPolicyVersion(v2026b, actor);
  await policies.bindAchievement({ id: "b2026", tenantId, policyVersionId: "pv2026", achievementType: "Journal", governingDateField: "publicationDate", qualificationRequired: true, benefitsEnabled: true, distributionEnabled: true, workflowEnabled: true, workflowTemplateId: "wf-1", evidenceRequired: true, allowedEvidenceExtensions: ["pdf", "rar"], resignationAchievementPolicy: "ALLOW_IF_ACTIVE_ON_GOVERNING_DATE", duplicatePolicyBehavior: "BLOCK" }, actor);
  await policies.bindAchievement({ id: "b2026b", tenantId, policyVersionId: "pv2026b", achievementType: "Journal", governingDateField: "publicationDate", qualificationRequired: true, benefitsEnabled: true, distributionEnabled: false, workflowEnabled: false, evidenceRequired: false, allowedEvidenceExtensions: [], resignationAchievementPolicy: "DISALLOW", duplicatePolicyBehavior: "BLOCK" }, actor);
  await policies.activatePolicyVersion(tenantId, v2026, ["Journal"], actor);
  await expectThrows("M6: overlapping policy activation requires precedence", () => policies.activatePolicyVersion(tenantId, v2026b, ["Journal"], actor), "precedence");

  const v2027: PolicyVersion = { id: "pv2027", tenantId, policyFamilyId: "pf1", versionCode: "2027-V1", versionName: "2027", effectiveFrom: "2027-01-01", effectiveTo: "2027-12-31", status: "DRAFT", precedencePriority: 10 };
  await policies.createPolicyVersion(v2027, actor);
  await policies.bindAchievement({ id: "b2027", tenantId, policyVersionId: "pv2027", achievementType: "Journal", governingDateField: "publicationDate", qualificationRequired: false, benefitsEnabled: true, distributionEnabled: true, workflowEnabled: true, workflowTemplateId: "wf-2", evidenceRequired: false, allowedEvidenceExtensions: [], resignationAchievementPolicy: "ALLOW_ANYTIME", duplicatePolicyBehavior: "BLOCK" }, actor);
  await policies.addQualificationRule({ id: "qr1", tenantId, policyBindingId: "b2026", ruleCode: "ACTIVE_EMP", ruleType: "EMPLOYEE_STATUS", operator: "IN", parameter: "ACTIVE,ON_LEAVE", severity: "ERROR", failureAction: "REJECTED", explanation: "Employee not active" }, actor);
  await policies.addBenefitRule({ id: "br1", tenantId, policyBindingId: "b2026", benefitType: "CASH", model: "FIXED", value: 30000 }, actor);
  await policies.setDistributionRule({ id: "dr1", tenantId, policyBindingId: "b2026", model: "WEIGHTED_AUTHOR", excludeExternalContributors: true }, actor);
  await policies.addCapRule({ id: "cap1", tenantId, policyBindingId: "b2026", capKey: "CLAIMANT_ANNUAL_AMOUNT", threshold: 25000, actionOnBreach: "REDUCE" }, actor);
  await policies.activatePolicyVersion(tenantId, v2027, ["Journal"], actor);

  const claim2026: PolicyClaimContext = { claimId: "c1:u1:x", tenantId, achievementType: "Journal", governingDate: "2026-03-11", claimantUserId: "u1", claimantStatus: "ACTIVE", doiOrKey: "10.1000/x", unitId: "dept2", metadata: { quartile: "Q1" }, contributors: [{ userId: "u1", isInternal: true, role: "FIRST" }, { userId: "u2", isInternal: true, role: "CORRESPONDING" }], evidenceFiles: [{ fileName: "paper.pdf", extension: "pdf" }] };
  const run2026 = await policies.evaluateClaim(claim2026, actor);
  ok("M6: governing date resolves 2026 policy", run2026.policyVersionId === "pv2026");
  ok("M6: weighted distribution applied", Object.keys(run2026.benefits[0]?.perContributor ?? {}).length === 2);
  ok("M6: cap reduce applied", run2026.benefits[0].amount === 25000);
  policyRepo.claimKeys.add(`${tenantId}:Journal:10.1000/x`);
  await expectThrows("M6: duplicate DOI blocked", () => policies.evaluateClaim(claim2026, actor), "Duplicate");

  const sim2027 = await policies.simulateClaim({ ...claim2026, claimId: "c2:u1:y", governingDate: "2027-02-01", doiOrKey: "10.1000/y" }, actor);
  ok("M6: simulation resolves 2027 policy", sim2027.policyVersionId === "pv2027");
  ok("M6: simulation does not persist run", policyRepo.runs.every((r) => r.claimId !== "c2:u1:y"));

  await expectThrows(
    "M6: workflow template required when workflow enabled",
    () => policies.bindAchievement({ id: "b3", tenantId, policyVersionId: "pv2027", achievementType: "Patent", governingDateField: "grantDate", qualificationRequired: false, benefitsEnabled: false, distributionEnabled: false, workflowEnabled: true, evidenceRequired: false, allowedEvidenceExtensions: [], resignationAchievementPolicy: "DISALLOW", duplicatePolicyBehavior: "BLOCK" }, actor),
    "workflowTemplateId",
  );

  await expectThrows(
    "M6: mandatory evidence required",
    () => policies.evaluateClaim({ ...claim2026, claimId: "c3:u1:z", doiOrKey: "10.1000/z", evidenceFiles: [] }, actor),
    "proof attachment",
  );

  await expectThrows(
    "M6: invalid evidence extension blocked",
    () => policies.evaluateClaim({ ...claim2026, claimId: "c4:u1:w", doiOrKey: "10.1000/w", evidenceFiles: [{ fileName: "archive.exe", extension: "exe" }] }, actor),
    "Unsupported proof attachment extension",
  );

  const override = await policies.applyOverride(run2026.id, "QUALIFIED", "Exceptional senate decision", actor);
  ok("M6: override record created", override.overrideResult === "QUALIFIED");

  await expectThrows(
    "M6: resigned claimant blocked when governing-date activity required",
    () => policies.evaluateClaim({ ...claim2026, claimId: "c5:u1:r", doiOrKey: "10.1000/r", claimantStatus: "RELIEVED" }, actor),
    "active on governing date",
  );

  const resignedAllowed = await policies.evaluateClaim({ ...claim2026, claimId: "c6:u1:s", doiOrKey: "10.1000/s", claimantStatus: "RELIEVED", claimantWasActiveOnGoverningDate: true }, actor);
  ok("M6: resigned claimant allowed when active on governing date", resignedAllowed.policyVersionId === "pv2026");

  await expectThrows(
    "M6: resigned claimant blocked if not active on governing date",
    () => policies.evaluateClaim({ ...claim2026, claimId: "c7:u1:t", doiOrKey: "10.1000/t", claimantStatus: "RELIEVED", claimantWasActiveOnGoverningDate: false }, actor),
    "active on governing date",
  );

  // security/isolation
  await users.createUser({ id: "x1", tenantId: "t2", employeeId: "E-X", fullName: "X", officialEmail: "x@t2.edu", userType: "Faculty", status: "ACTIVE", startDate: now }, actor);
  await expectThrows("Security: cross-tenant invite blocked", () => auth.inviteUser(tenantId, "x1", "x@t2.edu", actor), "must exist");

  // integrity and audit
  ok("Integrity: no duplicate tenant code", (await tenantRepo.findByCode("TEN-1"))?.id === tenantId);
  ok("Integrity: one active parent enforced", orgRepo.links.filter((l) => l.childUnitId === "dept1" && !l.effectiveTo).length === 1);
  ok("Integrity: movement events recorded", workforceRepo.events.length >= 2);
  ok("Integrity: audit entries recorded", auditRepo.events.length > 0);

  const pass = results.filter((r) => r.pass).length;
  const fail = results.length - pass;
  console.log("\n=== Foundation Module Checks (0-6 + bulk onboarding) ===");
  for (const r of results) console.log(`${r.pass ? "PASS" : "FAIL"} - ${r.name}${r.detail ? ` :: ${r.detail}` : ""}`);
  console.log(`\nSummary: ${pass}/${results.length} passed, ${fail} failed.`);
  if (fail > 0) process.exit(1);
}

run().catch((e) => {
  console.error(e);
  process.exit(1);
});
