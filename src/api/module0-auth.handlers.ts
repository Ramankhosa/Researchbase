import { toApi, type RequestContext } from "./contracts.js";
import { AuthService } from "../modules/module0-auth/auth.service.js";

export class AuthHandlers {
  constructor(private readonly service: AuthService) {}

  inviteUser(ctx: RequestContext, userId: string, email: string) {
    return toApi(() => this.service.inviteUser(ctx.tenantId, userId, email, ctx.actorId));
  }

  activate(token: string, actorId: string, password: string) {
    return toApi(async () => this.service.activateAccount(token, password, actorId));
  }

  login(ctx: RequestContext, email: string, password: string) {
    return toApi(() => this.service.loginWithPassword(ctx.tenantId, email, password, ctx.actorId));
  }

  logout(ctx: RequestContext, sessionKey: string) {
    return toApi(async () => this.service.logout(ctx.tenantId, sessionKey, ctx.actorId));
  }
}
