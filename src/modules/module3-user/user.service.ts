import { DomainError } from "../../core/errors.js";
import type { ID } from "../../core/types.js";
import { AuditService } from "../../core/audit.js";
import type { UserMaster, UserUnitMembership } from "./user.types.js";

export interface UserRepository {
  findByEmployeeId(tenantId: ID, employeeId: string): Promise<UserMaster | null>;
  findById(tenantId: ID, userId: ID): Promise<UserMaster | null>;
  saveUser(user: UserMaster): Promise<void>;
  saveMembership(membership: UserUnitMembership): Promise<void>;
  hasOverlappingPrimaryMembership(tenantId: ID, userId: ID, effectiveFrom: string, effectiveTo?: string): Promise<boolean>;
}

export interface OrgUnitLookupRepository {
  isUnitAssignable(tenantId: ID, orgUnitId: ID): Promise<boolean>;
}

export class UserService {
  constructor(
    private readonly users: UserRepository,
    private readonly units: OrgUnitLookupRepository,
    private readonly audit: AuditService,
  ) {}

  async createUser(user: UserMaster, actorId: ID): Promise<void> {
    if (user.employeeId) {
      const duplicate = await this.users.findByEmployeeId(user.tenantId, user.employeeId);
      if (duplicate) throw new DomainError(`Duplicate active employee ID: ${user.employeeId}`);
    }

    await this.users.saveUser(user);
    await this.audit.record({
      tenantId: user.tenantId,
      actorId,
      entity: "UserMaster",
      entityId: user.id,
      action: "CREATE",
      summary: `Created user ${user.fullName}`,
    });
  }

  async assignMembership(membership: UserUnitMembership, actorId: ID): Promise<void> {
    const user = await this.users.findById(membership.tenantId, membership.userId);
    if (!user) throw new DomainError("Cannot assign membership: user not found.");

    const unitAssignable = await this.units.isUnitAssignable(membership.tenantId, membership.orgUnitId);
    if (!unitAssignable) throw new DomainError("Cannot assign user to invalid/inactive/closed unit.");

    if (membership.isPrimary) {
      const overlap = await this.users.hasOverlappingPrimaryMembership(
        membership.tenantId,
        membership.userId,
        membership.effectiveFrom,
        membership.effectiveTo,
      );
      if (overlap) throw new DomainError("Overlapping active primary membership exists for this period.");
    }

    await this.users.saveMembership(membership);
    await this.audit.record({
      tenantId: membership.tenantId,
      actorId,
      entity: "UserUnitMembership",
      entityId: membership.id,
      action: "ASSIGN",
      summary: `Assigned ${membership.isPrimary ? "primary" : "secondary"} unit membership`,
    });
  }
}
