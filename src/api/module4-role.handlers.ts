import { toApi, type RequestContext } from "./contracts.js";
import { RoleService } from "../modules/module4-role/role.service.js";
import type { RoleMaster, UnitTypeRolePolicy, UserRoleAssignment } from "../modules/module4-role/role.types.js";

export class RoleHandlers {
  constructor(private readonly service: RoleService) {}

  createRole(ctx: RequestContext, role: RoleMaster) {
    return toApi(async () => this.service.createRole(role, ctx.actorId));
  }

  definePolicy(ctx: RequestContext, policy: UnitTypeRolePolicy) {
    return toApi(async () => this.service.defineUnitTypePolicy(policy, ctx.actorId));
  }

  assign(ctx: RequestContext, assignment: UserRoleAssignment) {
    return toApi(async () => this.service.assignRole(assignment, ctx.actorId));
  }
}
