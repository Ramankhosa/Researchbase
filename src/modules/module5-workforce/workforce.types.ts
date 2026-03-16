import type { ID } from "../../core/types.js";

export type MovementEventType = "TRANSFER" | "RESIGNATION" | "RELIEVED" | "JOINED";

export interface UserMovementEvent {
  id: ID;
  tenantId: ID;
  userId: ID;
  eventType: MovementEventType;
  fromOrgUnitId?: ID;
  toOrgUnitId?: ID;
  effectiveDate: string;
  reasonCode?: string;
  remarks?: string;
}
