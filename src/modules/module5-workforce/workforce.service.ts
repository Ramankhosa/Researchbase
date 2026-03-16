import { AuditService } from "../../core/audit.js";
import { DomainError } from "../../core/errors.js";
import type { ID } from "../../core/types.js";
import type { UserMaster, UserUnitMembership } from "../module3-user/user.types.js";
import type { UserMovementEvent } from "./workforce.types.js";

export interface WorkforceRepository {
  findUser(tenantId: ID, userId: ID): Promise<UserMaster | null>;
  findActivePrimaryMembership(tenantId: ID, userId: ID): Promise<UserUnitMembership | null>;
  findPrimaryMembershipAtDate(tenantId: ID, userId: ID, eventDate: string): Promise<UserUnitMembership | null>;
  saveMembership(membership: UserUnitMembership): Promise<void>;
  saveUser(user: UserMaster): Promise<void>;
  saveMovementEvent(event: UserMovementEvent): Promise<void>;
  isUnitAssignable(tenantId: ID, unitId: ID): Promise<boolean>;
}

export class WorkforceLifecycleService {
  constructor(private readonly repo: WorkforceRepository, private readonly audit: AuditService) {}

  async transferUser(
    tenantId: ID,
    userId: ID,
    toOrgUnitId: ID,
    effectiveDate: string,
    actorId: ID,
    reasonCode?: string,
  ): Promise<void> {
    const user = await this.repo.findUser(tenantId, userId);
    if (!user) throw new DomainError("User not found.");

    const toAssignable = await this.repo.isUnitAssignable(tenantId, toOrgUnitId);
    if (!toAssignable) throw new DomainError("Destination unit is invalid/inactive/closed.");

    const current = await this.repo.findActivePrimaryMembership(tenantId, userId);
    if (!current) throw new DomainError("No active primary membership found for transfer.");
    if (current.orgUnitId === toOrgUnitId) throw new DomainError("Transfer target must differ from current unit.");

    current.effectiveTo = effectiveDate;
    await this.repo.saveMembership(current);

    const newPrimary: UserUnitMembership = {
      id: crypto.randomUUID(),
      tenantId,
      userId,
      orgUnitId: toOrgUnitId,
      isPrimary: true,
      effectiveFrom: effectiveDate,
    };
    await this.repo.saveMembership(newPrimary);

    const event: UserMovementEvent = {
      id: crypto.randomUUID(),
      tenantId,
      userId,
      eventType: "TRANSFER",
      fromOrgUnitId: current.orgUnitId,
      toOrgUnitId,
      effectiveDate,
      reasonCode,
    };
    await this.repo.saveMovementEvent(event);

    await this.audit.record({
      tenantId,
      actorId,
      entity: "UserMovementEvent",
      entityId: event.id,
      action: "TRANSFER",
      summary: `Transferred user ${userId} from ${current.orgUnitId} to ${toOrgUnitId}`,
    });
  }

  async resignUser(tenantId: ID, userId: ID, effectiveDate: string, actorId: ID, remarks?: string): Promise<void> {
    const user = await this.repo.findUser(tenantId, userId);
    if (!user) throw new DomainError("User not found.");

    const current = await this.repo.findActivePrimaryMembership(tenantId, userId);
    if (current) {
      current.effectiveTo = effectiveDate;
      await this.repo.saveMembership(current);
    }

    user.status = "RELIEVED";
    user.endDate = effectiveDate;
    await this.repo.saveUser(user);

    const event: UserMovementEvent = {
      id: crypto.randomUUID(),
      tenantId,
      userId,
      eventType: "RESIGNATION",
      fromOrgUnitId: current?.orgUnitId,
      effectiveDate,
      remarks,
    };
    await this.repo.saveMovementEvent(event);

    await this.audit.record({
      tenantId,
      actorId,
      entity: "UserMovementEvent",
      entityId: event.id,
      action: "RESIGN",
      summary: `User ${userId} resigned effective ${effectiveDate}`,
    });
  }

  async resolveAttributionUnit(tenantId: ID, userId: ID, eventDate: string): Promise<ID | null> {
    const membership = await this.repo.findPrimaryMembershipAtDate(tenantId, userId, eventDate);
    return membership?.orgUnitId ?? null;
  }
}
