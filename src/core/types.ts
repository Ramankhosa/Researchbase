export type ID = string;

export type ISODateTime = string;

export interface AuditEvent {
  tenantId: ID;
  actorId?: ID;
  entity: string;
  entityId: ID;
  action: string;
  summary: string;
  occurredAt: ISODateTime;
}
