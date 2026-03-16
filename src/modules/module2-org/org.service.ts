import { DomainError } from "../../core/errors.js";
import type { ID } from "../../core/types.js";
import { AuditService } from "../../core/audit.js";
import type { HierarchyLink, OrganizationUnit } from "./org.types.js";

export interface OrganizationRepository {
  findByCode(tenantId: ID, code: string): Promise<OrganizationUnit | null>;
  findById(tenantId: ID, unitId: ID): Promise<OrganizationUnit | null>;
  save(unit: OrganizationUnit): Promise<void>;
  findActiveParentLink(tenantId: ID, childUnitId: ID): Promise<HierarchyLink | null>;
  saveLink(link: HierarchyLink): Promise<void>;
  isDescendant(tenantId: ID, ancestorUnitId: ID, maybeDescendantUnitId: ID): Promise<boolean>;
}

export class OrganizationService {
  constructor(private readonly repo: OrganizationRepository, private readonly audit: AuditService) {}

  async createUnit(unit: OrganizationUnit, actorId: ID): Promise<void> {
    const duplicate = await this.repo.findByCode(unit.tenantId, unit.code);
    if (duplicate) throw new DomainError(`Unit code '${unit.code}' already exists.`);

    await this.repo.save(unit);
    await this.audit.record({
      tenantId: unit.tenantId,
      actorId,
      entity: "OrganizationUnit",
      entityId: unit.id,
      action: "CREATE",
      summary: `Created ${unit.unitType} '${unit.name}'`,
    });
  }

  async assignParent(link: HierarchyLink, actorId: ID): Promise<void> {
    if (link.parentUnitId === link.childUnitId) {
      throw new DomainError("A unit cannot be parent of itself.");
    }

    const childParent = await this.repo.findActiveParentLink(link.tenantId, link.childUnitId);
    if (childParent) throw new DomainError("Unit already has an active parent in Phase-1 single-parent model.");

    const circular = await this.repo.isDescendant(link.tenantId, link.childUnitId, link.parentUnitId);
    if (circular) throw new DomainError("Circular hierarchy is not allowed.");

    await this.repo.saveLink(link);
    await this.audit.record({
      tenantId: link.tenantId,
      actorId,
      entity: "OrganizationHierarchyLink",
      entityId: link.id,
      action: "ASSIGN_PARENT",
      summary: `Assigned parent ${link.parentUnitId} -> child ${link.childUnitId}`,
    });
  }
}
