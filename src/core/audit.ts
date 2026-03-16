import type { AuditEvent } from "./types.js";

export interface AuditRepository {
  append(event: AuditEvent): Promise<void>;
}

export class InMemoryAuditRepository implements AuditRepository {
  public readonly events: AuditEvent[] = [];

  async append(event: AuditEvent): Promise<void> {
    this.events.push(event);
  }
}

export class AuditService {
  constructor(private readonly repo: AuditRepository) {}

  async record(event: Omit<AuditEvent, "occurredAt">): Promise<void> {
    await this.repo.append({ ...event, occurredAt: new Date().toISOString() });
  }
}
