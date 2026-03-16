import { toApi, type RequestContext } from "./contracts.js";
import { WorkforceLifecycleService } from "../modules/module5-workforce/workforce.service.js";

export class WorkforceHandlers {
  constructor(private readonly service: WorkforceLifecycleService) {}

  transfer(ctx: RequestContext, userId: string, toOrgUnitId: string, effectiveDate: string, reasonCode?: string) {
    return toApi(async () => this.service.transferUser(ctx.tenantId, userId, toOrgUnitId, effectiveDate, ctx.actorId, reasonCode));
  }

  resign(ctx: RequestContext, userId: string, effectiveDate: string, remarks?: string) {
    return toApi(async () => this.service.resignUser(ctx.tenantId, userId, effectiveDate, ctx.actorId, remarks));
  }

  attribution(ctx: RequestContext, userId: string, eventDate: string) {
    return toApi(async () => this.service.resolveAttributionUnit(ctx.tenantId, userId, eventDate));
  }
}
