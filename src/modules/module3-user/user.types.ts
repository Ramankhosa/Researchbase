import type { ID } from "../../core/types.js";

export type UserStatus = "ACTIVE" | "INACTIVE" | "ON_LEAVE" | "RETIRED" | "RELIEVED" | "EXTERNAL_TEMP";

export interface UserMaster {
  id: ID;
  tenantId: ID;
  employeeId?: string;
  externalId?: string;
  fullName: string;
  officialEmail: string;
  designation?: string;
  userType: string;
  status: UserStatus;
  startDate: string;
  endDate?: string;
}

export interface UserUnitMembership {
  id: ID;
  tenantId: ID;
  userId: ID;
  orgUnitId: ID;
  isPrimary: boolean;
  effectiveFrom: string;
  effectiveTo?: string;
}
