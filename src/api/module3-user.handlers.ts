import { toApi, type RequestContext } from "./contracts.js";
import { UserUploadService, type UserUploadRow } from "../modules/module3-user/user.upload.js";

export class UserUploadHandlers {
  constructor(private readonly service: UserUploadService) {}

  preview(ctx: RequestContext, rows: UserUploadRow[]) {
    return toApi(() => this.service.preview(ctx.tenantId, rows));
  }

  import(ctx: RequestContext, rows: UserUploadRow[]) {
    return toApi(async () => {
      const preview = await this.service.preview(ctx.tenantId, rows);
      await this.service.import(ctx.tenantId, ctx.actorId, preview);
      return preview;
    });
  }
}
