import type { ID } from "../../core/types.js";

export type RoleStatus = "ACTIVE" | "INACTIVE";

export interface RoleMaster {
  id: ID;
  tenantId: ID;
  roleCode: string;
  roleName: string;
  rankOrder: number;
  isLeadership: boolean;
  status: RoleStatus;
  effectiveFrom: string;
  effectiveTo?: string;
}

export interface UnitTypeRolePolicy {
  id: ID;
  tenantId: ID;
  unitType: string;
  roleId: ID;
  maxActiveHolders: number;
  isRequired: boolean;
}

export interface UserRoleAssignment {
  id: ID;
  tenantId: ID;
  userId: ID;
  orgUnitId: ID;
  roleId: ID;
  effectiveFrom: string;
  effectiveTo?: string;
  status: "ACTIVE" | "INACTIVE";
}
