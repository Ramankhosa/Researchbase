import type { ID } from "../../core/types.js";

export type OrgUnitStatus = "ACTIVE" | "INACTIVE" | "CLOSED" | "ARCHIVED";

export interface OrganizationUnit {
  id: ID;
  tenantId: ID;
  code: string;
  name: string;
  unitType: string;
  status: OrgUnitStatus;
  effectiveFrom: string;
  effectiveTo?: string;
}

export interface HierarchyLink {
  id: ID;
  tenantId: ID;
  parentUnitId: ID;
  childUnitId: ID;
  effectiveFrom: string;
  effectiveTo?: string;
}
