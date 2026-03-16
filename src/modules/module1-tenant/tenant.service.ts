import { DomainError } from "../../core/errors.js";
import type { ID } from "../../core/types.js";
import { AuditService } from "../../core/audit.js";
import type { SubscriptionRecord, Tenant } from "./tenant.types.js";

export interface TenantRepository {
  findByCode(code: string): Promise<Tenant | null>;
  save(tenant: Tenant): Promise<void>;
  findById(id: ID): Promise<Tenant | null>;
}

export interface SubscriptionRepository {
  findActiveByTenantId(tenantId: ID): Promise<SubscriptionRecord | null>;
  save(record: SubscriptionRecord): Promise<void>;
}

export class TenantService {
  constructor(
    private readonly tenantRepo: TenantRepository,
    private readonly subscriptionRepo: SubscriptionRepository,
    private readonly audit: AuditService,
  ) {}

  async createDraftTenant(input: Omit<Tenant, "state">, actorId: ID): Promise<Tenant> {
    const existing = await this.tenantRepo.findByCode(input.code);
    if (existing) throw new DomainError(`Tenant code '${input.code}' already exists.`);

    const tenant: Tenant = { ...input, state: "DRAFT" };
    await this.tenantRepo.save(tenant);

    await this.audit.record({
      tenantId: tenant.id,
      actorId,
      entity: "Tenant",
      entityId: tenant.id,
      action: "CREATE_DRAFT",
      summary: `Created tenant '${tenant.code}' in DRAFT state`,
    });

    return tenant;
  }

  async activateTenant(tenantId: ID, bootstrapAdminExists: boolean, actorId: ID): Promise<Tenant> {
    const tenant = await this.tenantRepo.findById(tenantId);
    if (!tenant) throw new DomainError("Tenant not found.");

    const sub = await this.subscriptionRepo.findActiveByTenantId(tenantId);
    if (!sub) throw new DomainError("Tenant cannot activate without active subscription.");
    if (!bootstrapAdminExists) throw new DomainError("Tenant cannot activate without bootstrap admin.");

    tenant.state = "ACTIVE";
    await this.tenantRepo.save(tenant);

    await this.audit.record({
      tenantId,
      actorId,
      entity: "Tenant",
      entityId: tenantId,
      action: "ACTIVATE",
      summary: `Tenant moved to ACTIVE`,
    });

    return tenant;
  }
}
