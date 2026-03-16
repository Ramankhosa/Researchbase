import { AuditService } from "../../core/audit.js";
import { DomainError } from "../../core/errors.js";
import type { ID } from "../../core/types.js";
import type { OrganizationUnit } from "../module2-org/org.types.js";
import type { UserMaster } from "../module3-user/user.types.js";
import type { RoleMaster, UnitTypeRolePolicy, UserRoleAssignment } from "./role.types.js";

export interface RoleRepository {
  findRoleByCode(tenantId: ID, roleCode: string): Promise<RoleMaster | null>;
  saveRole(role: RoleMaster): Promise<void>;
  savePolicy(policy: UnitTypeRolePolicy): Promise<void>;
  findPolicy(tenantId: ID, unitType: string, roleId: ID): Promise<UnitTypeRolePolicy | null>;
  countActiveRoleHolders(tenantId: ID, orgUnitId: ID, roleId: ID, effectiveFrom: string, effectiveTo?: string): Promise<number>;
  saveAssignment(assignment: UserRoleAssignment): Promise<void>;
}

export interface RoleLookupRepository {
  findUser(tenantId: ID, userId: ID): Promise<UserMaster | null>;
  findOrganizationUnit(tenantId: ID, orgUnitId: ID): Promise<OrganizationUnit | null>;
  hasUnitMembership(tenantId: ID, userId: ID, orgUnitId: ID, effectiveFrom: string, effectiveTo?: string): Promise<boolean>;
}

export class RoleService {
  constructor(
    private readonly repo: RoleRepository,
    private readonly lookup: RoleLookupRepository,
    private readonly audit: AuditService,
  ) {}

  async createRole(role: RoleMaster, actorId: ID): Promise<void> {
    const existing = await this.repo.findRoleByCode(role.tenantId, role.roleCode);
    if (existing) throw new DomainError(`Role code already exists: ${role.roleCode}`);
    if (role.rankOrder < 1) throw new DomainError("rankOrder must be >= 1");

    await this.repo.saveRole(role);
    await this.audit.record({
      tenantId: role.tenantId,
      actorId,
      entity: "RoleMaster",
      entityId: role.id,
      action: "CREATE",
      summary: `Created role ${role.roleCode}`,
    });
  }

  async defineUnitTypePolicy(policy: UnitTypeRolePolicy, actorId: ID): Promise<void> {
    if (policy.maxActiveHolders < 1) throw new DomainError("maxActiveHolders must be >= 1");
    await this.repo.savePolicy(policy);
    await this.audit.record({
      tenantId: policy.tenantId,
      actorId,
      entity: "UnitTypeRolePolicy",
      entityId: policy.id,
      action: "UPSERT",
      summary: `Policy set for unitType=${policy.unitType}`,
    });
  }

  async assignRole(assignment: UserRoleAssignment, actorId: ID): Promise<void> {
    const user = await this.lookup.findUser(assignment.tenantId, assignment.userId);
    if (!user) throw new DomainError("User not found.");

    const unit = await this.lookup.findOrganizationUnit(assignment.tenantId, assignment.orgUnitId);
    if (!unit) throw new DomainError("Organization unit not found.");
    if (unit.status !== "ACTIVE") throw new DomainError("Cannot assign role in non-active unit.");

    const policy = await this.repo.findPolicy(assignment.tenantId, unit.unitType, assignment.roleId);
    if (!policy) throw new DomainError(`Role is not allowed for unit type ${unit.unitType}.`);

    const hasMembership = await this.lookup.hasUnitMembership(
      assignment.tenantId,
      assignment.userId,
      assignment.orgUnitId,
      assignment.effectiveFrom,
      assignment.effectiveTo,
    );
    if (!hasMembership) {
      throw new DomainError("User must belong to unit before role assignment.");
    }

    const activeHolders = await this.repo.countActiveRoleHolders(
      assignment.tenantId,
      assignment.orgUnitId,
      assignment.roleId,
      assignment.effectiveFrom,
      assignment.effectiveTo,
    );

    if (activeHolders >= policy.maxActiveHolders) {
      throw new DomainError("Role holder limit reached for this unit and period.");
    }

    await this.repo.saveAssignment(assignment);
    await this.audit.record({
      tenantId: assignment.tenantId,
      actorId,
      entity: "UserRoleAssignment",
      entityId: assignment.id,
      action: "ASSIGN",
      summary: `Assigned role ${assignment.roleId} to user ${assignment.userId}`,
    });
  }
}
