import type { ID } from "../../core/types.js";

export type TenantState = "DRAFT" | "ACTIVE" | "GRACE" | "SUSPENDED" | "EXPIRED" | "ARCHIVED";

export interface Tenant {
  id: ID;
  code: string;
  name: string;
  timezone?: string;
  logoUrl?: string;
  slogan?: string;
  state: TenantState;
}

export interface SubscriptionRecord {
  id: ID;
  tenantId: ID;
  planCode: string;
  startsAt: string;
  endsAt: string;
  graceEndsAt?: string;
}
